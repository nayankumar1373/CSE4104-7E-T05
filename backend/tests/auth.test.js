'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { startApp } = require('./helpers');
const jwt = require('../src/utils/jwt');

let t;
before(async () => { t = await startApp(); await t.reset(); });
after(async () => { await t.close(); });

const good = { name: 'Nayan Mayra', email: 'nayan@example.com', password: 'Passw0rd1' };

test('register: creates account, Free subscription, hashed password and a token', async () => {
  const res = await t.api('POST', '/api/auth/register', { body: good });
  assert.equal(res.status, 201);
  assert.equal(res.body.token_type, 'Bearer');
  assert.ok(res.body.token.split('.').length === 3);
  assert.equal(res.body.user.email, 'nayan@example.com');
  assert.equal(res.body.user.role, 'student');
  assert.equal(res.body.user.password_hash, undefined, 'password hash must never be returned');
  const row = (await t.db.query('SELECT password_hash FROM users WHERE email = $1', [good.email])).rows[0];
  assert.match(row.password_hash, /^scrypt\$32768\$8\$1\$/);
  assert.ok(!row.password_hash.includes(good.password));
  const sub = await t.db.query(`SELECT p.name FROM subscriptions s JOIN plans p USING (plan_id) WHERE s.user_id = $1 AND s.status = 'active'`, [res.body.user.user_id]);
  assert.equal(sub.rows[0].name, 'Free');
});

test('register: validation errors return 422 with a message for each field', async () => {
  const res = await t.api('POST', '/api/auth/register', { body: { name: 'A', email: 'not-an-email', password: 'short' } });
  assert.equal(res.status, 422);
  assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  const fields = res.body.error.details.map((d) => d.field);
  assert.ok(fields.includes('name') && fields.includes('email') && fields.includes('password'));
});

test('register: password needs a letter and a digit', async () => {
  const res = await t.api('POST', '/api/auth/register', { body: { ...good, email: 'x@example.com', password: 'onlyletters' } });
  assert.equal(res.status, 422);
  assert.match(JSON.stringify(res.body.error.details), /digit/);
});

test('register: duplicate email (any letter case) returns 409', async () => {
  const res = await t.api('POST', '/api/auth/register', { body: { ...good, email: 'NAYAN@Example.com' } });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'EMAIL_ALREADY_REGISTERED');
});

test('login: correct credentials return a token', async () => {
  const res = await t.api('POST', '/api/auth/login', { body: { email: good.email, password: good.password } });
  assert.equal(res.status, 200);
  assert.ok(res.body.token);
  const profile = await t.api('GET', '/api/profile', { token: res.body.token });
  assert.equal(profile.status, 200);
  assert.equal(profile.body.plan.name, 'Free');
});

test('login: wrong password and unknown email give the same 401 message', async () => {
  const wrong = await t.api('POST', '/api/auth/login', { body: { email: good.email, password: 'Wrong1234' } });
  const unknown = await t.api('POST', '/api/auth/login', { body: { email: 'nobody@example.com', password: 'Wrong1234' } });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.body.error.code, 'INVALID_CREDENTIALS');
  assert.equal(wrong.body.error.message, unknown.body.error.message);
});

test('login: missing fields return 422, suspended account returns 403', async () => {
  const empty = await t.api('POST', '/api/auth/login', { body: {} });
  assert.equal(empty.status, 422);
  await t.db.query(`UPDATE users SET status = 'suspended' WHERE email = $1`, [good.email]);
  const res = await t.api('POST', '/api/auth/login', { body: { email: good.email, password: good.password } });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'ACCOUNT_SUSPENDED');
  await t.db.query(`UPDATE users SET status = 'active' WHERE email = $1`, [good.email]);
});

test('protected route: no token, bad token, tampered token, expired token, alg=none', async () => {
  const none = await t.api('GET', '/api/profile');
  assert.equal(none.status, 401);
  assert.equal(none.body.error.code, 'MISSING_TOKEN');

  const bad = await t.api('GET', '/api/profile', { token: 'abc.def.ghi' });
  assert.equal(bad.status, 401);

  const u = await t.makeUser();
  const [h, p, s] = u.token.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  const forged = Buffer.from(JSON.stringify({ ...payload, role: 'admin' })).toString('base64url');
  const tampered = await t.api('GET', '/api/admin/users', { token: `${h}.${forged}.${s}` });
  assert.equal(tampered.status, 401);

  const expired = jwt.sign({ sub: u.id, role: 'student', tv: 0 }, t.config.jwtSecret, -10);
  const exp = await t.api('GET', '/api/profile', { token: expired });
  assert.equal(exp.status, 401);
  assert.equal(exp.body.error.code, 'TOKEN_EXPIRED');

  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const algNone = await t.api('GET', '/api/profile', { token: `${header}.${p}.` });
  assert.equal(algNone.status, 401);

  const wrongKey = jwt.sign({ sub: u.id, role: 'student', tv: 0 }, 'another-secret-another-secret-123456', 60);
  assert.equal((await t.api('GET', '/api/profile', { token: wrongKey })).status, 401);
});

test('logout: the old token stops working', async () => {
  const login = await t.api('POST', '/api/auth/login', { body: { email: good.email, password: good.password } });
  const token = login.body.token;
  assert.equal((await t.api('GET', '/api/profile', { token })).status, 200);
  const out = await t.api('POST', '/api/auth/logout', { token });
  assert.equal(out.status, 200);
  const after = await t.api('GET', '/api/profile', { token });
  assert.equal(after.status, 401);
  assert.equal(after.body.error.code, 'TOKEN_REVOKED');
});

test('password reset: same reply for unknown email, single-use token, old password stops working', async () => {
  const unknown = await t.api('POST', '/api/auth/forgot-password', { body: { email: 'ghost@example.com' } });
  const known = await t.api('POST', '/api/auth/forgot-password', { body: { email: good.email } });
  assert.equal(unknown.status, 200);
  assert.equal(known.status, 200);
  assert.equal(unknown.body.message, known.body.message);
  assert.equal(unknown.body.reset_token, undefined);
  const token = known.body.reset_token;
  assert.match(token, /^[a-f0-9]{64}$/);
  const stored = (await t.db.query('SELECT reset_token_hash FROM users WHERE email = $1', [good.email])).rows[0];
  assert.notEqual(stored.reset_token_hash, token, 'only a hash of the token is stored');

  const weak = await t.api('POST', '/api/auth/reset-password', { body: { token, new_password: 'short' } });
  assert.equal(weak.status, 422);
  const ok = await t.api('POST', '/api/auth/reset-password', { body: { token, new_password: 'NewPassw0rd' } });
  assert.equal(ok.status, 200);
  const reuse = await t.api('POST', '/api/auth/reset-password', { body: { token, new_password: 'Another1234' } });
  assert.equal(reuse.status, 400);
  assert.equal(reuse.body.error.code, 'INVALID_OR_EXPIRED_TOKEN');
  assert.equal((await t.api('POST', '/api/auth/login', { body: { email: good.email, password: good.password } })).status, 401);
  assert.equal((await t.api('POST', '/api/auth/login', { body: { email: good.email, password: 'NewPassw0rd' } })).status, 200);
});

test('password reset: an expired token is rejected', async () => {
  const known = await t.api('POST', '/api/auth/forgot-password', { body: { email: good.email } });
  await t.db.query(`UPDATE users SET reset_token_expires_at = now() - interval '1 minute' WHERE email = $1`, [good.email]);
  const res = await t.api('POST', '/api/auth/reset-password', { body: { token: known.body.reset_token, new_password: 'NewPassw0rd2' } });
  assert.equal(res.status, 400);
  const random = await t.api('POST', '/api/auth/reset-password', { body: { token: crypto.randomBytes(32).toString('hex'), new_password: 'NewPassw0rd2' } });
  assert.equal(random.status, 400);
});

test('change password: needs the current password and keeps this device logged in', async () => {
  const login = await t.api('POST', '/api/auth/login', { body: { email: good.email, password: 'NewPassw0rd' } });
  const wrong = await t.api('POST', '/api/auth/change-password', { token: login.body.token, body: { current_password: 'nope', new_password: 'Changed1234' } });
  assert.equal(wrong.status, 401);
  const res = await t.api('POST', '/api/auth/change-password', { token: login.body.token, body: { current_password: 'NewPassw0rd', new_password: 'Changed1234' } });
  assert.equal(res.status, 200);
  assert.equal((await t.api('GET', '/api/profile', { token: login.body.token })).status, 401);
  assert.equal((await t.api('GET', '/api/profile', { token: res.body.token })).status, 200);
});

test('google sign-in is planned and answers 501', async () => {
  const res = await t.api('GET', '/api/auth/google');
  assert.equal(res.status, 501);
  assert.equal(res.body.error.code, 'NOT_IMPLEMENTED');
});

test('error handling: bad JSON, wrong content type, unknown route, wrong method, huge body', async () => {
  const badJson = await t.api('POST', '/api/auth/login', { rawBody: '{"email": ', });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.body.error.code, 'INVALID_JSON');
  const wrongType = await t.api('POST', '/api/auth/login', { rawBody: 'email=a', contentType: 'text/plain' });
  assert.equal(wrongType.status, 400);
  assert.equal(wrongType.body.error.code, 'UNSUPPORTED_MEDIA_TYPE');
  const nope = await t.api('GET', '/api/nothing-here');
  assert.equal(nope.status, 404);
  assert.equal(nope.body.error.code, 'ROUTE_NOT_FOUND');
  const method = await t.api('DELETE', '/api/plans');
  assert.equal(method.status, 405);
  assert.match(method.headers.get('allow'), /GET/);
  const huge = await t.api('POST', '/api/auth/login', { rawBody: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(1_100_000) }) }).catch((e) => ({ status: 'closed', e }));
  assert.ok(huge.status === 413 || huge.status === 'closed');
  const alive = await t.api('GET', '/api/health');
  assert.equal(alive.status, 200, 'the server must survive all invalid requests');
  assert.ok(alive.headers.get('x-request-id'));
  assert.equal(alive.headers.get('x-content-type-options'), 'nosniff');
});

test('SQL injection text is treated as data', async () => {
  const res = await t.api('POST', '/api/auth/login', { body: { email: `x@example.com' OR '1'='1`, password: 'Passw0rd1' } });
  assert.equal(res.status, 422);
  const res2 = await t.api('POST', '/api/auth/login', { body: { email: 'x@example.com', password: `' OR '1'='1` } });
  assert.equal(res2.status, 401);
  const users = await t.db.query('SELECT count(*) AS n FROM users');
  assert.ok(users.rows[0].n >= 1);
});
