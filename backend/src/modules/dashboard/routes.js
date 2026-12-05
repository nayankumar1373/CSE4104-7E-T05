'use strict';
const { ok } = require('../../core/http');
const { parse, z } = require('../../core/validate');
const { NON_STUDY } = require('../shared');

module.exports = function dashboardRoutes(router, { db, shared, auth }) {
  const weekActivity = async (userId) => {
    const { rows } = await db.query(
      `SELECT activity_type, count(*) AS n FROM activity_logs
        WHERE user_id = $1 AND activity_type <> ALL ($2::text[])
          AND (created_at AT TIME ZONE 'Asia/Dhaka')::date > app_today() - 7
        GROUP BY activity_type ORDER BY activity_type`,
      [userId, NON_STUDY],
    );
    return rows.map((r) => ({ activity_type: r.activity_type, count: r.n }));
  };

  // GET /api/dashboard  (UC-04)
  router.get('/api/dashboard', auth, async (ctx) => {
    const id = ctx.user.id;
    const [week, streak, recent, counts, usage, goal] = await Promise.all([
      weekActivity(id),
      shared.getStreak(id),
      db.query(
        `SELECT activity_id, activity_type, ref_id, created_at FROM activity_logs
          WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`, [id]),
      db.query(
        `SELECT (SELECT count(*) FROM documents WHERE user_id = $1) AS documents,
                (SELECT count(*) FROM flashcard_sets WHERE user_id = $1) AS flashcard_sets,
                (SELECT count(*) FROM quizzes WHERE user_id = $1) AS quizzes,
                (SELECT count(*) FROM notes WHERE user_id = $1) AS notes,
                (SELECT count(*) FROM projects WHERE user_id = $1) AS projects`, [id]),
      shared.getUsage(id),
      db.query('SELECT weekly_goal FROM users WHERE user_id = $1', [id]),
    ]);
    const done = week.reduce((sum, a) => sum + a.count, 0);
    const target = goal.rows[0].weekly_goal;
    return ok({
      greeting: { name: ctx.user.fullName },
      progress_ring: { done, goal: target, percent: Math.min(100, Math.round((done / target) * 100)) },
      streak_days: streak,
      recent_activity: recent.rows,
      resources: counts.rows[0],
      usage,
    });
  });

  // GET /api/progress?range=week  (UC-14)
  router.get('/api/progress', auth, async (ctx) => {
    parse(z.object({ range: z.enum(['week']).optional() }), ctx.query);
    const [activities, streak] = await Promise.all([weekActivity(ctx.user.id), shared.getStreak(ctx.user.id)]);
    return ok({ range: 'week', activities, total: activities.reduce((s, a) => s + a.count, 0), streak_days: streak });
  });

  // GET /api/search?q=   (own notes, flashcard sets and documents)
  router.get('/api/search', auth, async (ctx) => {
    const { q } = parse(z.object({ q: z.string().trim().min(2, 'q must be at least 2 characters').max(100) }), ctx.query);
    // escape LIKE wildcards so "50%" is searched literally
    const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const { rows } = await db.query(
      `SELECT * FROM (
         SELECT 'note' AS type, note_id AS id, title, created_at FROM notes
          WHERE user_id = $1 AND (title ILIKE $2 OR content ILIKE $2)
         UNION ALL
         SELECT 'flashcard_set', set_id, title, created_at FROM flashcard_sets
          WHERE user_id = $1 AND title ILIKE $2
         UNION ALL
         SELECT 'document', document_id, title, uploaded_at FROM documents
          WHERE user_id = $1 AND title ILIKE $2
       ) r ORDER BY created_at DESC LIMIT 30`,
      [ctx.user.id, pattern],
    );
    return ok({ query: q, results: rows });
  });
};
