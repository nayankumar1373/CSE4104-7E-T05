'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, verifyPassword } = require('../src/utils/password');
const jwt = require('../src/utils/jwt');
const { rateLimit } = require('../src/middleware/rateLimit');
const { Router } = require('../src/core/router');

test('password: hashes are salted, verify works, wrong password fails, junk hash fails', async () => {
  const h1 = await hashPassword('Secret123');
  const h2 = await hashPassword('Secret123');
  assert.notEqual(h1, h2, 'a new salt is used each time');
  assert.ok(await verifyPassword('Secret123', h1));
  assert.ok(!(await verifyPassword('secret123', h1)));
  assert.ok(!(await verifyPassword('Secret123', 'plain-text')));
  assert.ok(!(await verifyPassword('Secret123', null)));
});

test('jwt: sign and verify, tamper, wrong secret, expiry', () => {
  const secret = 's'.repeat(40);
  const token = jwt.sign({ sub: 'u1', role: 'student', tv: 3 }, secret, 60);
  const payload = jwt.verify(token, secret);
  assert.equal(payload.sub, 'u1');
  assert.equal(payload.tv, 3);
  assert.ok(payload.jti && payload.exp > payload.iat);
  assert.throws(() => jwt.verify(token, 'x'.repeat(40)), { code: 'INVALID_TOKEN' });
  assert.throws(() => jwt.verify(token.slice(0, -2) + 'AA', secret), { code: 'INVALID_TOKEN' });
  assert.throws(() => jwt.verify('a.b', secret), { code: 'INVALID_TOKEN' });
  assert.throws(() => jwt.verify(undefined, secret), { code: 'INVALID_TOKEN' });
  assert.throws(() => jwt.verify(jwt.sign({ sub: 'u1' }, secret, -1), secret), { code: 'TOKEN_EXPIRED' });
});

test('rate limiter: blocks after the limit and sends Retry-After', () => {
  const limiter = rateLimit({ windowMs: 60_000, max: 3, name: 'unit' });
  const ctx = { ip: '1.2.3.4' };
  limiter(ctx); limiter(ctx); limiter(ctx);
  assert.throws(() => limiter(ctx), (err) => err.status === 429 && err.code === 'RATE_LIMITED' && Number(err.headers['Retry-After']) > 0);
  limiter({ ip: '9.9.9.9' }); // another client is not affected
  limiter.reset();
  limiter(ctx);
});

test('router: path parameters, 404 and 405', async () => {
  const r = new Router();
  r.get('/api/items/:id', (ctx) => ({ status: 200, body: { id: ctx.params.id } }));
  const run = (method, path) => r.dispatch({ method, path });
  assert.deepEqual((await run('GET', '/api/items/42')).body, { id: '42' });
  await assert.rejects(run('GET', '/api/other'), { status: 404 });
  await assert.rejects(run('POST', '/api/items/42'), { status: 405 });
  await assert.rejects(run('GET', '/api/items/%E0%A4%A'), { status: 400 });
});
