'use strict';
const { ok, created } = require('../../core/http');
const { parse, z } = require('../../core/validate');

const AI_ENDPOINTS = [
  ['/api/flashcards/generate', 'flashcard'],
  ['/api/quizzes/generate', 'quiz'],
  ['/api/notes/generate', 'notes'],
  ['/api/chat/pdf', 'chat_pdf'],
  ['/api/chat/youtube', 'chat_youtube'],
  ['/api/chat/youtube/summary', 'chat_youtube'],
];

const sourceEnum = z.enum(['topic', 'text', 'document', 'pdf', 'youtube', 'web', 'docx', 'pptx']);

const generateFlashcardsReq = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  source: sourceEnum.optional(),
  source_type: sourceEnum.optional(),
  topic: z.string().trim().min(1).max(300).optional(),
  text: z.string().trim().min(10).max(25_000).optional(),
  document_id: z.string().uuid().optional(),
  document_ids: z.array(z.string().uuid()).max(20).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  count: z.number().int().min(1).max(30).default(8),
});

const generateQuizReq = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  source: sourceEnum.optional(),
  source_type: sourceEnum.optional(),
  topic: z.string().trim().min(1).max(300).optional(),
  text: z.string().trim().min(10).max(25_000).optional(),
  document_id: z.string().uuid().optional(),
  document_ids: z.array(z.string().uuid()).max(20).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
  count: z.number().int().min(1).max(25).default(5),
});

const generateNotesReq = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  source: sourceEnum.optional(),
  source_type: sourceEnum.optional(),
  topic: z.string().trim().min(1).max(300).optional(),
  text: z.string().trim().min(10).max(25_000).optional(),
  document_id: z.string().uuid().optional(),
  document_ids: z.array(z.string().uuid()).max(20).optional(),
  style: z.enum(['concise', 'detailed']).default('concise'),
});

const chatQuestionReq = z
  .object({
    session_id: z.string().uuid({ message: 'session_id must be a valid UUID' }),
    content: z.string().trim().min(1).max(4000).optional(),
    question: z.string().trim().min(1).max(4000).optional(),
  })
  .refine((v) => Boolean(v.content || v.question), {
    message: 'content or question is required',
    path: ['content'],
  });

const youtubeSummaryReq = z.object({
  session_id: z.string().uuid({ message: 'session_id must be a valid UUID' }),
});

module.exports = function aiRoutes(router, { shared, aiFeatures, auth }) {
  // POST /api/flashcards/generate
  router.post('/api/flashcards/generate', auth, async (ctx) => {
    await shared.assertWithinDailyLimit(ctx.user.id);
    const input = parse(generateFlashcardsReq, ctx.body);
    return created(await aiFeatures.flashcards.generate({ userId: ctx.user.id, input }));
  });

  // POST /api/quizzes/generate
  router.post('/api/quizzes/generate', auth, async (ctx) => {
    await shared.assertWithinDailyLimit(ctx.user.id);
    const input = parse(generateQuizReq, ctx.body);
    return created(await aiFeatures.quizzes.generate({ userId: ctx.user.id, input }));
  });

  // POST /api/notes/generate
  router.post('/api/notes/generate', auth, async (ctx) => {
    await shared.assertWithinDailyLimit(ctx.user.id);
    const input = parse(generateNotesReq, ctx.body);
    return created(await aiFeatures.notes.generate({ userId: ctx.user.id, input }));
  });

  // POST /api/chat/pdf
  router.post('/api/chat/pdf', auth, async (ctx) => {
    await shared.assertWithinDailyLimit(ctx.user.id);
    const input = parse(chatQuestionReq, ctx.body);
    return ok(
      await aiFeatures.chat.answerPdfQuestion({
        userId: ctx.user.id,
        sessionId: input.session_id,
        questionText: input.content || input.question,
      }),
    );
  });

  // POST /api/chat/youtube
  router.post('/api/chat/youtube', auth, async (ctx) => {
    await shared.assertWithinDailyLimit(ctx.user.id);
    const input = parse(chatQuestionReq, ctx.body);
    return ok(
      await aiFeatures.chat.answerYoutubeQuestion({
        userId: ctx.user.id,
        sessionId: input.session_id,
        questionText: input.content || input.question,
      }),
    );
  });

  // POST /api/chat/youtube/summary
  router.post('/api/chat/youtube/summary', auth, async (ctx) => {
    await shared.assertWithinDailyLimit(ctx.user.id);
    const input = parse(youtubeSummaryReq, ctx.body);
    return ok(
      await aiFeatures.chat.summarizeYoutubeSession({
        userId: ctx.user.id,
        sessionId: input.session_id,
      }),
    );
  });
};

module.exports.AI_ENDPOINTS = AI_ENDPOINTS;
