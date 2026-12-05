'use strict';
const { E } = require('../../core/errors');

// AI endpoints. The route, authentication and the daily usage check (UC-20, FR-54)
// are ready in Week 06. The AI call itself (AI Gateway, RAG) is built in Week 08,
// so these endpoints answer 501 after the usage check.
const AI_ENDPOINTS = [
  ['/api/flashcards/generate', 'flashcard'],
  ['/api/quizzes/generate', 'quiz'],
  ['/api/notes/generate', 'notes'],
  ['/api/chat/pdf', 'chat_pdf'],
  ['/api/chat/youtube', 'chat_youtube'],
  ['/api/tutor/chat', 'tutor'],
  ['/api/answers', 'instant_answer'],
  ['/api/projects/ideas', 'project'],
  ['/api/projects/outline', 'project'],
  ['/api/projects/draft', 'project'],
];

module.exports = function aiRoutes(router, { shared, auth }) {
  for (const [path, feature] of AI_ENDPOINTS) {
    router.post(path, auth, async (ctx) => {
      await shared.assertWithinDailyLimit(ctx.user.id);
      throw E.notImplemented(`AI generation for "${feature}" is added in Week 08 (AI Gateway integration)`);
    });
  }
};
module.exports.AI_ENDPOINTS = AI_ENDPOINTS;
