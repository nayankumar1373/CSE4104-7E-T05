'use strict';
const { ok, text } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parseId, parsePagination, paged, buildSet, z } = require('../../core/validate');

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the date format YYYY-MM-DD')
  .refine((v) => !Number.isNaN(Date.parse(v)), 'Not a real date');
const range = z.object({ from: day.optional(), to: day.optional() })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { message: 'from must not be after to', path: ['from'] });

const schemas = {
  users: z.object({
    q: z.string().trim().max(100).optional(),
    status: z.enum(['active', 'suspended']).optional(),
    role: z.enum(['student', 'admin']).optional(),
  }),
  status: z.object({ status: z.enum(['active', 'suspended'], { errorMap: () => ({ message: 'status must be active or suspended' }) }) }),
  report: z.object({
    type: z.enum(['usage', 'user-growth', 'payments'], { errorMap: () => ({ message: 'type must be usage, user-growth or payments' }) }),
    format: z.enum(['json', 'csv', 'pdf']).default('json'),
  }).and(range),
  plan: z.object({
    daily_ai_limit: z.number().int().min(0).max(100000).optional(),
    max_file_mb: z.number().int().min(1).max(500).optional(),
    price_bdt: z.number().min(0).max(100000).optional(),
    is_active: z.boolean().optional(),
  }).refine((v) => Object.keys(v).length > 0, 'Send at least one field to update'),
};

// Cells that start with = + - @ can run as formulas in Excel; neutralise them.
const csvCell = (value) => {
  let s = value === null || value === undefined ? '' : String(value instanceof Date ? value.toISOString() : value);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (rows) => {
  if (!rows.length) return '\n';
  const keys = Object.keys(rows[0]);
  return [keys.join(','), ...rows.map((r) => keys.map((k) => csvCell(r[k])).join(','))].join('\n') + '\n';
};

module.exports = function adminRoutes(router, { db, auth, admin }) {
  const guard = [auth, admin];
  const dates = (query) => { const r = parse(range, query); return [r.from ?? null, r.to ?? null]; };
  const RANGE = `(x.created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN COALESCE($1::date, app_today() - 29) AND COALESCE($2::date, app_today())`;

  // GET /api/admin/users  (UC-16)
  router.get('/api/admin/users', ...guard, async (ctx) => {
    const f = parse(schemas.users, ctx.query);
    const pg = parsePagination(ctx.query);
    const pattern = f.q ? `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const where = `($1::text IS NULL OR u.email ILIKE $1 OR u.full_name ILIKE $1)
                   AND ($2::text IS NULL OR u.status = $2) AND ($3::text IS NULL OR u.role = $3)`;
    const args = [pattern, f.status ?? null, f.role ?? null];
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT u.user_id, u.email, u.full_name, u.role, u.status, u.created_at, u.last_login_at, p.plan_name AS plan
           FROM users u LEFT JOIN v_user_current_plan p ON p.user_id = u.user_id
          WHERE ${where} ORDER BY u.created_at DESC LIMIT $4 OFFSET $5`, [...args, pg.limit, pg.offset]),
      db.query(`SELECT count(*) AS n FROM users u WHERE ${where}`, args),
    ]);
    return ok(paged(rows.rows, total.rows[0].n, pg));
  });

  // PATCH /api/admin/users/:id/status
  router.patch('/api/admin/users/:id/status', ...guard, async (ctx) => {
    const { status } = parse(schemas.status, ctx.body);
    const id = parseId(ctx.params.id);
    if (id === ctx.user.id) throw E.conflict('CANNOT_CHANGE_OWN_STATUS', 'You cannot change the status of your own account');
    // suspending also revokes the user's current tokens
    const { rows } = await db.query(
      `UPDATE users SET status = $1::text, token_version = token_version + CASE WHEN $1::text = 'suspended' THEN 1 ELSE 0 END
        WHERE user_id = $2 RETURNING user_id, email, full_name, role, status`, [status, id]);
    if (!rows[0]) throw E.notFound('User');
    return ok(rows[0]);
  });

  // GET /api/admin/activity?from=&to=  (UC-17)
  router.get('/api/admin/activity', ...guard, async (ctx) => {
    const [from, to] = dates(ctx.query);
    const [totals, signups, ai, events, aiErrors] = await Promise.all([
      db.query(`SELECT count(*) AS total_users,
                       count(*) FILTER (WHERE status = 'active') AS active_users,
                       count(*) FILTER (WHERE status = 'suspended') AS suspended_users FROM users`),
      db.query(`SELECT (x.created_at AT TIME ZONE 'Asia/Dhaka')::date::text AS day, count(*) AS signups
                  FROM users x WHERE ${RANGE} GROUP BY 1 ORDER BY 1`, [from, to]),
      db.query(`SELECT count(*) AS total, count(*) FILTER (WHERE status = 'error') AS errors,
                       COALESCE(sum(tokens_used), 0) AS tokens, COALESCE(round(avg(latency_ms)), 0)::int AS avg_latency_ms
                  FROM ai_request_logs x WHERE ${RANGE}`, [from, to]),
      db.query(`SELECT a.activity_type, a.created_at, u.email FROM activity_logs a JOIN users u USING (user_id)
                 ORDER BY a.created_at DESC LIMIT 20`),
      db.query(`SELECT feature, provider, model, created_at FROM ai_request_logs
                 WHERE status = 'error' ORDER BY created_at DESC LIMIT 10`),
    ]);
    return ok({ users: totals.rows[0], signups_per_day: signups.rows, ai_requests: ai.rows[0],
      recent_events: events.rows, recent_ai_errors: aiErrors.rows });
  });

  // GET /api/admin/reports?type=&from=&to=&format=  (UC-18)
  router.get('/api/admin/reports', ...guard, async (ctx) => {
    const input = parse(schemas.report, ctx.query);
    if (input.format === 'pdf') throw E.notImplemented('PDF reports are added in Week 09. Use format=json or format=csv');
    const args = [input.from ?? null, input.to ?? null];
    let sql;
    if (input.type === 'usage') {
      sql = `SELECT x.usage_date::text AS day, x.feature, sum(x.request_count) AS requests, count(DISTINCT x.user_id) AS users
               FROM usage_counters x WHERE x.usage_date BETWEEN COALESCE($1::date, app_today() - 29) AND COALESCE($2::date, app_today())
              GROUP BY 1, 2 ORDER BY 1, 2`;
    } else if (input.type === 'user-growth') {
      sql = `SELECT (x.created_at AT TIME ZONE 'Asia/Dhaka')::date::text AS day, count(*) AS new_users,
                    sum(count(*)) OVER (ORDER BY (x.created_at AT TIME ZONE 'Asia/Dhaka')::date)::int AS cumulative_in_range
               FROM users x WHERE ${RANGE} GROUP BY (x.created_at AT TIME ZONE 'Asia/Dhaka')::date ORDER BY 1`;
    } else {
      sql = `SELECT x.created_at::date::text AS day, x.transaction_ref, u.email, x.gateway, x.amount::float8 AS amount, x.currency, x.status
               FROM payments x JOIN subscriptions s USING (subscription_id) JOIN users u ON u.user_id = s.user_id
              WHERE ${RANGE} ORDER BY x.created_at`;
    }
    const { rows } = await db.query(sql, args);
    if (input.format === 'csv') {
      return text(toCsv(rows), {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="report-${input.type}.csv"`,
      });
    }
    return ok({ type: input.type, from: input.from ?? null, to: input.to ?? null, rows });
  });

  // GET /api/admin/plans  (UC-19)
  router.get('/api/admin/plans', ...guard, async () => {
    const { rows } = await db.query(
      `SELECT plan_id, name, daily_ai_limit, max_file_mb, price_bdt::float8 AS price_bdt, is_active FROM plans ORDER BY plan_id`);
    return ok({ data: rows });
  });

  // PUT /api/admin/plans/:id
  router.put('/api/admin/plans/:id', ...guard, async (ctx) => {
    const fields = parse(schemas.plan, ctx.body);
    const id = Number.parseInt(ctx.params.id, 10);
    if (!Number.isInteger(id) || id < 1) throw E.badRequest('INVALID_ID', 'Plan id must be a positive number');
    const set = buildSet(fields, 2);
    if (fields.is_active === false) {
      const free = await db.query(`SELECT 1 FROM plans WHERE plan_id = $1 AND name = 'Free'`, [id]);
      if (free.rowCount) throw E.conflict('FREE_PLAN_REQUIRED', 'The Free plan cannot be deactivated');
    }
    const { rows } = await db.query(
      `UPDATE plans SET ${set.clause} WHERE plan_id = $1
       RETURNING plan_id, name, daily_ai_limit, max_file_mb, price_bdt::float8 AS price_bdt, is_active`,
      [id, ...set.values]);
    if (!rows[0]) throw E.notFound('Plan');
    return ok(rows[0]);
  });

  // GET /api/admin/payments?from=&to=
  router.get('/api/admin/payments', ...guard, async (ctx) => {
    const [from, to] = dates(ctx.query);
    const pg = parsePagination(ctx.query);
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT x.payment_id, x.transaction_ref, u.email, pl.name AS plan, x.amount::float8 AS amount, x.currency,
                x.gateway, x.status, x.paid_at, x.created_at
           FROM payments x JOIN subscriptions s USING (subscription_id)
           JOIN users u ON u.user_id = s.user_id JOIN plans pl ON pl.plan_id = s.plan_id
          WHERE ${RANGE} ORDER BY x.created_at DESC LIMIT $3 OFFSET $4`, [from, to, pg.limit, pg.offset]),
      db.query(`SELECT count(*) AS n FROM payments x WHERE ${RANGE}`, [from, to]),
    ]);
    return ok(paged(rows.rows, total.rows[0].n, pg));
  });
};
