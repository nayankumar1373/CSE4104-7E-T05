'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startApp } = require('./helpers');

let t, a, admin;
before(async () => { t = await startApp(); await t.reset(); a = await t.makeUser({ name: 'Plan Tester' }); admin = await t.makeUser({ role: 'admin', name: 'Admin One' }); });
after(async () => { await t.close(); });

const sign = (ref, status) => crypto.createHmac('sha256', t.config.paymentWebhookSecret).update(`${ref}|${status}`).digest('hex');

test('plans: public list shows Free and Pro with limits and price', async () => {
  const res = await t.api('GET', '/api/plans');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data.map((p) => p.name), ['Free', 'Pro']);
  assert.equal(res.body.data[1].price_bdt, 199);
});

test('usage: shows limit and remaining; AI endpoint is blocked with 429 when the limit is reached (UC-20)', async () => {
  const u0 = await t.api('GET', '/api/usage', { token: a.token });
  assert.equal(u0.body.daily_limit, 10);
  assert.equal(u0.body.remaining, 10);
  const underLimit = await t.api('POST', '/api/notes/generate', { token: a.token, body: {} });
  assert.equal(underLimit.status, 422, 'under the limit AI endpoint reaches validation instead of 429');
  for (let i = 0; i < 10; i += 1) await t.shared.recordUsage(a.id, i % 2 ? 'quiz' : 'flashcard');
  const u1 = await t.api('GET', '/api/usage', { token: a.token });
  assert.equal(u1.body.used, 10);
  assert.equal(u1.body.remaining, 0);
  assert.equal(u1.body.by_feature.length, 2);
  const blocked = await t.api('POST', '/api/quizzes/generate', { token: a.token, body: {} });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'DAILY_LIMIT_REACHED');
  assert.equal(blocked.body.error.message, 'Daily limit reached. Upgrade to Pro.');
  assert.equal((await t.api('POST', '/api/chat/pdf', { token: a.token, body: {} })).status, 429);
  assert.equal((await t.api('POST', '/api/notes/generate', { token: a.token, body: {} })).status, 429);
  assert.equal((await t.api('POST', '/api/chat/youtube', { token: a.token, body: {} })).status, 429);
  assert.equal((await t.api('POST', '/api/flashcards/generate', { body: {} })).status, 401);
  await t.db.query('DELETE FROM usage_counters WHERE user_id = $1', [a.id]);
});

test('payments: checkout -> signed callback activates Pro (FR-56, FR-57)', async () => {
  assert.equal((await t.api('POST', '/api/payments/checkout', { token: a.token, body: { plan_id: 999 } })).status, 404);
  assert.equal((await t.api('POST', '/api/payments/checkout', { token: a.token, body: { plan_id: 1 } })).status, 400, 'Free plan needs no payment');
  assert.equal((await t.api('POST', '/api/payments/checkout', { token: a.token, body: { plan_id: 2, gateway: 'PayPal' } })).status, 422);
  const co = await t.api('POST', '/api/payments/checkout', { token: a.token, body: { plan_id: 2, gateway: 'bKash' } });
  assert.equal(co.status, 201);
  assert.equal(co.body.status, 'pending');
  assert.equal(co.body.amount, 199);
  assert.match(co.body.redirect_url, /ref=EDU-/);
  const ref = co.body.transaction_ref;

  const noSig = await t.api('POST', '/api/payments/callback', { body: { transaction_ref: ref, status: 'success', signature: 'a'.repeat(64) } });
  assert.equal(noSig.status, 401);
  assert.equal(noSig.body.error.code, 'INVALID_SIGNATURE');
  assert.equal((await t.api('POST', '/api/payments/callback', { body: { transaction_ref: ref, status: 'success' } })).status, 422);
  const stillFree = await t.api('GET', '/api/subscription', { token: a.token });
  assert.equal(stillFree.body.plan.name, 'Free');

  const done = await t.api('POST', '/api/payments/callback', { body: { transaction_ref: ref, status: 'success', signature: sign(ref, 'success') } });
  assert.equal(done.status, 200);
  assert.equal(done.body.already_processed, false);
  const again = await t.api('POST', '/api/payments/callback', { body: { transaction_ref: ref, status: 'success', signature: sign(ref, 'success') } });
  assert.equal(again.body.already_processed, true);

  const sub = await t.api('GET', '/api/subscription', { token: a.token });
  assert.equal(sub.body.plan.name, 'Pro');
  assert.ok(sub.body.end_date);
  const usage = await t.api('GET', '/api/usage', { token: a.token });
  assert.equal(usage.body.daily_limit, 100);
  const big = await t.api('POST', '/api/documents/upload', { token: a.token, body: { title: 'Large', source_type: 'pdf', storage_url: 'x', file_size_kb: 20 * 1024 } });
  assert.equal(big.status, 201, 'Pro allows 25 MB');
  const row = (await t.db.query(`SELECT status, paid_at FROM payments WHERE transaction_ref = $1`, [ref])).rows[0];
  assert.equal(row.status, 'success');
  assert.ok(row.paid_at);
  assert.equal((await t.db.query(`SELECT count(*) AS n FROM subscriptions WHERE user_id = $1 AND status = 'active'`, [a.id])).rows[0].n, 1);
  assert.equal((await t.api('POST', '/api/payments/checkout', { token: a.token, body: { plan_id: 2 } })).status, 409);
  const history = await t.api('GET', '/api/payments', { token: a.token });
  assert.equal(history.body.data[0].plan, 'Pro');
});

test('subscription: when Pro ends the user returns to Free automatically (FR-58)', async () => {
  await t.db.query(`UPDATE subscriptions SET start_date = app_today() - 31, end_date = app_today() - 1 WHERE user_id = $1 AND status = 'active'`, [a.id]);
  const sub = await t.api('GET', '/api/subscription', { token: a.token });
  assert.equal(sub.body.plan.name, 'Free');
  const states = (await t.db.query(`SELECT status FROM subscriptions WHERE user_id = $1 ORDER BY status`, [a.id])).rows.map((r) => r.status);
  assert.ok(states.includes('expired'));
  assert.equal(states.filter((s) => s === 'active').length, 1);
});

test('payments: failed payment keeps the Free plan; sandbox simulator works for the owner only', async () => {
  const b = await t.makeUser();
  const co = await t.api('POST', '/api/payments/checkout', { token: b.token, body: { plan_id: 2 } });
  const ref = co.body.transaction_ref;
  assert.equal((await t.api('POST', '/api/payments/sandbox/complete', { token: a.token, body: { transaction_ref: ref } })).status, 404, 'other users cannot complete it');
  const failed = await t.api('POST', '/api/payments/sandbox/complete', { token: b.token, body: { transaction_ref: ref, outcome: 'failed' } });
  assert.equal(failed.body.status, 'failed');
  assert.equal((await t.api('GET', '/api/subscription', { token: b.token })).body.plan.name, 'Free');
  const second = await t.api('POST', '/api/payments/checkout', { token: b.token, body: { plan_id: 2 } });
  const paid = await t.api('POST', '/api/payments/sandbox/complete', { token: b.token, body: { transaction_ref: second.body.transaction_ref } });
  assert.equal(paid.body.status, 'success');
  assert.equal((await t.api('GET', '/api/subscription', { token: b.token })).body.plan.name, 'Pro');
});

test('admin: students get 403, anonymous gets 401, admin gets data (RBAC)', async () => {
  for (const path of ['/api/admin/users', '/api/admin/activity', '/api/admin/plans', '/api/admin/payments', '/api/admin/reports?type=usage']) {
    assert.equal((await t.api('GET', path, { token: a.token })).status, 403, path);
    assert.equal((await t.api('GET', path)).status, 401, path);
    assert.equal((await t.api('GET', path, { token: admin.token })).status, 200, path);
  }
  const denied = await t.api('GET', '/api/admin/users', { token: a.token });
  assert.equal(denied.body.error.code, 'FORBIDDEN');
});

test('admin: search users, filter, suspend and re-activate', async () => {
  const list = await t.api('GET', '/api/admin/users?q=plan%20tester', { token: admin.token });
  assert.equal(list.body.data.length, 1);
  assert.equal(list.body.data[0].plan, 'Free');
  assert.equal((await t.api('GET', '/api/admin/users?role=admin', { token: admin.token })).body.data.length, 1);
  assert.equal((await t.api('GET', '/api/admin/users?status=weird', { token: admin.token })).status, 422);

  assert.equal((await t.api('PATCH', `/api/admin/users/${a.id}/status`, { token: admin.token, body: { status: 'banned' } })).status, 422);
  assert.equal((await t.api('PATCH', `/api/admin/users/${admin.id}/status`, { token: admin.token, body: { status: 'suspended' } })).status, 409);
  assert.equal((await t.api('PATCH', '/api/admin/users/00000000-0000-4000-8000-00000000dead/status', { token: admin.token, body: { status: 'suspended' } })).status, 404);
  const sus = await t.api('PATCH', `/api/admin/users/${a.id}/status`, { token: admin.token, body: { status: 'suspended' } });
  assert.equal(sus.body.status, 'suspended');
  assert.equal((await t.api('GET', '/api/profile', { token: a.token })).status, 401, 'old token is revoked');
  const login = await t.api('POST', '/api/auth/login', { body: { email: a.email, password: a.password } });
  assert.equal(login.status, 403);
  await t.api('PATCH', `/api/admin/users/${a.id}/status`, { token: admin.token, body: { status: 'active' } });
  assert.equal((await t.api('POST', '/api/auth/login', { body: { email: a.email, password: a.password } })).status, 200);
});

test('admin: activity statistics and reports (json, csv, validation)', async () => {
  const act = await t.api('GET', '/api/admin/activity', { token: admin.token });
  assert.ok(act.body.users.total_users >= 3);
  assert.ok(act.body.signups_per_day.length >= 1);
  assert.equal(act.body.ai_requests.total, 0);
  assert.equal((await t.api('GET', '/api/admin/activity?from=2026-12-31&to=2026-01-01', { token: admin.token })).status, 422);
  assert.equal((await t.api('GET', '/api/admin/activity?from=yesterday', { token: admin.token })).status, 422);

  const growth = await t.api('GET', '/api/admin/reports?type=user-growth', { token: admin.token });
  assert.equal(growth.body.type, 'user-growth');
  assert.ok(growth.body.rows[0].new_users >= 1);
  const pay = await t.api('GET', '/api/admin/reports?type=payments&format=csv', { token: admin.token });
  assert.match(pay.headers.get('content-type'), /text\/csv/);
  assert.match(pay.text, /^day,transaction_ref,email,gateway,amount,currency,status\n/);
  assert.match(pay.text, /EDU-/);
  const usage = await t.api('GET', '/api/admin/reports?type=usage', { token: admin.token });
  assert.equal(usage.status, 200);
  assert.equal((await t.api('GET', '/api/admin/reports?type=secret', { token: admin.token })).status, 422);
  assert.equal((await t.api('GET', '/api/admin/reports?type=usage&format=pdf', { token: admin.token })).status, 501);
});

test('admin: CSV cells that look like formulas are neutralised', async () => {
  const evil = await t.makeUser({ name: '=HYPERLINK("http://evil.example","click")', email: 'evil@example.com' });
  const co = await t.api('POST', '/api/payments/checkout', { token: evil.token, body: { plan_id: 2 } });
  assert.equal(co.status, 201);
  await t.db.query(`UPDATE users SET email = '+cmd@example.com' WHERE user_id = $1`, [evil.id]).catch(() => {});
  const csv = await t.api('GET', '/api/admin/reports?type=payments&format=csv', { token: admin.token });
  assert.equal(csv.text.split('\n').some((l) => /,[=+@-]/.test(l)), false);
});

test('admin: change plan limits with validation; Free plan cannot be deactivated', async () => {
  const plans = await t.api('GET', '/api/admin/plans', { token: admin.token });
  const free = plans.body.data.find((p) => p.name === 'Free');
  const up = await t.api('PUT', `/api/admin/plans/${free.plan_id}`, { token: admin.token, body: { daily_ai_limit: 15, max_file_mb: 12 } });
  assert.equal(up.body.daily_ai_limit, 15);
  assert.equal((await t.api('GET', '/api/usage', { token: admin.token })).body.daily_limit, 15, 'new limit applies at once');
  assert.equal((await t.api('PUT', `/api/admin/plans/${free.plan_id}`, { token: admin.token, body: { daily_ai_limit: -1 } })).status, 422);
  assert.equal((await t.api('PUT', `/api/admin/plans/${free.plan_id}`, { token: admin.token, body: {} })).status, 422);
  assert.equal((await t.api('PUT', `/api/admin/plans/${free.plan_id}`, { token: admin.token, body: { is_active: false } })).status, 409);
  assert.equal((await t.api('PUT', '/api/admin/plans/999', { token: admin.token, body: { daily_ai_limit: 5 } })).status, 404);
  assert.equal((await t.api('PUT', '/api/admin/plans/abc', { token: admin.token, body: { daily_ai_limit: 5 } })).status, 400);
  const student = await t.makeUser();
  assert.equal((await t.api('PUT', `/api/admin/plans/${free.plan_id}`, { token: student.token, body: { daily_ai_limit: 999 } })).status, 403);
});

test('admin: payment records can be filtered by date', async () => {
  const all = await t.api('GET', '/api/admin/payments', { token: admin.token });
  assert.ok(all.body.pagination.total >= 3);
  const none = await t.api('GET', '/api/admin/payments?from=2020-01-01&to=2020-01-02', { token: admin.token });
  assert.equal(none.body.data.length, 0);
});
