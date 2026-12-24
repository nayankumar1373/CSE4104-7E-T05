'use strict';

function tokenizeKeywords(text) {
  return [
    ...new Set(
      String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2),
    ),
  ];
}

function parseQuestionTimestampSec(question) {
  const m = String(question || '').match(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/);
  if (!m) return null;
  if (m[1] !== undefined) {
    return Number.parseInt(m[1], 10) * 3600 + Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10);
  }
  return Number.parseInt(m[2], 10) * 60 + Number.parseInt(m[3], 10);
}

/**
 * Expands short/anaphoric follow-up questions ("give an example of it", "why does that happen?")
 * using keywords from the last assistant message — zero extra AI call.
 */
function expandFollowUpQuery(question, recentHistory = []) {
  const trimmed = String(question || '').trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  const hasPronoun = /\b(it|this|that|they|them|those|these|above|previous|former|latter|second|third|more)\b/i.test(trimmed);
  if (words.length >= 8 && !hasPronoun) return trimmed;
  const lastAssistant = [...(recentHistory || [])].reverse().find((m) => m.sender === 'assistant' || m.role === 'assistant');
  if (!lastAssistant?.content) return trimmed;
  const extra = tokenizeKeywords(lastAssistant.content).slice(0, 10).join(' ');
  return extra ? `${trimmed} ${extra}` : trimmed;
}

/**
 * Reciprocal Rank Fusion over ranked candidate lists.
 * @param {Array<Array<{ id: string, weight?: number }>>} rankedLists
 */
function reciprocalRankFusion(rankedLists, k = 60) {
  const scores = new Map();
  for (const list of rankedLists) {
    for (let rank = 0; rank < list.length; rank += 1) {
      const item = list[rank];
      if (!item || !item.id) continue;
      const w = item.weight ?? 1;
      scores.set(item.id, (scores.get(item.id) || 0) + w / (k + rank + 1));
    }
  }
  return scores;
}

function createRetrievalService({ db, mastery }) {
  /* ---------------- 1. Flashcards: Concept-Based Coverage Retrieval ---------------- */

  async function retrieveForFlashcards({ userId, knowledgeList, difficulty, count }) {
    const docIds = knowledgeList.map((k) => k.document_id).filter(Boolean);
    const allConcepts = knowledgeList.flatMap((k) =>
      (k.concepts || []).map((c) => ({ ...c, document_title: k.docTitle || '' })),
    );
    if (!allConcepts.length) return { concepts: [], existingStems: [] };

    const [existingCardsRes, masteryMap] = await Promise.all([
      docIds.length
        ? db.query(
            `SELECT f.question, f.concept_id
               FROM flashcards f
               JOIN flashcard_sets s ON s.set_id = f.set_id
              WHERE s.user_id = $1 AND s.document_id = ANY($2::uuid[])
              ORDER BY s.created_at DESC
              LIMIT 120`,
            [userId, docIds],
          )
        : Promise.resolve({ rows: [] }),
      mastery ? mastery.getMasteryMap(userId, docIds) : Promise.resolve(new Map()),
    ]);

    const coveredIds = new Set(existingCardsRes.rows.map((r) => r.concept_id).filter(Boolean));
    const existingStems = existingCardsRes.rows.map((r) => r.question).filter(Boolean);

    const scored = allConcepts.map((c) => {
      const m = masteryMap.get(c.concept_id);
      let score = (c.importance || 3) * 8;
      if (!coveredIds.has(c.concept_id)) score += 40; // strongly prefer uncovered concepts
      if (m && (m.mastery_score < 50 || m.review_flagged_count > 0)) score += 25;
      if (c.difficulty === difficulty) score += 10;
      return { concept: c, score };
    });
    scored.sort((a, b) => b.score - a.score);

    // Balance across concept kinds so cards mix definition, concept, comparison, process, and example
    const targetLimit = Math.min(allConcepts.length, Math.max(count + 5, 12), 25);
    const selected = [];
    const selectedIds = new Set();
    const byKind = new Map();
    for (const item of scored) {
      const kind = item.concept.kind || 'concept';
      if (!byKind.has(kind)) byKind.set(kind, []);
      byKind.get(kind).push(item.concept);
    }

    // Round-robin pass across kinds first to guarantee archetype diversity
    const kinds = [...byKind.keys()];
    let progressed = true;
    while (selected.length < targetLimit && progressed) {
      progressed = false;
      for (const kind of kinds) {
        const bucket = byKind.get(kind);
        while (bucket.length > 0 && selectedIds.has(bucket[0].concept_id)) bucket.shift();
        if (bucket.length > 0 && selected.length < targetLimit) {
          const picked = bucket.shift();
          selected.push(picked);
          selectedIds.add(picked.concept_id);
          progressed = true;
        }
      }
    }

    return { concepts: selected, existingStems };
  }

  /* ---------------- 2. Quiz: Topic Distribution + Learning Objectives Retrieval ---------------- */

  async function retrieveForQuiz({ userId, knowledgeList, difficulty, count }) {
    const docIds = knowledgeList.map((k) => k.document_id).filter(Boolean);
    const allConcepts = knowledgeList.flatMap((k) =>
      (k.concepts || []).map((c) => ({ ...c, document_title: k.docTitle || '' })),
    );
    if (!allConcepts.length) return { concepts: [], topics: [], existingStems: [] };

    const [existingQRes, masteryMap] = await Promise.all([
      docIds.length
        ? db.query(
            `SELECT qq.question_text, qq.concept_id
               FROM quiz_questions qq
               JOIN quizzes q ON q.quiz_id = qq.quiz_id
              WHERE q.user_id = $1 AND q.document_id = ANY($2::uuid[])
              ORDER BY q.created_at DESC
              LIMIT 120`,
            [userId, docIds],
          )
        : Promise.resolve({ rows: [] }),
      mastery ? mastery.getMasteryMap(userId, docIds) : Promise.resolve(new Map()),
    ]);

    const existingStems = existingQRes.rows.map((r) => r.question_text).filter(Boolean);

    // Group concepts by (document_id + topic_id) for stratified topic distribution
    const topicBuckets = new Map();
    for (const c of allConcepts) {
      const bucketKey = `${c.document_id}:${c.topic_id || 't1'}`;
      if (!topicBuckets.has(bucketKey)) topicBuckets.set(bucketKey, []);
      const m = masteryMap.get(c.concept_id);
      let objectiveScore = (c.importance || 3) * 10;
      if (m && (m.wrong_count > 0 || m.mastery_score < 50)) objectiveScore += 35; // weak-topic boost
      if (!m) objectiveScore += 15; // untested learning objective boost
      if (c.difficulty === difficulty) objectiveScore += 12;
      topicBuckets.get(bucketKey).push({ concept: c, score: objectiveScore });
    }

    for (const bucket of topicBuckets.values()) {
      bucket.sort((a, b) => b.score - a.score);
    }

    // Stratified round-robin across ALL topics so every chapter/topic gets proportional coverage
    const targetLimit = Math.min(allConcepts.length, Math.max(count + 4, 10), 22);
    const selected = [];
    const keys = [...topicBuckets.keys()];
    let progressed = true;
    while (selected.length < targetLimit && progressed) {
      progressed = false;
      for (const key of keys) {
        const bucket = topicBuckets.get(key);
        if (bucket.length > 0 && selected.length < targetLimit) {
          selected.push(bucket.shift().concept);
          progressed = true;
        }
      }
    }

    const topics = knowledgeList.flatMap((k) => (k.outline || []).map((t) => ({ ...t, document_id: k.document_id })));
    return { concepts: selected, topics, existingStems };
  }

  /* ---------------- 3. AI Notes: Hierarchical Topic Retrieval ---------------- */

  function retrieveForNotes({ knowledgeList, style = 'concise' }) {
    const sections = [];
    const allTerminology = [];
    const allFormulas = [];
    const allComparisons = [];

    for (const kb of knowledgeList) {
      const conceptsByTopic = new Map();
      for (const c of kb.concepts || []) {
        const tid = c.topic_id || 't1';
        if (!conceptsByTopic.has(tid)) conceptsByTopic.set(tid, []);
        conceptsByTopic.get(tid).push(c);
      }

      const outline = Array.isArray(kb.outline) && kb.outline.length
        ? kb.outline
        : [{ topicId: 't1', title: kb.docTitle || 'Study Material', subtopics: [] }];

      for (const topic of outline) {
        const topicConcepts = (conceptsByTopic.get(topic.topicId) || [])
          .sort((a, b) => (b.importance || 3) - (a.importance || 3))
          .slice(0, style === 'detailed' ? 12 : 6);
        sections.push({
          documentTitle: kb.docTitle || '',
          topicId: topic.topicId,
          title: topic.title,
          subtopics: topic.subtopics || [],
          pageRange: topic.pageRange || null,
          timeRangeSec: topic.timeRangeSec || null,
          concepts: topicConcepts,
        });
      }

      for (const t of kb.terminology || []) allTerminology.push(t);
      for (const f of kb.formulas || []) allFormulas.push(f);
      for (const c of kb.comparisons || []) allComparisons.push(c);
    }

    return {
      overview: knowledgeList.map((k) => k.overview).filter(Boolean).join(' '),
      sections,
      terminology: allTerminology.slice(0, style === 'detailed' ? 25 : 12),
      formulas: allFormulas.slice(0, style === 'detailed' ? 20 : 10),
      comparisons: allComparisons.slice(0, style === 'detailed' ? 12 : 6),
    };
  }

  /* ---------------- 4. PDF Chat: Hybrid Semantic + Keyword Retrieval (RRF) ---------------- */

  async function retrieveForPdfChat({
    userId,
    docIds,
    question,
    recentHistory = [],
    topK = 6,
    queryEmbedding = null,
  }) {
    if (!docIds || !docIds.length) return { chunks: [], matchedConcepts: [] };
    const expandedQuery = expandFollowUpQuery(question, recentHistory);
    const keywords = tokenizeKeywords(expandedQuery);

    // Signal A: Indexed GIN FTS on document_chunks.search_tsv (falls back gracefully if search_tsv null)
    const ftsPromise = db.query(
      `SELECT c.chunk_id, c.document_id, d.title AS doc_title, c.chunk_index, c.page_number,
              c.section_title, c.start_seconds, c.end_seconds, c.content,
              ts_rank_cd(COALESCE(c.search_tsv, to_tsvector('english', c.content)), plainto_tsquery('english', $2)) AS fts_rank
         FROM document_chunks c
         JOIN documents d ON d.document_id = c.document_id
        WHERE c.document_id = ANY($1::uuid[])
        ORDER BY fts_rank DESC, c.chunk_index ASC
        LIMIT 60`,
      [docIds, expandedQuery],
    );

    // Signal B: Structured Concept Match on knowledge_concepts.search_tsv
    const conceptPromise = userId
      ? db.query(
          `SELECT concept_id, document_id, topic_path, title, kind, definition, source_evidence,
                  ts_rank_cd(search_tsv, plainto_tsquery('english', $3)) AS fts_rank
             FROM knowledge_concepts
            WHERE user_id = $1 AND document_id = ANY($2::uuid[])
            ORDER BY fts_rank DESC, importance DESC
            LIMIT 12`,
          [userId, docIds, expandedQuery],
        )
      : Promise.resolve({ rows: [] });

    // Signal C (optional v2): pgvector cosine similarity if queryEmbedding provided
    const vectorPromise =
      Array.isArray(queryEmbedding) && queryEmbedding.length > 0
        ? db
            .query(
              `SELECT c.chunk_id, c.document_id, d.title AS doc_title, c.chunk_index, c.page_number,
                      c.section_title, c.start_seconds, c.end_seconds, c.content,
                      1 - (c.embedding <=> $2::vector) AS vec_score
                 FROM document_chunks c
                 JOIN documents d ON d.document_id = c.document_id
                WHERE c.document_id = ANY($1::uuid[]) AND c.embedding IS NOT NULL
                ORDER BY c.embedding <=> $2::vector
                LIMIT 20`,
              [docIds, `[${queryEmbedding.join(',')}]`],
            )
            .catch(() => ({ rows: [] }))
        : Promise.resolve({ rows: [] });

    const [ftsRes, conceptRes, vecRes] = await Promise.all([ftsPromise, conceptPromise, vectorPromise]);
    const chunkById = new Map();
    for (const r of [...ftsRes.rows, ...vecRes.rows]) {
      if (!chunkById.has(r.chunk_id)) chunkById.set(r.chunk_id, r);
    }

    // Score keyword overlap over candidate chunks
    const keywordRanked = [...chunkById.values()]
      .map((row) => {
        const lower = row.content.toLowerCase();
        let hits = 0;
        for (const kw of keywords) {
          if (lower.includes(kw)) hits += 1;
        }
        return { id: row.chunk_id, score: keywords.length ? hits / keywords.length : 0 };
      })
      .sort((a, b) => b.score - a.score);

    const ftsRanked = ftsRes.rows
      .filter((r) => Number(r.fts_rank) > 0)
      .map((r) => ({ id: r.chunk_id, weight: 1.4 }));

    const vecRanked = vecRes.rows.map((r) => ({ id: r.chunk_id, weight: 1.5 }));

    // Boost chunks referenced by top matched concepts' source_evidence!
    const matchedConcepts = conceptRes.rows
      .filter((c) => {
        if (Number(c.fts_rank) > 0) return true;
        const hay = `${c.title} ${c.definition} ${c.topic_path}`.toLowerCase();
        return keywords.some((kw) => hay.includes(kw));
      })
      .slice(0, 4);

    const conceptChunkRanked = [];
    for (const c of matchedConcepts) {
      for (const ev of c.source_evidence || []) {
        if (ev?.chunk_id) conceptChunkRanked.push({ id: ev.chunk_id, weight: 1.3 });
      }
    }

    // Fetch any concept-cited chunks not already in candidate pool
    const missingChunkIds = conceptChunkRanked
      .map((x) => x.id)
      .filter((id) => !chunkById.has(id));
    if (missingChunkIds.length > 0) {
      const extra = await db.query(
        `SELECT c.chunk_id, c.document_id, d.title AS doc_title, c.chunk_index, c.page_number,
                c.section_title, c.start_seconds, c.end_seconds, c.content
           FROM document_chunks c
           JOIN documents d ON d.document_id = c.document_id
          WHERE c.chunk_id = ANY($1::uuid[]) AND c.document_id = ANY($2::uuid[])`,
        [missingChunkIds, docIds],
      );
      for (const r of extra.rows) chunkById.set(r.chunk_id, r);
    }

    const rrfScores = reciprocalRankFusion([ftsRanked, keywordRanked, conceptChunkRanked, vecRanked]);
    const allScored = [...chunkById.values()]
      .map((row) => ({ ...row, score: rrfScores.get(row.chunk_id) || 0 }))
      .sort((a, b) => b.score - a.score || a.chunk_index - b.chunk_index);

    // Multi-PDF diversity guarantee: reserve top 1-2 chunks from every attached document
    if (docIds.length > 1 && allScored.length > topK) {
      const picked = [];
      const pickedIds = new Set();
      const perDocFloor = Math.max(1, Math.floor(topK / docIds.length));
      for (const dId of docIds) {
        const docHits = allScored.filter((r) => r.document_id === dId).slice(0, perDocFloor);
        for (const h of docHits) {
          if (!pickedIds.has(h.chunk_id) && picked.length < topK) {
            picked.push(h);
            pickedIds.add(h.chunk_id);
          }
        }
      }
      for (const h of allScored) {
        if (picked.length >= topK) break;
        if (!pickedIds.has(h.chunk_id)) {
          picked.push(h);
          pickedIds.add(h.chunk_id);
        }
      }
      return { chunks: picked, matchedConcepts };
    }

    return { chunks: allScored.slice(0, topK), matchedConcepts };
  }

  /* ---------------- 5. YouTube Chat: Timestamp-Aware & Chapter Retrieval ---------------- */

  async function retrieveForYoutubeChat({ userId, docIds, question, recentHistory = [], topK = 6 }) {
    if (!docIds || !docIds.length) return { chunks: [], matchedConcepts: [], outline: [], descriptionChunk: null };

    // Load video description chunk (if indexed) + outline for chapter-wise lookup
    const [kbRes, descRes] = await Promise.all([
      userId
        ? db.query(
            `SELECT document_id, outline FROM document_knowledge
              WHERE user_id = $1 AND document_id = ANY($2::uuid[]) AND status = 'ready'`,
            [userId, docIds],
          )
        : Promise.resolve({ rows: [] }),
      db.query(
        `SELECT c.chunk_id, c.document_id, d.title AS doc_title, c.chunk_index, c.section_title, c.content
           FROM document_chunks c
           JOIN documents d ON d.document_id = c.document_id
          WHERE c.document_id = ANY($1::uuid[]) AND c.section_title = 'Video Description & Links'
          ORDER BY c.chunk_index ASC
          LIMIT 1`,
        [docIds],
      ),
    ]);
    const outline = kbRes.rows.flatMap((r) => r.outline || []);
    const descriptionChunk = descRes.rows[0] || null;

    // 1. Direct timestamp lookup if student asked about a specific moment (e.g. "at 12:30")
    const targetSec = parseQuestionTimestampSec(question);
    let timeChunks = [];
    if (targetSec !== null) {
      const { rows } = await db.query(
        `SELECT c.chunk_id, c.document_id, d.title AS doc_title, c.chunk_index, c.page_number,
                c.section_title, c.start_seconds, c.end_seconds, c.content
           FROM document_chunks c
           JOIN documents d ON d.document_id = c.document_id
          WHERE c.document_id = ANY($1::uuid[])
            AND c.start_seconds IS NOT NULL
            AND c.start_seconds <= $2 + 45
            AND COALESCE(c.end_seconds, c.start_seconds + 60) >= GREATEST(0, $2 - 45)
          ORDER BY ABS(c.start_seconds - $2) ASC
          LIMIT $3`,
        [docIds, targetSec, topK],
      );
      timeChunks = rows;
    }

    // 2. Chapter/topic range match against outline
    let chapterChunks = [];
    if (!timeChunks.length && outline.length) {
      const qLower = String(question || '').toLowerCase();
      const matchedTopic = outline.find(
        (t) =>
          t.timeRangeSec &&
          t.title &&
          (qLower.includes(t.title.toLowerCase()) ||
            (t.subtopics || []).some((sub) => qLower.includes(sub.toLowerCase()))),
      );
      if (matchedTopic?.timeRangeSec) {
        const [startS, endS] = matchedTopic.timeRangeSec;
        const { rows } = await db.query(
          `SELECT c.chunk_id, c.document_id, d.title AS doc_title, c.chunk_index, c.page_number,
                  c.section_title, c.start_seconds, c.end_seconds, c.content
             FROM document_chunks c
             JOIN documents d ON d.document_id = c.document_id
            WHERE c.document_id = ANY($1::uuid[])
              AND c.start_seconds IS NOT NULL
              AND c.start_seconds <= $3 + 15
              AND COALESCE(c.end_seconds, c.start_seconds) >= GREATEST(0, $2 - 15)
            ORDER BY c.chunk_index ASC
            LIMIT $4`,
          [docIds, startS, endS, topK],
        );
        chapterChunks = rows;
      }
    }

    // 3. Hybrid transcript FTS + Concept RRF
    const hybrid = await retrieveForPdfChat({
      userId,
      docIds,
      question,
      recentHistory,
      topK,
    });

    const combined = [];
    const seen = new Set(descriptionChunk ? [descriptionChunk.chunk_id] : []);
    for (const c of [...timeChunks, ...chapterChunks, ...hybrid.chunks]) {
      if (!seen.has(c.chunk_id) && combined.length < topK) {
        combined.push(c);
        seen.add(c.chunk_id);
      }
    }

    // 4. +/- 1 adjacent-chunk window expansion around top hit so spoken explanations aren't cut mid-thought
    if (combined.length > 0 && combined.length < topK) {
      const top = combined[0];
      const neighborIdx = [top.chunk_index - 1, top.chunk_index + 1].filter((i) => i >= 0);
      if (neighborIdx.length) {
        const { rows: neighbors } = await db.query(
          `SELECT c.chunk_id, c.document_id, d.title AS doc_title, c.chunk_index, c.page_number,
                  c.section_title, c.start_seconds, c.end_seconds, c.content
             FROM document_chunks c
             JOIN documents d ON d.document_id = c.document_id
            WHERE c.document_id = $1 AND c.chunk_index = ANY($2::int[])
            ORDER BY c.chunk_index ASC`,
          [top.document_id, neighborIdx],
        );
        for (const n of neighbors) {
          if (!seen.has(n.chunk_id) && combined.length < topK) {
            combined.push(n);
            seen.add(n.chunk_id);
          }
        }
      }
    }

    combined.sort((a, b) => a.chunk_index - b.chunk_index);
    return { chunks: combined, matchedConcepts: hybrid.matchedConcepts, outline, descriptionChunk };
  }

  return {
    retrieveForFlashcards,
    retrieveForQuiz,
    retrieveForNotes,
    retrieveForPdfChat,
    retrieveForYoutubeChat,
  };
}

module.exports = {
  createRetrievalService,
  reciprocalRankFusion,
  expandFollowUpQuery,
  parseQuestionTimestampSec,
  tokenizeKeywords,
};
