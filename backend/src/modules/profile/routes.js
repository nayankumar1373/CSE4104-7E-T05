'use strict';
const { ok, noContent } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, z, buildSet } = require('../../core/validate');
const { publicUser, USER_COLUMNS } = require('../shared');

const schemas = {
  update: z.object({
    full_name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120).optional(),
    avatar_url: z.string().trim().max(1000)
      .refine(
        (v) => /^\/avatars\/avatar-(?:[1-9]|10)\.png$/i.test(v) || /^https?:\/\/.+/i.test(v),
        'avatar_url must be a valid preset avatar or http(s) URL',
      ).nullable().optional(),
  }).refine((v) => Object.keys(v).length > 0, 'Send at least one field to update'),
  theme: z.object({ theme: z.enum(['light', 'dark'], { errorMap: () => ({ message: 'theme must be light or dark' }) }) }),
  goal: z.object({ weekly_goal: z.number({ invalid_type_error: 'weekly_goal must be a number' }).int().min(1).max(200) }),
  remove: z.object({ confirmation: z.literal('DELETE', { errorMap: () => ({ message: 'Send {"confirmation": "DELETE"} to confirm' }) }) }),
};

module.exports = function profileRoutes(router, { db, shared, auth, authLimiter }) {
  const load = async (id) => (await db.query(`SELECT ${USER_COLUMNS} FROM users WHERE user_id = $1`, [id])).rows[0];

  // GET /api/profile  (UC-03)
  router.get('/api/profile', auth, async (ctx) => {
    const user = await load(ctx.user.id);
    if (user.role === 'admin') {
      return ok({
        ...publicUser(user),
        plan: { name: 'Admin', daily_ai_limit: 0, max_file_mb: 0, end_date: null },
        usage: { used: 0, remaining: 0 },
      });
    }
    const usage = await shared.getUsage(ctx.user.id);
    const plan = await shared.getPlan(ctx.user.id);
    return ok({
      ...publicUser(user),
      plan: { name: plan.plan_name, daily_ai_limit: plan.daily_ai_limit, max_file_mb: plan.max_file_mb, end_date: plan.end_date },
      usage: { used: usage.used, remaining: usage.remaining },
    });
  });

  // PUT /api/profile
  router.put('/api/profile', auth, async (ctx) => {
    const fields = parse(schemas.update, ctx.body);
    const set = buildSet(fields, 2);
    const { rows } = await db.query(
      `UPDATE users SET ${set.clause} WHERE user_id = $1 RETURNING ${USER_COLUMNS}`,
      [ctx.user.id, ...set.values],
    );
    return ok(publicUser(rows[0]));
  });

  // PUT /api/profile/theme
  router.put('/api/profile/theme', auth, async (ctx) => {
    const { theme } = parse(schemas.theme, ctx.body);
    await db.query('UPDATE users SET theme_pref = $1 WHERE user_id = $2', [theme, ctx.user.id]);
    return ok({ theme });
  });

  // PUT /api/profile/goal
  router.put('/api/profile/goal', auth, async (ctx) => {
    const { weekly_goal } = parse(schemas.goal, ctx.body);
    await db.query('UPDATE users SET weekly_goal = $1 WHERE user_id = $2', [weekly_goal, ctx.user.id]);
    return ok({ weekly_goal });
  });

  // DELETE /api/profile  (NFR-13) - removes the account and all own data (ON DELETE CASCADE)
  router.delete('/api/profile', auth, authLimiter, async (ctx) => {
    parse(schemas.remove, ctx.body);
    if (ctx.user.role === 'admin') {
      const { rows } = await db.query("SELECT count(*) AS n FROM users WHERE role = 'admin' AND status = 'active'");
      if (rows[0].n <= 1) throw E.conflict('LAST_ADMIN', 'The only administrator account cannot be deleted');
    }
    await db.query('DELETE FROM users WHERE user_id = $1', [ctx.user.id]);
    return noContent();
  });
};
