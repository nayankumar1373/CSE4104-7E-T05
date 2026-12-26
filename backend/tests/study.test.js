'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');

let t, a, b;
before(async () => { t = await startApp(); await t.reset(); a = await t.makeUser(); b = await t.makeUser(); });
after(async () => { await t.close(); });

const cards = [{ question: 'What is 1NF?', answer: 'Atomic values' }, { question: 'What is 2NF?', answer: 'No partial dependency' }];
const questions = [
  { question_text: 'Which form removes partial dependency?', options: ['1NF', '2NF', '3NF', 'BCNF'], correct_option: 1, explanation: '2NF.' },
  { question_text: 'Atomic values belong to?', options: ['1NF', '2NF', '3NF', '4NF'], correct_option: 0 },
  { question_text: 'Transitive dependency is removed by?', options: ['1NF', '2NF', '3NF', '5NF'], correct_option: 2 },
];

test('flashcards: create a set with cards in order, list and read', async () => {
  const res = await t.api('POST', '/api/flashcards/sets', { token: a.token, body: { title: 'Normalization', cards } });
  assert.equal(res.status, 201);
  assert.deepEqual(res.body.cards.map((c) => c.position), [0, 1]);
  assert.equal(res.body.cards[0].status, 'new');
  const list = await t.api('GET', '/api/flashcards/sets', { token: a.token });
  assert.equal(list.body.data[0].card_count, 2);
  const one = await t.api('GET', `/api/flashcards/sets/${res.body.set_id}`, { token: a.token });
  assert.equal(one.body.cards.length, 2);
  assert.equal(one.body.cards[0].question, 'What is 1NF?');
});

test('flashcards: validation', async () => {
  const bad = (body) => t.api('POST', '/api/flashcards/sets', { token: a.token, body });
  assert.equal((await bad({ title: '', cards })).status, 422);
  assert.equal((await bad({ title: 'T', cards: [] })).status, 422);
  assert.equal((await bad({ title: 'T', cards: [{ question: 'Q' }] })).status, 422);
  assert.equal((await bad({ title: 'T', cards: Array.from({ length: 101 }, () => cards[0]) })).status, 422);
  assert.equal((await bad({ title: 'T', cards, document_id: '00000000-0000-4000-8000-00000000dead' })).status, 404);
});

test('flashcards: add, edit, mark known, delete card; rename and delete set; isolation', async () => {
  const set = (await t.api('POST', '/api/flashcards/sets', { token: a.token, body: { title: 'S2', cards } })).body;
  const added = await t.api('POST', `/api/flashcards/sets/${set.set_id}/cards`, { token: a.token, body: { question: 'Q3', answer: 'A3' } });
  assert.equal(added.status, 201);
  assert.equal(added.body.position, 2);
  const edit = await t.api('PATCH', `/api/flashcards/cards/${added.body.card_id}`, { token: a.token, body: { status: 'known', answer: 'A3 edited' } });
  assert.equal(edit.body.status, 'known');
  assert.equal(edit.body.answer, 'A3 edited');
  assert.equal((await t.api('PATCH', `/api/flashcards/cards/${added.body.card_id}`, { token: a.token, body: { status: 'done' } })).status, 422);
  assert.equal((await t.api('PATCH', `/api/flashcards/cards/${added.body.card_id}`, { token: b.token, body: { status: 'new' } })).status, 404);
  assert.equal((await t.api('GET', `/api/flashcards/sets/${set.set_id}`, { token: b.token })).status, 404);
  assert.equal((await t.api('PATCH', `/api/flashcards/sets/${set.set_id}`, { token: a.token, body: { title: 'Renamed' } })).body.title, 'Renamed');
  assert.equal((await t.api('DELETE', `/api/flashcards/cards/${added.body.card_id}`, { token: b.token })).status, 404);
  assert.equal((await t.api('DELETE', `/api/flashcards/cards/${added.body.card_id}`, { token: a.token })).status, 204);
  assert.equal((await t.api('DELETE', `/api/flashcards/sets/${set.set_id}`, { token: b.token })).status, 404);
  assert.equal((await t.api('DELETE', `/api/flashcards/sets/${set.set_id}`, { token: a.token })).status, 204);
  assert.equal((await t.db.query('SELECT count(*) AS n FROM flashcards WHERE set_id = $1', [set.set_id])).rows[0].n, 0);
});

test('quizzes: create hides answers, attempt is scored with review', async () => {
  const q = await t.api('POST', '/api/quizzes', { token: a.token, body: { title: 'Normalization quiz', difficulty: 'easy', questions } });
  assert.equal(q.status, 201);
  assert.equal(q.body.question_count, 3);
  assert.equal(q.body.questions[0].correct_option, undefined);
  const view = await t.api('GET', `/api/quizzes/${q.body.quiz_id}`, { token: a.token });
  assert.equal(view.body.questions.length, 3);
  assert.equal(JSON.stringify(view.body).includes('correct_option'), false);
  const attempt = await t.api('POST', `/api/quizzes/${q.body.quiz_id}/attempts`, { token: a.token, body: { answers: [1, 0, 0] } });
  assert.equal(attempt.status, 200);
  assert.equal(attempt.body.score, 2);
  assert.equal(attempt.body.total, 3);
  assert.deepEqual(attempt.body.review.map((r) => r.is_correct), [true, true, false]);
  assert.equal(attempt.body.review[0].explanation, '2NF.');
  const second = await t.api('POST', `/api/quizzes/${q.body.quiz_id}/attempts`, { token: a.token, body: { answers: [1, 0, 2] } });
  assert.equal(second.body.score, 3);
  const history = await t.api('GET', `/api/quizzes/${q.body.quiz_id}/attempts`, { token: a.token });
  assert.equal(history.body.data.length, 2);
  const list = await t.api('GET', '/api/quizzes', { token: a.token });
  assert.equal(list.body.data[0].best_score, 3);
  assert.equal(list.body.data[0].attempt_count, 2);
});

test('quizzes: validation and isolation', async () => {
  const bad = (body) => t.api('POST', '/api/quizzes', { token: a.token, body });
  assert.equal((await bad({ title: 'T', questions: [{ ...questions[0], options: ['a', 'b', 'c'] }] })).status, 422);
  assert.equal((await bad({ title: 'T', questions: [{ ...questions[0], correct_option: 4 }] })).status, 422);
  assert.equal((await bad({ title: 'T', questions: [{ ...questions[0], options: ['a', 'a', 'b', 'c'] }] })).status, 422);
  assert.equal((await bad({ title: 'T', questions: [] })).status, 422);
  assert.equal((await bad({ title: 'T', difficulty: 'insane', questions })).status, 422);
  const q = (await bad({ title: 'Mine', questions })).body;
  assert.equal((await t.api('POST', `/api/quizzes/${q.quiz_id}/attempts`, { token: a.token, body: { answers: [1, 0] } })).status, 422);
  assert.equal((await t.api('POST', `/api/quizzes/${q.quiz_id}/attempts`, { token: a.token, body: { answers: [1, 0, 9] } })).status, 422);
  const skipped = await t.api('POST', `/api/quizzes/${q.quiz_id}/attempts`, { token: a.token, body: { answers: [null, null, null] } });
  assert.equal(skipped.body.score, 0);
  assert.equal((await t.api('GET', `/api/quizzes/${q.quiz_id}`, { token: b.token })).status, 404);
  assert.equal((await t.api('POST', `/api/quizzes/${q.quiz_id}/attempts`, { token: b.token, body: { answers: [1, 0, 2] } })).status, 404);
  assert.equal((await t.api('DELETE', `/api/quizzes/${q.quiz_id}`, { token: b.token })).status, 404);
  assert.equal((await t.api('DELETE', `/api/quizzes/${q.quiz_id}`, { token: a.token })).status, 204);
});

test('notes: create, list with search, update, export txt and md, delete', async () => {
  const n = await t.api('POST', '/api/notes', { token: a.token, body: { title: 'Deadlock', content: '# Deadlock\n- circular wait' } });
  assert.equal(n.status, 201);
  assert.equal((await t.api('POST', '/api/notes', { token: a.token, body: { title: '' } })).status, 422);
  assert.equal((await t.api('POST', '/api/notes', { token: a.token, body: { title: 'x', content: 'y'.repeat(100_001) } })).status, 422);
  const list = await t.api('GET', '/api/notes?q=circular', { token: a.token });
  assert.equal(list.body.data.length, 1);
  assert.equal((await t.api('GET', '/api/notes?q=zzzz', { token: a.token })).body.data.length, 0);
  const up = await t.api('PUT', `/api/notes/${n.body.note_id}`, { token: a.token, body: { content: 'updated' } });
  assert.equal(up.body.content, 'updated');
  assert.equal((await t.api('PUT', `/api/notes/${n.body.note_id}`, { token: a.token, body: {} })).status, 422);
  const md = await t.api('GET', `/api/notes/${n.body.note_id}/export?format=md`, { token: a.token });
  assert.equal(md.status, 200);
  assert.match(md.headers.get('content-disposition'), /deadlock\.md/);
  assert.match(md.text, /^# Deadlock\n\nupdated/);
  const txt = await t.api('GET', `/api/notes/${n.body.note_id}/export?format=txt`, { token: a.token });
  assert.match(txt.text, /^Deadlock\n=+\n/);
  assert.equal((await t.api('GET', `/api/notes/${n.body.note_id}/export?format=pdf`, { token: a.token })).status, 422);
  assert.equal((await t.api('GET', `/api/notes/${n.body.note_id}`, { token: b.token })).status, 404);
  assert.equal((await t.api('PUT', `/api/notes/${n.body.note_id}`, { token: b.token, body: { title: 'x' } })).status, 404);
  assert.equal((await t.api('DELETE', `/api/notes/${n.body.note_id}`, { token: a.token })).status, 204);
  assert.equal((await t.api('GET', `/api/notes/${n.body.note_id}`, { token: a.token })).status, 404);
});

test('chat sessions: multi-PDF create, rename, add message, read, list by mode, delete', async () => {
  assert.equal((await t.api('POST', '/api/chat/sessions', { token: a.token, body: { mode: 'pdf' } })).status, 422);
  assert.equal((await t.api('POST', '/api/chat/sessions', { token: a.token, body: { mode: 'tutor' } })).status, 422);

  const d1 = (await t.api('POST', '/api/documents/upload', {
    token: a.token,
    body: { title: 'OS_Lecture_05_Deadlocks.pdf', source_type: 'pdf', storage_url: 's3://os.pdf', file_size_kb: 512 },
  })).body;
  const d2 = (await t.api('POST', '/api/documents/upload', {
    token: a.token,
    body: { title: 'DBMS_Normalization.pdf', source_type: 'pdf', storage_url: 's3://dbms.pdf', file_size_kb: 320 },
  })).body;

  const s = await t.api('POST', '/api/chat/sessions', {
    token: a.token,
    body: { mode: 'pdf', document_ids: [d1.document_id, d2.document_id], title: 'Midterm Review' },
  });
  assert.equal(s.status, 201);
  assert.deepEqual(s.body.docNames, ['OS_Lecture_05_Deadlocks.pdf', 'DBMS_Normalization.pdf']);
  assert.equal(s.body.document_ids.length, 2);

  const renamed = await t.api('PATCH', `/api/chat/sessions/${s.body.session_id}`, {
    token: a.token,
    body: { title: 'OS + DBMS Prep' },
  });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.body.title, 'OS + DBMS Prep');

  const m = await t.api('POST', `/api/chat/sessions/${s.body.session_id}/messages`, { token: a.token, body: { content: 'What is a deadlock?' } });
  assert.equal(m.status, 201);
  assert.equal(m.body.sender, 'user');
  assert.equal(m.body.role, 'user');
  assert.equal((await t.api('POST', `/api/chat/sessions/${s.body.session_id}/messages`, { token: a.token, body: { content: '  ' } })).status, 422);
  assert.equal((await t.api('POST', `/api/chat/sessions/${s.body.session_id}/messages`, { token: b.token, body: { content: 'hi' } })).status, 404);

  const read = await t.api('GET', `/api/chat/sessions/${s.body.session_id}`, { token: a.token });
  assert.equal(read.body.messages.length, 1);
  assert.deepEqual(read.body.docNames, ['OS_Lecture_05_Deadlocks.pdf', 'DBMS_Normalization.pdf']);
  assert.equal((await t.api('GET', '/api/chat/sessions?mode=pdf', { token: a.token })).body.data.length, 1);
  assert.equal((await t.api('GET', '/api/chat/sessions?mode=youtube', { token: a.token })).body.data.length, 0);

  assert.equal((await t.api('DELETE', `/api/chat/sessions/${s.body.session_id}`, { token: a.token })).status, 204);
  assert.equal((await t.db.query('SELECT count(*) AS n FROM chat_messages WHERE session_id = $1', [s.body.session_id])).rows[0].n, 0);
  assert.equal((await t.db.query('SELECT count(*) AS n FROM chat_session_documents WHERE session_id = $1', [s.body.session_id])).rows[0].n, 0);
});
