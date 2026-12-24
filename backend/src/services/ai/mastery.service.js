'use strict';

/**
 * User Learning Progress Layer (cleanly separated from Shared Knowledge Layer).
 * Tracks student-specific proficiency per knowledge_concept in user_concept_mastery.
 */
function createMasteryService({ db }) {
  async function recordFlashcardReview(userId, cardId, status) {
    if (!['known', 'review'].includes(status)) return;
    try {
      const { rows } = await db.query(
        `SELECT f.concept_id, kc.document_id
           FROM flashcards f
           JOIN knowledge_concepts kc ON kc.concept_id = f.concept_id
          WHERE f.card_id = $1 AND kc.user_id = $2`,
        [cardId, userId],
      );
      if (!rows[0]?.concept_id) return;
      const { concept_id: conceptId, document_id: documentId } = rows[0];

      const isKnown = status === 'known';
      const delta = isKnown ? 25 : -20;
      const initialScore = isKnown ? 65 : 20;

      await db.query(
        `INSERT INTO user_concept_mastery
           (user_id, concept_id, document_id, mastery_score, seen_count, correct_count, wrong_count, review_flagged_count, last_reviewed_at, next_review_at)
         VALUES ($1, $2, $3, $4, 1, $5, 0, $6, now(), CASE WHEN $7 THEN now() + interval '3 days' ELSE now() END)
         ON CONFLICT (user_id, concept_id) DO UPDATE
            SET mastery_score = GREATEST(0, LEAST(100, user_concept_mastery.mastery_score + $8)),
                seen_count = user_concept_mastery.seen_count + 1,
                correct_count = user_concept_mastery.correct_count + $5,
                review_flagged_count = user_concept_mastery.review_flagged_count + $6,
                last_reviewed_at = now(),
                next_review_at = CASE WHEN $7 THEN now() + interval '3 days' ELSE now() END`,
        [userId, conceptId, documentId, initialScore, isKnown ? 1 : 0, isKnown ? 0 : 1, isKnown, delta],
      );
    } catch {
      // Never block flashcard study actions on background mastery telemetry
    }
  }

  async function recordQuizAttemptMastery(userId, reviewItems) {
    if (!Array.isArray(reviewItems) || !reviewItems.length) return;
    try {
      const qIds = reviewItems.map((r) => r.question_id).filter(Boolean);
      if (!qIds.length) return;

      const { rows } = await db.query(
        `SELECT qq.question_id, qq.concept_id, kc.document_id
           FROM quiz_questions qq
           JOIN knowledge_concepts kc ON kc.concept_id = qq.concept_id
          WHERE qq.question_id = ANY($1::uuid[]) AND kc.user_id = $2`,
        [qIds, userId],
      );
      if (!rows.length) return;

      const byQuestion = new Map(rows.map((r) => [r.question_id, r]));
      for (const item of reviewItems) {
        const match = byQuestion.get(item.question_id);
        if (!match) continue;
        const ok = Boolean(item.is_correct);
        const delta = ok ? 20 : -25;
        const initialScore = ok ? 70 : 15;
        await db.query(
          `INSERT INTO user_concept_mastery
             (user_id, concept_id, document_id, mastery_score, seen_count, correct_count, wrong_count, last_reviewed_at, next_review_at)
           VALUES ($1, $2, $3, $4, 1, $5, $6, now(), CASE WHEN $7 THEN now() + interval '4 days' ELSE now() END)
           ON CONFLICT (user_id, concept_id) DO UPDATE
              SET mastery_score = GREATEST(0, LEAST(100, user_concept_mastery.mastery_score + $8)),
                  seen_count = user_concept_mastery.seen_count + 1,
                  correct_count = user_concept_mastery.correct_count + $5,
                  wrong_count = user_concept_mastery.wrong_count + $6,
                  last_reviewed_at = now(),
                  next_review_at = CASE WHEN $7 THEN now() + interval '4 days' ELSE now() END`,
          [userId, match.concept_id, match.document_id, initialScore, ok ? 1 : 0, ok ? 0 : 1, ok, delta],
        );
      }
    } catch {
      // Never fail quiz submission due to mastery telemetry
    }
  }

  async function getMasteryMap(userId, docIds) {
    if (!docIds || !docIds.length) return new Map();
    const { rows } = await db.query(
      `SELECT concept_id, mastery_score, seen_count, correct_count, wrong_count, review_flagged_count, last_reviewed_at, next_review_at
         FROM user_concept_mastery
        WHERE user_id = $1 AND document_id = ANY($2::uuid[])`,
      [userId, docIds],
    );
    return new Map(rows.map((r) => [r.concept_id, r]));
  }

  return {
    recordFlashcardReview,
    recordQuizAttemptMastery,
    getMasteryMap,
  };
}

module.exports = { createMasteryService };
