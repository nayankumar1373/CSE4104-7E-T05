'use strict';
const { z } = require('../../core/validate');
const { tokenizeKeywords } = require('./retrieval.service');

/* ---------------- Deterministic Hygiene & Similarity Helpers ---------------- */

function cleanPrefixArtifacts(text) {
  return String(text || '')
    .replace(/^\s*\((?:EASY|MEDIUM|HARD)\)\s*/i, '')
    .replace(/^\s*(?:Key concept|Question|Card)\s*#?\d+\s*[:.-]\s*/i, '')
    .trim();
}

function normalizeStem(text) {
  return cleanPrefixArtifacts(text)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenJaccard(a, b) {
  const sa = new Set(tokenizeKeywords(a));
  const sb = new Set(tokenizeKeywords(b));
  if (!sa.size || !sb.size) return 0;
  let inter = 0;
  for (const t of sa) {
    if (sb.has(t)) inter += 1;
  }
  const union = sa.size + sb.size - inter;
  return union ? inter / union : 0;
}

function isDuplicateStem(candidate, existingNormList, threshold = 0.72) {
  const norm = normalizeStem(candidate);
  if (!norm) return true;
  for (const prev of existingNormList) {
    if (prev === norm) return true;
    if (tokenJaccard(norm, prev) >= threshold) return true;
  }
  return false;
}

function parseTsSeconds(ts) {
  const parts = String(ts || '').trim().split(':').map((n) => Number.parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2 && parts[1] < 60) return parts[0] * 60 + parts[1];
  if (parts.length === 3 && parts[1] < 60 && parts[2] < 60) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

/* ---------------- Tier 1: Deterministic Quality Gates (0 tokens) ---------------- */

function validateFlashcards(cards, { requestedCount, existingStems = [] }) {
  const seenStems = existingStems.map(normalizeStem).filter(Boolean);
  const valid = [];
  const rejected = [];

  for (const raw of cards || []) {
    const question = cleanPrefixArtifacts(raw.question);
    const answer = String(raw.answer || '').trim();
    if (!question || !answer) {
      rejected.push({ item: raw, reason: 'Empty question or answer' });
      continue;
    }
    if (normalizeStem(question) === normalizeStem(answer)) {
      rejected.push({ item: raw, reason: 'Question and answer are identical' });
      continue;
    }
    if (isDuplicateStem(question, seenStems)) {
      rejected.push({ item: raw, reason: 'Duplicate or near-duplicate question' });
      continue;
    }
    seenStems.push(normalizeStem(question));
    valid.push({
      question: question.slice(0, 2000),
      answer: answer.slice(0, 2000),
      ...(raw.concept_id ? { concept_id: raw.concept_id } : {}),
    });
    if (valid.length >= requestedCount) break;
  }

  return {
    valid,
    rejected,
    shortfall: Math.max(0, requestedCount - valid.length),
  };
}

function validateQuizQuestions(questions, { requestedCount, difficulty = 'medium', existingStems = [] }) {
  const seenStems = existingStems.map(normalizeStem).filter(Boolean);
  const valid = [];
  const rejected = [];

  for (const raw of questions || []) {
    const prompt = cleanPrefixArtifacts(raw.question_text || raw.prompt);
    const options = Array.isArray(raw.options) ? raw.options.map((o) => String(o || '').trim()).filter(Boolean) : [];
    const correct = raw.correct_option !== undefined ? raw.correct_option : raw.correctIndex;
    const explanation = String(raw.explanation || '').trim();

    if (!prompt || options.length !== 4) {
      rejected.push({ item: raw, reason: 'Must have non-empty prompt and exactly 4 options' });
      continue;
    }
    if (new Set(options.map((o) => o.toLowerCase())).size !== 4) {
      rejected.push({ item: raw, reason: 'All 4 options must be distinct' });
      continue;
    }
    if (!Number.isInteger(correct) || correct < 0 || correct > 3) {
      rejected.push({ item: raw, reason: 'correct_option must be 0..3' });
      continue;
    }
    if (!explanation) {
      rejected.push({ item: raw, reason: 'Missing explanation' });
      continue;
    }
    if (isDuplicateStem(prompt, seenStems)) {
      rejected.push({ item: raw, reason: 'Duplicate or near-duplicate question stem' });
      continue;
    }

    seenStems.push(normalizeStem(prompt));
    valid.push({
      question_text: prompt.slice(0, 1000),
      options: options.map((o) => o.slice(0, 500)),
      correct_option: correct,
      explanation: explanation.slice(0, 2000),
      difficulty: raw.difficulty || difficulty,
      ...(raw.concept_id ? { concept_id: raw.concept_id } : {}),
    });
    if (valid.length >= requestedCount) break;
  }

  return {
    valid,
    rejected,
    shortfall: Math.max(0, requestedCount - valid.length),
  };
}

function validateNotes(sections) {
  const clean = [];
  const seenHeadings = new Set();
  for (const sec of sections || []) {
    const heading = String(sec.heading || '').trim();
    if (!heading) continue;
    const hKey = heading.toLowerCase();
    if (seenHeadings.has(hKey)) continue;
    seenHeadings.add(hKey);

    const seenPoints = new Set();
    const points = [];
    for (const p of sec.points || []) {
      const pt = String(p || '').trim();
      const pk = pt.toLowerCase();
      if (pt && !seenPoints.has(pk)) {
        seenPoints.add(pk);
        points.push(pt);
      }
    }
    if (points.length) clean.push({ heading, points });
  }
  return clean;
}

/**
 * Verifies PDF Chat citations against the actual retrieved chunks:
 * - Strips hallucinated page numbers not present in retrieved chunks (when chunks have page_numbers).
 * - Enforces citations = [] whenever notFound = true.
 */
function validatePdfChatReply(reply, { retrievedChunks = [] }) {
  if (reply.notFound) {
    return {
      content: reply.content,
      bullets: [],
      citations: [],
      notFound: true,
    };
  }

  const validPages = new Set(
    retrievedChunks.map((c) => c.page_number).filter((p) => Number.isInteger(p) && p >= 1),
  );
  const citations = (reply.citations || []).filter((cit) => {
    if (!Number.isInteger(cit.page) || cit.page < 1) return false;
    if (validPages.size > 0 && !validPages.has(cit.page)) return false;
    return Boolean(String(cit.quote || '').trim());
  });

  const bullets = (reply.bullets || []).map((b) => ({
    text: b.text,
    ...(b.page && (validPages.size === 0 || validPages.has(b.page)) ? { page: b.page } : {}),
  }));

  return {
    content: reply.content,
    ...(bullets.length ? { bullets } : {}),
    citations,
    notFound: false,
  };
}

/**
 * Verifies YouTube Chat timestamps against video duration bounds.
 * Enforces timestamps = [] whenever notFound = true.
 */
function validateYoutubeChatReply(reply, { durationSeconds = null }) {
  if (reply.notFound) {
    return { content: reply.content, timestamps: [], notFound: true };
  }
  const timestamps = (reply.timestamps || []).filter((ts) => {
    const sec = parseTsSeconds(ts.time);
    if (sec === null) return false;
    if (Number.isFinite(durationSeconds) && durationSeconds > 0 && sec > durationSeconds + 5) {
      return false;
    }
    return Boolean(String(ts.text || '').trim());
  });
  return {
    content: reply.content,
    timestamps,
    notFound: false,
  };
}

/* ---------------- Tier 2: Targeted Batched Slot Repair (0 calls when clean) ---------------- */

const repairCardsSchema = z.object({
  cards: z.array(z.object({ question: z.string().trim().min(1).max(2000), answer: z.string().trim().min(1).max(2000) })).min(1).max(30),
});

const repairQuizSchema = z.object({
  questions: z
    .array(
      z.object({
        question_text: z.string().trim().min(1).max(1000),
        options: z.array(z.string().trim().min(1).max(500)).length(4),
        correct_option: z.number().int().min(0).max(3),
        explanation: z.string().trim().min(1).max(2000),
        difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
      }),
    )
    .min(1)
    .max(25),
});

function createQualityValidationService({ ai, config = {} }) {
  async function repairFlashcardShortfall({
    userId,
    shortfall,
    materialContext,
    difficulty,
    existingQuestions,
  }) {
    if (!config.aiEnableValidationRepair || shortfall <= 0) return [];
    try {
      const { data } = await ai.completeJson({
        userId,
        feature: 'flashcard',
        tier: 'fast',
        systemPrompt: [
          'You are EduNexa AI repairing a flashcard set by generating ONLY the missing unique active-recall cards as strict JSON.',
          'Do NOT repeat or paraphrase any question in the already-generated list.',
          'Return ONLY JSON: { "cards": [{ "question": string, "answer": string }] }.',
        ].join(' '),
        userPrompt: [
          `Generate exactly ${shortfall} NEW unique flashcards at "${difficulty}" difficulty.`,
          `Already-used questions (DO NOT REPEAT):\n${existingQuestions.slice(0, 40).map((q) => `- ${q}`).join('\n')}`,
          `<source_material>\n${materialContext}\n</source_material>`,
        ].join('\n\n'),
        schema: repairCardsSchema,
        maxTokens: 2048,
      });
      return data.cards;
    } catch {
      return [];
    }
  }

  async function repairQuizShortfall({
    userId,
    shortfall,
    materialContext,
    difficulty,
    existingQuestions,
  }) {
    if (!config.aiEnableValidationRepair || shortfall <= 0) return [];
    try {
      const { data } = await ai.completeJson({
        userId,
        feature: 'quiz',
        tier: 'fast',
        systemPrompt: [
          'You are EduNexa AI generating ONLY the missing unique multiple-choice questions as strict JSON.',
          'Each question MUST have 4 distinct options, 0-based correct_option (0..3), and a clear explanation.',
          'Do NOT repeat any existing question stem.',
          'Return ONLY JSON: { "questions": [{ "question_text": string, "options": [string,string,string,string], "correct_option": 0|1|2|3, "explanation": string, "difficulty": "easy"|"medium"|"hard" }] }.',
        ].join(' '),
        userPrompt: [
          `Generate exactly ${shortfall} NEW unique MCQs at "${difficulty}" difficulty.`,
          `Already-used questions (DO NOT REPEAT):\n${existingQuestions.slice(0, 40).map((q) => `- ${q}`).join('\n')}`,
          `<source_material>\n${materialContext}\n</source_material>`,
        ].join('\n\n'),
        schema: repairQuizSchema,
        maxTokens: 2500,
      });
      return data.questions;
    } catch {
      return [];
    }
  }

  return {
    validateFlashcards,
    validateQuizQuestions,
    validateNotes,
    validatePdfChatReply,
    validateYoutubeChatReply,
    repairFlashcardShortfall,
    repairQuizShortfall,
  };
}

module.exports = {
  createQualityValidationService,
  validateFlashcards,
  validateQuizQuestions,
  validateNotes,
  validatePdfChatReply,
  validateYoutubeChatReply,
  cleanPrefixArtifacts,
  normalizeStem,
  tokenJaccard,
};
