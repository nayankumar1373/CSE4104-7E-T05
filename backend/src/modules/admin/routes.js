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
    plan: z.enum(['Free', 'Pro', 'Tester']).optional(),
  }),
  status: z.object({ status: z.enum(['active', 'suspended'], { errorMap: () => ({ message: 'status must be active or suspended' }) }) }),
  userPlan: z.object({
    plan: z.enum(['Free', 'Pro', 'Tester'], { errorMap: () => ({ message: 'plan must be Free, Pro or Tester' }) }),
  }),
  paymentReview: z.object({
    action: z.enum(['approve', 'reject'], { errorMap: () => ({ message: 'action must be approve or reject' }) }),
  }),
  paymentMethod: z.object({
    account_number: z.string().trim().min(5, 'Account number is too short').max(30),
    account_type: z.enum(['Personal', 'Merchant', 'Agent']).optional(),
  }),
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

module.exports = function adminRoutes(router, { db, config, shared, auth, admin }) {
  const guard = [auth, admin];
  const dates = (query) => { const r = parse(range, query); return [r.from ?? null, r.to ?? null]; };
  const RANGE = `(x.created_at AT TIME ZONE 'Asia/Dhaka')::date BETWEEN COALESCE($1::date, app_today() - 29) AND COALESCE($2::date, app_today())`;

  // GET /api/admin/users  (UC-16)
  router.get('/api/admin/users', ...guard, async (ctx) => {
    const f = parse(schemas.users, ctx.query);
    const pg = parsePagination(ctx.query);
    const pattern = f.q ? `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const where = `($1::text IS NULL OR u.email ILIKE $1 OR u.full_name ILIKE $1)
                   AND ($2::text IS NULL OR u.status = $2)
                   AND ($3::text IS NULL OR u.role = $3)
                   AND ($4::text IS NULL OR COALESCE(p.plan_name, 'Free') = $4)`;
    const args = [pattern, f.status ?? null, f.role ?? null, f.plan ?? null];
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT u.user_id, u.email, u.full_name, u.role, u.status, u.created_at, u.last_login_at,
                COALESCE(p.plan_name, CASE WHEN u.role = 'admin' THEN 'Admin' ELSE 'Free' END) AS plan,
                COALESCE(u7.requests_7d, 0)::int AS requests_7d
           FROM users u
           LEFT JOIN v_user_current_plan p ON p.user_id = u.user_id
           LEFT JOIN (
             SELECT user_id, SUM(request_count)::int AS requests_7d
               FROM usage_counters
              WHERE usage_date >= app_today() - 6
              GROUP BY user_id
           ) u7 ON u7.user_id = u.user_id
          WHERE ${where} ORDER BY u.created_at DESC LIMIT $5 OFFSET $6`, [...args, pg.limit, pg.offset]),
      db.query(
        `SELECT count(*) AS n
           FROM users u
           LEFT JOIN v_user_current_plan p ON p.user_id = u.user_id
          WHERE ${where}`, args),
    ]);
    return ok(paged(rows.rows, total.rows[0].n, pg));
  });

  // PATCH /api/admin/users/:id/status
  router.patch('/api/admin/users/:id/status', ...guard, async (ctx) => {
    const { status } = parse(schemas.status, ctx.body);
    const id = parseId(ctx.params.id);
    if (id === ctx.user.id) throw E.conflict('CANNOT_CHANGE_OWN_STATUS', 'You cannot change the status of your own account');
    const target = (await db.query('SELECT role FROM users WHERE user_id = $1', [id])).rows[0];
    if (!target) throw E.notFound('User');
    if (target.role === 'admin') {
      throw E.conflict('CANNOT_SUSPEND_ADMIN', 'Administrator accounts cannot be suspended from the console');
    }
    // suspending also revokes the user's current tokens
    const { rows } = await db.query(
      `UPDATE users SET status = $1::text, token_version = token_version + CASE WHEN $1::text = 'suspended' THEN 1 ELSE 0 END
        WHERE user_id = $2 RETURNING user_id, email, full_name, role, status`, [status, id]);
    return ok(rows[0]);
  });

  // PATCH /api/admin/users/:id/plan : assign Free, Pro (30d), or Tester (unlimited) to a student
  router.patch('/api/admin/users/:id/plan', ...guard, async (ctx) => {
    const { plan } = parse(schemas.userPlan, ctx.body);
    const id = parseId(ctx.params.id);
    const target = (await db.query('SELECT user_id, email, full_name, role, status FROM users WHERE user_id = $1', [id])).rows[0];
    if (!target) throw E.notFound('User');
    if (target.role === 'admin') {
      throw E.conflict('CANNOT_CHANGE_ADMIN_PLAN', 'Administrator accounts do not use student plans');
    }
    const planRow = (await db.query('SELECT plan_id, name FROM plans WHERE name = $1', [plan])).rows[0];
    if (!planRow) throw E.notFound('Plan');

    await db.transaction(async (q) => {
      await q(
        `UPDATE subscriptions SET status = 'expired', end_date = app_today()
          WHERE user_id = $1 AND status = 'active'`,
        [id],
      );
      if (plan === 'Pro') {
        await q(
          `INSERT INTO subscriptions (user_id, plan_id, status, start_date, end_date)
           VALUES ($1, $2, 'active', app_today(), app_today() + $3::int)`,
          [id, planRow.plan_id, config.proPlanDays],
        );
      } else {
        await q(
          `INSERT INTO subscriptions (user_id, plan_id, status, start_date, end_date)
           VALUES ($1, $2, 'active', app_today(), NULL)`,
          [id, planRow.plan_id],
        );
      }
      await shared.logActivity(q, id, 'plan_upgraded', null);
    });

    return ok({ ...target, plan: planRow.name });
  });

  // GET /api/admin/activity?from=&to=  (UC-17)
  router.get('/api/admin/activity', ...guard, async (ctx) => {
    const [from, to] = dates(ctx.query);
    const [totals, studentPlans, signups, ai, aiToday, aiByFeature, aiPerDay, events, aiErrors] = await Promise.all([
      db.query(`SELECT count(*) FILTER (WHERE role = 'student') AS total_users,
                       count(*) FILTER (WHERE role = 'student' AND status = 'active') AS active_users,
                       count(*) FILTER (WHERE role = 'student' AND status = 'suspended') AS suspended_users
                  FROM users`),
      db.query(`SELECT COALESCE(p.plan_name, 'Free') AS plan_name, count(*)::int AS n
                  FROM users u
                  LEFT JOIN v_user_current_plan p ON p.user_id = u.user_id
                 WHERE u.role = 'student' AND u.status = 'active'
                 GROUP BY 1`),
      db.query(`SELECT (x.created_at AT TIME ZONE 'Asia/Dhaka')::date::text AS day, count(*)::int AS signups
                  FROM users x WHERE x.role = 'student' AND ${RANGE} GROUP BY 1 ORDER BY 1`, [from, to]),
      db.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'error')::int AS errors,
                       COALESCE(sum(tokens_used), 0)::int AS tokens, COALESCE(round(avg(latency_ms)), 0)::int AS avg_latency_ms
                  FROM ai_request_logs x WHERE ${RANGE}`, [from, to]),
      db.query(`SELECT count(*) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Dhaka')::date = app_today())::int AS requests_today,
                       count(*) FILTER (WHERE status = 'error' AND created_at >= now() - interval '24 hours')::int AS errors_24h
                  FROM ai_request_logs`),
      db.query(`SELECT feature, count(*)::int AS requests
                  FROM ai_request_logs x WHERE ${RANGE}
                 GROUP BY feature ORDER BY requests DESC`, [from, to]),
      db.query(`SELECT (x.created_at AT TIME ZONE 'Asia/Dhaka')::date::text AS day, count(*)::int AS requests
                  FROM ai_request_logs x WHERE ${RANGE}
                 GROUP BY 1 ORDER BY 1`, [from, to]),
      db.query(`SELECT a.activity_type, a.created_at, u.email FROM activity_logs a JOIN users u USING (user_id)
                 ORDER BY a.created_at DESC LIMIT 20`),
      db.query(`SELECT feature, provider, model, created_at FROM ai_request_logs
                 WHERE status = 'error' ORDER BY created_at DESC LIMIT 10`),
    ]);

    const planCounts = { free: 0, pro: 0, tester: 0 };
    for (const row of studentPlans.rows) {
      const k = String(row.plan_name || '').toLowerCase();
      if (k === 'pro') planCounts.pro = Number(row.n);
      else if (k === 'tester') planCounts.tester = Number(row.n);
      else planCounts.free += Number(row.n);
    }

    return ok({
      users: { ...totals.rows[0], ...planCounts },
      signups_per_day: signups.rows,
      ai_requests: {
        ...ai.rows[0],
        requests_today: Number(aiToday.rows[0]?.requests_today || 0),
        errors_24h: Number(aiToday.rows[0]?.errors_24h || 0),
      },
      ai_by_feature: aiByFeature.rows,
      ai_per_day: aiPerDay.rows,
      recent_events: events.rows,
      recent_ai_errors: aiErrors.rows,
    });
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
    const existing = (await db.query('SELECT plan_id, name FROM plans WHERE plan_id = $1', [id])).rows[0];
    if (!existing) throw E.notFound('Plan');
    if (existing.name === 'Tester') {
      throw E.conflict('INTERNAL_PLAN_PROTECTED', 'The internal Tester plan cannot be modified from the console');
    }
    if (fields.is_active === false && existing.name === 'Free') {
      throw E.conflict('FREE_PLAN_REQUIRED', 'The Free plan cannot be deactivated');
    }
    const set = buildSet(fields, 2);
    const { rows } = await db.query(
      `UPDATE plans SET ${set.clause} WHERE plan_id = $1
       RETURNING plan_id, name, daily_ai_limit, max_file_mb, price_bdt::float8 AS price_bdt, is_active`,
      [id, ...set.values]);
    return ok(rows[0]);
  });

  // GET /api/admin/payment-methods
  router.get('/api/admin/payment-methods', ...guard, async () => {
    const { rows } = await db.query(
      `SELECT method_key, account_number, account_type, updated_at
         FROM payment_methods
        ORDER BY CASE method_key WHEN 'bKash' THEN 1 WHEN 'Nagad' THEN 2 WHEN 'Rocket' THEN 3 ELSE 4 END`,
    );
    return ok({ data: rows });
  });

  // PUT /api/admin/payment-methods/:key
  router.put('/api/admin/payment-methods/:key', ...guard, async (ctx) => {
    const key = String(ctx.params.key || '');
    if (!['bKash', 'Nagad', 'Rocket', 'Upay'].includes(key)) {
      throw E.badRequest('INVALID_METHOD', 'Method must be bKash, Nagad, Rocket or Upay');
    }
    const input = parse(schemas.paymentMethod, ctx.body);
    const { rows } = await db.query(
      `UPDATE payment_methods
          SET account_number = $1,
              account_type = COALESCE($2, account_type),
              updated_at = now()
        WHERE method_key = $3
       RETURNING method_key, account_number, account_type, updated_at`,
      [input.account_number, input.account_type ?? null, key],
    );
    return ok(rows[0]);
  });

  // GET /api/admin/payments?from=&to=&status=
  router.get('/api/admin/payments', ...guard, async (ctx) => {
    const [from, to] = dates(ctx.query);
    const pg = parsePagination(ctx.query);
    const statusFilter = ['pending', 'success', 'failed'].includes(ctx.query.status) ? ctx.query.status : null;
    const where = `${RANGE} AND ($3::text IS NULL OR x.status = $3)`;
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT x.payment_id, x.transaction_ref, x.sender_number, u.email, u.full_name, pl.name AS plan,
                x.amount::float8 AS amount, x.currency, x.gateway, x.status, x.paid_at, x.created_at
           FROM payments x JOIN subscriptions s USING (subscription_id)
           JOIN users u ON u.user_id = s.user_id JOIN plans pl ON pl.plan_id = s.plan_id
          WHERE ${where} ORDER BY x.created_at DESC LIMIT $4 OFFSET $5`, [from, to, statusFilter, pg.limit, pg.offset]),
      db.query(`SELECT count(*) AS n FROM payments x WHERE ${where}`, [from, to, statusFilter]),
    ]);
    return ok(paged(rows.rows, total.rows[0].n, pg));
  });

  // PATCH /api/admin/payments/:id : approve or reject a manual student payment
  router.patch('/api/admin/payments/:id', ...guard, async (ctx) => {
    const id = parseId(ctx.params.id);
    const { action } = parse(schemas.paymentReview, ctx.body);
    const updated = await db.transaction(async (q) => {
      const found = (await q(
        `SELECT p.payment_id, p.status, p.transaction_ref, p.subscription_id, s.user_id, s.plan_id
           FROM payments p JOIN subscriptions s ON s.subscription_id = p.subscription_id
          WHERE p.payment_id = $1 FOR UPDATE OF p`,
        [id],
      )).rows[0];
      if (!found) throw E.notFound('Payment');
      if (found.status !== 'pending') {
        throw E.conflict('PAYMENT_ALREADY_PROCESSED', `Payment is already ${found.status}`);
      }
      if (action === 'approve') {
        await q(`UPDATE payments SET status = 'success', paid_at = now() WHERE payment_id = $1`, [found.payment_id]);
        await q(
          `UPDATE subscriptions SET status = 'expired', end_date = app_today()
            WHERE user_id = $1 AND status = 'active'`,
          [found.user_id],
        );
        await q(
          `UPDATE subscriptions SET status = 'active', start_date = app_today(),
                  end_date = app_today() + $2::int
            WHERE subscription_id = $1`,
          [found.subscription_id, config.proPlanDays],
        );
        await shared.logActivity(q, found.user_id, 'plan_upgraded', found.subscription_id);
        return { payment_id: found.payment_id, transaction_ref: found.transaction_ref, status: 'success' };
      }
      await q(`UPDATE payments SET status = 'failed' WHERE payment_id = $1`, [found.payment_id]);
      await q(`UPDATE subscriptions SET status = 'cancelled' WHERE subscription_id = $1`, [found.subscription_id]);
      return { payment_id: found.payment_id, transaction_ref: found.transaction_ref, status: 'failed' };
    });
    return ok(updated);
  });
};
