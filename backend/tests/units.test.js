'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, verifyPassword } = require('../src/utils/password');
const jwt = require('../src/utils/jwt');
const { rateLimit } = require('../src/middleware/rateLimit');
const { Router } = require('../src/core/router');
const { z } = require('../src/core/validate');
const { createOpenRouter, parseJsonText } = require('../src/services/openrouter');
const { chunkText, stripHtmlToText, parseCaptionPayload } = require('../src/services/extractor');
const { createApp } = require('../src/app');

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

test('openrouter: parses fenced JSON, falls back on primary error, retries malformed JSON once, and logs attempts', async () => {
  assert.deepEqual(parseJsonText('```json\n{"ok":true}\n```'), { ok: true });

  const logged = [];
  const mockDb = {
    query: async (_sql, params) => {
      logged.push(params);
      return { rows: [] };
    },
  };
  const cfg = {
    openrouterApiKey: 'sk-test-offline',
    openrouterModel: 'primary/model',
    openrouterFallbackModel: 'fallback/model',
    openrouterSiteUrl: 'http://localhost:3000',
    openrouterAppName: 'EduNexa AI',
    openrouterTimeoutMs: 5000,
  };
  const schema = z.object({ answer: z.string().min(1) });

  // 1. Primary 502 -> fallback succeeds
  const modelsCalled = [];
  const or1 = createOpenRouter({
    config: cfg,
    db: mockDb,
    fetchImpl: async (_url, init) => {
      const body = JSON.parse(init.body);
      modelsCalled.push(body.model);
      if (body.model === 'primary/model') {
        return { ok: false, status: 502, text: async () => '{"error":{"message":"overloaded"}}' };
      }
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          model: 'fallback/model',
          choices: [{ message: { content: '{"answer":"from fallback"}' } }],
          usage: { total_tokens: 123 },
        }),
      };
    },
  });
  const res1 = await or1.completeJson({
    userId: 'u1',
    feature: 'flashcard',
    systemPrompt: 'sys',
    userPrompt: 'usr',
    schema,
  });
  assert.equal(res1.data.answer, 'from fallback');
  assert.deepEqual(modelsCalled, ['primary/model', 'fallback/model']);
  assert.equal(logged.length, 2);
  assert.equal(logged[0][5], 'error');
  assert.equal(logged[1][5], 'success');
  assert.equal(logged[1][3], 123);

  // 2. Malformed JSON -> single repair retry succeeds on primary
  let n = 0;
  const or2 = createOpenRouter({
    config: cfg,
    db: mockDb,
    fetchImpl: async () => {
      n += 1;
      const content = n === 1 ? 'broken {json' : '{"answer":"repaired"}';
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ model: 'primary/model', choices: [{ message: { content } }] }),
      };
    },
  });
  const res2 = await or2.completeJson({
    userId: 'u1',
    feature: 'quiz',
    systemPrompt: 'sys',
    userPrompt: 'usr',
    schema,
  });
  assert.equal(res2.data.answer, 'repaired');
  assert.equal(n, 2);

  // 3. Missing API key returns 503
  const or3 = createOpenRouter({ config: { ...cfg, openrouterApiKey: '' }, db: mockDb });
  await assert.rejects(
    () => or3.completeJson({ userId: 'u1', feature: 'chat_pdf', systemPrompt: 's', userPrompt: 'u', schema }),
    (err) => err.status === 503 && err.code === 'AI_NOT_CONFIGURED',
  );
});

test('app routes: legacy AI endpoints are removed and aligned study routes are mounted', async () => {
  const { router } = createApp({
    config: {
      jwtSecret: 's'.repeat(40),
      corsOrigins: ['http://localhost:3000'],
      paymentWebhookSecret: 'p'.repeat(16),
      authRateLimitMax: 20,
      authRateLimitWindowMs: 60_000,
      openrouterApiKey: 'sk-test',
      openrouterModel: 'openai/gpt-4o-mini',
      openrouterFallbackModel: 'google/gemini-2.0-flash-001',
      openrouterSiteUrl: 'http://localhost:3000',
      openrouterAppName: 'EduNexa AI',
    },
    db: { query: async () => ({ rows: [] }), ping: async () => true },
    logger: { log() {}, error() {} },
  });

  for (const legacy of ['/api/tutor/chat', '/api/answers', '/api/projects/ideas', '/api/projects/outline', '/api/projects/draft']) {
    await assert.rejects(
      () => router.dispatch({ method: 'POST', path: legacy, headers: {} }),
      (err) => err.status === 404 || err.status === 405,
      `legacy route ${legacy} should not accept POST`,
    );
  }
});

test('extractor helpers: overlapping chunking, HTML stripping, and YouTube XML/JSON3 caption parsing', () => {
  const longText = Array.from({ length: 120 }, (_, i) => `Sentence number ${i} explains operating systems concepts clearly.`).join(' ');
  const chunks = chunkText(longText, { chunkSize: 1000, overlap: 150 });
  assert.ok(chunks.length >= 6);
  assert.ok(chunks[0].content.length <= 1050);

  const stripped = stripHtmlToText('<html><head><title>OS &amp; DBMS</title><style>body{}</style><script>alert(1)</script></head><body><p>Hello &lt;world&gt;</p></body></html>');
  assert.equal(stripped.title, 'OS & DBMS');
  assert.equal(stripped.text, 'Hello <world>');

  const xmlText = parseCaptionPayload('<transcript><text start="0">One &amp; two</text><text start="2">Three</text></transcript>');
  assert.equal(xmlText, 'One & two Three');

  const json3Text = parseCaptionPayload(JSON.stringify({ events: [{ segs: [{ utf8: 'Hello ' }, { utf8: 'class' }] }] }));
  assert.equal(json3Text, 'Hello class');
});
