'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');

let t, a, b, admin;
before(async () => {
  t = await startApp(); await t.reset();
  a = await t.makeUser({ name: 'Alice Student' });
  b = await t.makeUser({ name: 'Bob Student' });
  admin = await t.makeUser({ role: 'admin', name: 'Only Admin' });
});
after(async () => { await t.close(); });

test('profile: get own profile with plan and usage', async () => {
  const res = await t.api('GET', '/api/profile', { token: a.token });
  assert.equal(res.status, 200);
  assert.equal(res.body.full_name, 'Alice Student');
  assert.equal(res.body.plan.name, 'Free');
  assert.equal(res.body.plan.daily_ai_limit, 10);
  assert.equal(res.body.usage.remaining, 10);
  assert.equal(res.body.password_hash, undefined);
});

test('profile: update name and avatar, reject bad values', async () => {
  const ok = await t.api('PUT', '/api/profile', { token: a.token, body: { full_name: 'Alice Rahman', avatar_url: 'https://example.com/a.png' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.full_name, 'Alice Rahman');
  assert.equal((await t.api('PUT', '/api/profile', { token: a.token, body: { avatar_url: 'javascript:alert(1)' } })).status, 422);
  assert.equal((await t.api('PUT', '/api/profile', { token: a.token, body: {} })).status, 422);
  assert.equal((await t.api('PUT', '/api/profile', { token: a.token, body: { full_name: 'A' } })).status, 422);
  const clear = await t.api('PUT', '/api/profile', { token: a.token, body: { avatar_url: null } });
  assert.equal(clear.body.avatar_url, null);
});

test('profile: theme and weekly goal', async () => {
  assert.equal((await t.api('PUT', '/api/profile/theme', { token: a.token, body: { theme: 'dark' } })).body.theme, 'dark');
  assert.equal((await t.api('PUT', '/api/profile/theme', { token: a.token, body: { theme: 'blue' } })).status, 422);
  assert.equal((await t.api('PUT', '/api/profile/goal', { token: a.token, body: { weekly_goal: 25 } })).body.weekly_goal, 25);
  assert.equal((await t.api('PUT', '/api/profile/goal', { token: a.token, body: { weekly_goal: 0 } })).status, 422);
  assert.equal((await t.api('PUT', '/api/profile/goal', { token: a.token, body: { weekly_goal: '5' } })).status, 422);
  const p = await t.api('GET', '/api/profile', { token: a.token });
  assert.equal(p.body.theme_pref, 'dark');
  assert.equal(p.body.weekly_goal, 25);
});

test('documents: register upload, youtube and web sources', async () => {
  const up = await t.api('POST', '/api/documents/upload', { token: a.token, body: { title: 'OS Slides', source_type: 'pdf', storage_url: 'documents/a/os.pdf', file_size_kb: 2048 } });
  assert.equal(up.status, 201);
  assert.equal(up.body.status, 'processing');
  const yt = await t.api('POST', '/api/documents/youtube', { token: a.token, body: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
  assert.equal(yt.status, 201);
  assert.equal(yt.body.source_type, 'youtube');
  assert.match(yt.body.title, /dQw4w9WgXcQ/);
  const short = await t.api('POST', '/api/documents/youtube', { token: a.token, body: { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Short link' } });
  assert.equal(short.status, 201);
  const web = await t.api('POST', '/api/documents/web', { token: a.token, body: { url: 'https://en.wikipedia.org/wiki/Deadlock' } });
  assert.equal(web.status, 201);
  assert.equal(web.body.title, 'en.wikipedia.org');
});

test('documents: validation (file size by plan, YouTube link, URL scheme)', async () => {
  const big = await t.api('POST', '/api/documents/upload', { token: a.token, body: { title: 'Big', source_type: 'pdf', storage_url: 'x', file_size_kb: 11 * 1024 } });
  assert.equal(big.status, 413);
  assert.equal(big.body.error.code, 'FILE_TOO_LARGE');
  assert.equal((await t.api('POST', '/api/documents/upload', { token: a.token, body: { title: 'Doc', source_type: 'exe', storage_url: 'x', file_size_kb: 5 } })).status, 422);
  assert.equal((await t.api('POST', '/api/documents/upload', { token: a.token, body: { title: 'Doc', source_type: 'pdf', storage_url: 'x', file_size_kb: -5 } })).status, 422);
  assert.equal((await t.api('POST', '/api/documents/youtube', { token: a.token, body: { url: 'https://example.com/watch?v=dQw4w9WgXcQ' } })).status, 422);
  assert.equal((await t.api('POST', '/api/documents/web', { token: a.token, body: { url: 'ftp://example.com/file' } })).status, 422);
  assert.equal((await t.api('POST', '/api/documents/web', { token: a.token, body: { url: 'not a url' } })).status, 422);
  assert.equal((await t.api('POST', '/api/documents/web', { token: null, body: { url: 'https://example.com' } })).status, 401);
});

test('documents: list, filter, paginate', async () => {
  const all = await t.api('GET', '/api/documents', { token: a.token });
  assert.equal(all.body.pagination.total, 4);
  const pdfs = await t.api('GET', '/api/documents?type=pdf', { token: a.token });
  assert.equal(pdfs.body.data.length, 1);
  const page = await t.api('GET', '/api/documents?limit=2&page=2', { token: a.token });
  assert.equal(page.body.data.length, 2);
  assert.equal(page.body.pagination.pages, 2);
  assert.equal((await t.api('GET', '/api/documents?type=bogus', { token: a.token })).status, 422);
});

test('documents: users cannot see, rename or delete each other\'s documents', async () => {
  const doc = (await t.api('GET', '/api/documents?type=pdf', { token: a.token })).body.data[0];
  assert.equal((await t.api('GET', `/api/documents/${doc.document_id}`, { token: b.token })).status, 404);
  assert.equal((await t.api('PATCH', `/api/documents/${doc.document_id}`, { token: b.token, body: { title: 'Hacked' } })).status, 404);
  assert.equal((await t.api('DELETE', `/api/documents/${doc.document_id}`, { token: b.token })).status, 404);
  assert.equal((await t.api('GET', '/api/documents', { token: b.token })).body.pagination.total, 0);
  assert.equal((await t.api('GET', '/api/documents/not-a-uuid', { token: a.token })).status, 400);
  assert.equal((await t.api('GET', '/api/documents/00000000-0000-4000-8000-00000000dead', { token: a.token })).status, 404);
});

test('documents: rename and delete (related data keeps, chunks removed)', async () => {
  const doc = (await t.api('GET', '/api/documents?type=pdf', { token: a.token })).body.data[0];
  const renamed = await t.api('PATCH', `/api/documents/${doc.document_id}`, { token: a.token, body: { title: 'Operating Systems' } });
  assert.equal(renamed.body.title, 'Operating Systems');
  assert.equal((await t.api('PATCH', `/api/documents/${doc.document_id}`, { token: a.token, body: { title: '   ' } })).status, 422);
  await t.db.query('INSERT INTO document_chunks (document_id, chunk_index, content, page_number) VALUES ($1, 0, $2, 1)', [doc.document_id, 'chunk text']);
  const set = await t.api('POST', '/api/flashcards/sets', { token: a.token, body: { title: 'From doc', document_id: doc.document_id, cards: [{ question: 'Q', answer: 'A' }] } });
  assert.equal(set.status, 201);
  const detail = await t.api('GET', `/api/documents/${doc.document_id}`, { token: a.token });
  assert.equal(detail.body.chunk_count, 1);
  assert.equal((await t.api('DELETE', `/api/documents/${doc.document_id}`, { token: a.token })).status, 204);
  assert.equal((await t.db.query('SELECT count(*) AS n FROM document_chunks WHERE document_id = $1', [doc.document_id])).rows[0].n, 0);
  const kept = await t.api('GET', `/api/flashcards/sets/${set.body.set_id}`, { token: a.token });
  assert.equal(kept.status, 200);
  assert.equal(kept.body.document_id, null);
});

test('profile: delete needs confirmation, removes all own data, last admin is protected', async () => {
  assert.equal((await t.api('DELETE', '/api/profile', { token: b.token, body: {} })).status, 422);
  await t.api('POST', '/api/notes', { token: b.token, body: { title: 'Mine', content: 'x' } });
  assert.equal((await t.api('DELETE', '/api/profile', { token: b.token, body: { confirmation: 'DELETE' } })).status, 204);
  assert.equal((await t.db.query('SELECT count(*) AS n FROM notes WHERE user_id = $1', [b.id])).rows[0].n, 0);
  assert.equal((await t.api('GET', '/api/profile', { token: b.token })).status, 401);
  const last = await t.api('DELETE', '/api/profile', { token: admin.token, body: { confirmation: 'DELETE' } });
  assert.equal(last.status, 409);
  assert.equal(last.body.error.code, 'LAST_ADMIN');
});

test('dashboard, progress and search', async () => {
  await t.api('POST', '/api/notes', { token: a.token, body: { title: 'Deadlock 100% notes', content: 'circular wait' } });
  const dash = await t.api('GET', '/api/dashboard', { token: a.token });
  assert.equal(dash.status, 200);
  assert.equal(dash.body.greeting.name, 'Alice Rahman');
  assert.equal(dash.body.progress_ring.goal, 25);
  assert.ok(dash.body.progress_ring.done >= 2);
  assert.ok(dash.body.streak_days >= 1);
  assert.ok(dash.body.resources.notes >= 1);
  assert.ok(dash.body.recent_activity.length >= 1);
  const prog = await t.api('GET', '/api/progress?range=week', { token: a.token });
  assert.equal(prog.body.range, 'week');
  assert.ok(prog.body.total >= 2);
  assert.equal((await t.api('GET', '/api/progress?range=year', { token: a.token })).status, 422);
  const hit = await t.api('GET', '/api/search?q=deadlock', { token: a.token });
  assert.ok(hit.body.results.some((r) => r.type === 'note'));
  const literal = await t.api('GET', '/api/search?q=100%25', { token: a.token });
  assert.equal(literal.body.results.length, 1, '% is searched literally');
  assert.equal((await t.api('GET', '/api/search?q=a', { token: a.token })).status, 422);
});
