'use strict';
const crypto = require('node:crypto');
const { ok, created } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parsePagination, paged, z } = require('../../core/validate');

const PLAN_COLUMNS = 'plan_id, name, daily_ai_limit, max_file_mb, price_bdt::float8 AS price_bdt';

const schemas = {
  checkout: z.object({
    plan_id: z.number({ required_error: 'plan_id is required', invalid_type_error: 'plan_id must be a number' }).int().positive(),
    gateway: z.enum(['SSLCommerz', 'bKash'], { errorMap: () => ({ message: 'gateway must be SSLCommerz or bKash' }) }).default('SSLCommerz'),
  }),
  callback: z.object({
    transaction_ref: z.string({ required_error: 'transaction_ref is required' }).min(5).max(100),
    status: z.enum(['success', 'failed'], { errorMap: () => ({ message: 'status must be success or failed' }) }),
    signature: z.string({ required_error: 'signature is required' }).regex(/^[a-f0-9]{64}$/, 'signature is not valid'),
  }),
  sandboxComplete: z.object({
    transaction_ref: z.string().min(5).max(100),
    outcome: z.enum(['success', 'failed']).default('success'),
  }),
  manualPayment: z.object({
    gateway: z.enum(['bKash', 'Nagad', 'Rocket', 'Upay'], {
      errorMap: () => ({ message: 'gateway must be bKash, Nagad, Rocket or Upay' }),
    }),
    sender_number: z.string({ required_error: 'sender_number is required' })
      .trim().min(7, 'Enter a valid mobile number').max(30),
    transaction_ref: z.string({ required_error: 'transaction_ref is required' })
      .trim().min(5, 'Transaction ID must be at least 5 characters').max(100),
    plan_id: z.number().int().positive().optional(),
  }),
};

module.exports = function planRoutes(router, { db, config, shared, auth, student }) {
  const sign = (ref, status) => crypto.createHmac('sha256', config.paymentWebhookSecret).update(`${ref}|${status}`).digest('hex');

  // GET /api/plans (public)
  router.get('/api/plans', async () => {
    const { rows } = await db.query(`SELECT ${PLAN_COLUMNS} FROM plans WHERE is_active ORDER BY price_bdt, plan_id`);
    return ok({ data: rows });
  });

  // GET /api/payment-methods (public receiver numbers configured by admin)
  router.get('/api/payment-methods', async () => {
    const { rows } = await db.query(
      `SELECT method_key, account_number, account_type, updated_at
         FROM payment_methods
        ORDER BY CASE method_key WHEN 'bKash' THEN 1 WHEN 'Nagad' THEN 2 WHEN 'Rocket' THEN 3 ELSE 4 END`,
    );
    return ok({ data: rows });
  });

  // GET /api/usage  (UC-20, FR-55)
  router.get('/api/usage', auth, async (ctx) => {
    const { rows } = await db.query('SELECT app_today()::text AS today');
    return ok({ date: rows[0].today, ...(await shared.getUsage(ctx.user.id)) });
  });

  // GET /api/subscription
  router.get('/api/subscription', auth, async (ctx) => {
    const plan = await shared.getPlan(ctx.user.id);
    return ok({
      plan: { plan_id: plan.plan_id, name: plan.plan_name, daily_ai_limit: plan.daily_ai_limit, max_file_mb: plan.max_file_mb },
      status: 'active',
      start_date: plan.start_date,
      end_date: plan.end_date,
    });
  });

  // POST /api/payments/checkout  (UC-15, FR-56): creates a pending subscription and a pending payment
  router.post('/api/payments/checkout', auth, async (ctx) => {
    const input = parse(schemas.checkout, ctx.body);
    const target = (await db.query(`SELECT ${PLAN_COLUMNS} FROM plans WHERE plan_id = $1 AND is_active`, [input.plan_id])).rows[0];
    if (!target) throw E.notFound('Plan');
    if (target.price_bdt <= 0) throw E.badRequest('PLAN_IS_FREE', 'The Free plan needs no payment');
    const current = await shared.getPlan(ctx.user.id);
    if (current.plan_id === target.plan_id) throw E.conflict('ALREADY_SUBSCRIBED', `You already have the ${target.name} plan`);

    const ref = `EDU-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const payment = await db.transaction(async (q) => {
      // abandon older unfinished checkouts of this user
      await q(`UPDATE payments SET status = 'failed'
                WHERE status = 'pending' AND subscription_id IN
                  (SELECT subscription_id FROM subscriptions WHERE user_id = $1 AND status = 'pending')`, [ctx.user.id]);
      await q(`UPDATE subscriptions SET status = 'cancelled' WHERE user_id = $1 AND status = 'pending'`, [ctx.user.id]);
      const sub = (await q(
        `INSERT INTO subscriptions (user_id, plan_id, status) VALUES ($1, $2, 'pending') RETURNING subscription_id`,
        [ctx.user.id, target.plan_id])).rows[0];
      return (await q(
        `INSERT INTO payments (subscription_id, amount, gateway, transaction_ref) VALUES ($1, $2, $3, $4)
         RETURNING payment_id, transaction_ref, amount::float8 AS amount, currency, gateway, status`,
        [sub.subscription_id, target.price_bdt, input.gateway, ref])).rows[0];
    });
    return created({
      ...payment,
      plan: target.name,
      redirect_url: `${config.frontendUrl}/checkout/sandbox?ref=${encodeURIComponent(payment.transaction_ref)}`,
    });
  });

  /**
   * Applies a payment result. Used by the signed gateway callback and by the
   * sandbox simulator. Safe to call twice: a finished payment is not changed again.
   */
  async function applyPaymentResult(ref, status) {
    return db.transaction(async (q) => {
      const found = (await q(
        `SELECT p.payment_id, p.status, p.subscription_id, s.user_id, s.plan_id
           FROM payments p JOIN subscriptions s ON s.subscription_id = p.subscription_id
          WHERE p.transaction_ref = $1 FOR UPDATE OF p`, [ref])).rows[0];
      if (!found) throw E.notFound('Payment');
      if (found.status !== 'pending') return { transaction_ref: ref, status: found.status, already_processed: true };
      if (status === 'success') {
        await q(`UPDATE payments SET status = 'success', paid_at = now() WHERE payment_id = $1`, [found.payment_id]);
        await q(`UPDATE subscriptions SET status = 'expired', end_date = app_today()
                  WHERE user_id = $1 AND status = 'active'`, [found.user_id]);
        await q(`UPDATE subscriptions SET status = 'active', start_date = app_today(),
                        end_date = app_today() + $2::int WHERE subscription_id = $1`,
          [found.subscription_id, config.proPlanDays]);
        await shared.logActivity(q, found.user_id, 'plan_upgraded', found.subscription_id);
      } else {
        await q(`UPDATE payments SET status = 'failed' WHERE payment_id = $1`, [found.payment_id]);
        await q(`UPDATE subscriptions SET status = 'cancelled' WHERE subscription_id = $1`, [found.subscription_id]);
      }
      return { transaction_ref: ref, status, already_processed: false };
    });
  }

  // POST /api/payments/callback : called by the payment gateway (public, signed with HMAC-SHA256)
  router.post('/api/payments/callback', async (ctx) => {
    const input = parse(schemas.callback, ctx.body);
    const expected = Buffer.from(sign(input.transaction_ref, input.status), 'hex');
    const given = Buffer.from(input.signature, 'hex');
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
      throw E.unauthorized('INVALID_SIGNATURE', 'Payment signature is not valid');
    }
    return ok(await applyPaymentResult(input.transaction_ref, input.status));
  });

  // POST /api/payments/sandbox/complete : demo gateway. The sandbox page calls this to "pay" or "fail".
  router.post('/api/payments/sandbox/complete', auth, async (ctx) => {
    if (!config.paymentSandbox) throw E.notFound('Route');
    const input = parse(schemas.sandboxComplete, ctx.body);
    const own = await db.query(
      `SELECT 1 FROM payments p JOIN subscriptions s USING (subscription_id)
        WHERE p.transaction_ref = $1 AND s.user_id = $2`, [input.transaction_ref, ctx.user.id]);
    if (!own.rowCount) throw E.notFound('Payment');
    const result = await applyPaymentResult(input.transaction_ref, input.outcome);
    // the same signed payload a real gateway would send to /callback
    return ok({ ...result, gateway_signature: sign(input.transaction_ref, input.outcome) });
  });

  // POST /api/payments/manual : student submits mobile-banking TrxID for admin approval
  router.post('/api/payments/manual', auth, student, async (ctx) => {
    const input = parse(schemas.manualPayment, ctx.body);
    const target = input.plan_id
      ? (await db.query(`SELECT ${PLAN_COLUMNS} FROM plans WHERE plan_id = $1 AND is_active`, [input.plan_id])).rows[0]
      : (await db.query(`SELECT ${PLAN_COLUMNS} FROM plans WHERE name = 'Pro' AND is_active`)).rows[0];
    if (!target) throw E.notFound('Plan');
    if (target.price_bdt <= 0) throw E.badRequest('PLAN_IS_FREE', 'The Free plan needs no payment');

    const current = await shared.getPlan(ctx.user.id);
    if (current.plan_id === target.plan_id) {
      throw E.conflict('ALREADY_SUBSCRIBED', `You already have the ${target.name} plan`);
    }

    const trxRef = input.transaction_ref.toUpperCase();
    const dup = await db.query('SELECT 1 FROM payments WHERE upper(transaction_ref) = $1', [trxRef]);
    if (dup.rowCount) {
      throw E.conflict('DUPLICATE_TRX_ID', 'This Transaction ID has already been submitted');
    }

    const payment = await db.transaction(async (q) => {
      const sub = (await q(
        `INSERT INTO subscriptions (user_id, plan_id, status) VALUES ($1, $2, 'pending') RETURNING subscription_id`,
        [ctx.user.id, target.plan_id],
      )).rows[0];
      return (await q(
        `INSERT INTO payments (subscription_id, amount, gateway, transaction_ref, sender_number, status)
         VALUES ($1, $2, $3, $4, $5, 'pending')
         RETURNING payment_id, transaction_ref, sender_number, amount::float8 AS amount, currency, gateway, status, created_at`,
        [sub.subscription_id, target.price_bdt, input.gateway, trxRef, input.sender_number],
      )).rows[0];
    });

    return created({ ...payment, plan: target.name });
  });

  // GET /api/payments : own payment history
  router.get('/api/payments', auth, async (ctx) => {
    const pg = parsePagination(ctx.query);
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT p.payment_id, p.transaction_ref, p.sender_number, p.amount::float8 AS amount, p.currency, p.gateway, p.status,
                p.paid_at, p.created_at, pl.name AS plan,
                s.status AS subscription_status, s.start_date::text AS start_date, s.end_date::text AS end_date
           FROM payments p JOIN subscriptions s USING (subscription_id) JOIN plans pl ON pl.plan_id = s.plan_id
          WHERE s.user_id = $1 ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`, [ctx.user.id, pg.limit, pg.offset]),
      db.query(`SELECT count(*) AS n FROM payments p JOIN subscriptions s USING (subscription_id) WHERE s.user_id = $1`, [ctx.user.id]),
    ]);
    return ok(paged(rows.rows, total.rows[0].n, pg));
  });
};
