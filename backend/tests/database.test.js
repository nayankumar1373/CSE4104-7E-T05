'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startApp } = require('./helpers');

let t, u;
before(async () => { t = await startApp(); await t.reset(); u = await t.makeUser(); });
after(async () => { await t.close(); });

const fails = async (sql, params, code) => {
  await assert.rejects(() => t.db.query(sql, params), (err) => { assert.equal(err.code, code, `${sql} -> ${err.code} ${err.message}`); return true; });
};

test('schema has all 22 tables (including shared knowledge & mastery tables), each with a primary key', async () => {
  const tables = (await t.db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`)).rows.map((r) => r.table_name);
  assert.equal(tables.length, 22);
  for (const required of ['chat_session_documents', 'document_knowledge', 'knowledge_concepts', 'user_concept_mastery']) {
    assert.ok(tables.includes(required), `missing table ${required}`);
  }
  const pk = (await t.db.query(`SELECT count(DISTINCT table_name) AS n FROM information_schema.table_constraints WHERE table_schema = 'public' AND constraint_type = 'PRIMARY KEY'`)).rows[0].n;
  assert.equal(pk, 22);
  const fk = (await t.db.query(`SELECT count(*) AS n FROM information_schema.table_constraints WHERE table_schema = 'public' AND constraint_type = 'FOREIGN KEY'`)).rows[0].n;
  assert.ok(fk >= 28, `foreign keys: ${fk}`);
});

test('CHECK / UNIQUE constraints reject bad data (23514, 23505, 23502)', async () => {
  await fails(`INSERT INTO users (email, full_name, password_hash) VALUES ('bad-email', 'Name', 'x')`, [], '23514');
  await fails(`INSERT INTO users (email, full_name, password_hash, role) VALUES ('r@example.com', 'Name', 'x', 'root')`, [], '23514');
  await fails(`INSERT INTO users (email, full_name) VALUES ('nopass@example.com', 'Name')`, [], '23514');
  await fails(`INSERT INTO users (email, full_name, password_hash) VALUES ($1, 'Dup', 'x')`, [u.email.toUpperCase()], '23505');
  await fails(`INSERT INTO users (full_name, password_hash) VALUES ('No email', 'x')`, [], '23502');
  await fails(`INSERT INTO documents (user_id, title, source_type) VALUES ($1, 'No source', 'pdf')`, [u.id], '23514');
  await fails(`INSERT INTO documents (user_id, title, source_type, source_url, status) VALUES ($1, 'T', 'web', 'https://x.co', 'done')`, [u.id], '23514');
  await fails(`INSERT INTO plans (name, daily_ai_limit, max_file_mb) VALUES ('Free', 1, 1)`, [], '23505');
  await fails(`INSERT INTO plans (name, daily_ai_limit, max_file_mb) VALUES ('Neg', -1, 1)`, [], '23514');
});

test('quiz rules: exactly 4 options, answer 0-3, score cannot exceed total', async () => {
  const quiz = (await t.db.query(`INSERT INTO quizzes (user_id, title) VALUES ($1, 'Q') RETURNING quiz_id`, [u.id])).rows[0].quiz_id;
  await fails(`INSERT INTO quiz_questions (quiz_id, question_text, options, correct_option) VALUES ($1, 'q', '["a","b","c"]', 0)`, [quiz], '23514');
  await fails(`INSERT INTO quiz_questions (quiz_id, question_text, options, correct_option) VALUES ($1, 'q', '{"a":1}', 0)`, [quiz], '23514');
  await fails(`INSERT INTO quiz_questions (quiz_id, question_text, options, correct_option) VALUES ($1, 'q', '["a","b","c","d"]', 4)`, [quiz], '23514');
  await fails(`INSERT INTO quiz_attempts (quiz_id, user_id, score, total_questions) VALUES ($1, $2, 5, 3)`, [quiz, u.id], '23514');
  await t.db.query(`INSERT INTO quiz_questions (quiz_id, question_text, options, correct_option) VALUES ($1, 'ok', '["a","b","c","d"]', 3)`, [quiz]);
});

test('foreign keys reject orphan rows (23503) and usage counter is unique per user, feature and day', async () => {
  await fails(`INSERT INTO flashcard_sets (user_id, title) VALUES ('00000000-0000-4000-8000-00000000dead', 'Orphan')`, [], '23503');
  await fails(`INSERT INTO flashcards (set_id, question, answer) VALUES ('00000000-0000-4000-8000-00000000dead', 'q', 'a')`, [], '23503');
  await fails(`INSERT INTO subscriptions (user_id, plan_id, status) VALUES ($1, 999, 'pending')`, [u.id], '23503');
  await t.db.query(`INSERT INTO usage_counters (user_id, feature, request_count) VALUES ($1, 'quiz', 1)`, [u.id]);
  await fails(`INSERT INTO usage_counters (user_id, feature, request_count) VALUES ($1, 'quiz', 1)`, [u.id], '23505');
  await fails(`INSERT INTO usage_counters (user_id, feature, request_count) VALUES ($1, 'magic', 1)`, [u.id], '23514');
  await fails(`INSERT INTO subscriptions (user_id, plan_id) SELECT $1::uuid, plan_id FROM plans WHERE name = 'Free'`, [u.id], '23505');
});

test('cascade rules: deleting a user removes everything, deleting a document keeps study data', async () => {
  const v = await t.makeUser();
  const doc = (await t.db.query(`INSERT INTO documents (user_id, title, source_type, source_url) VALUES ($1, 'D', 'web', 'https://x.co') RETURNING document_id`, [v.id])).rows[0].document_id;
  await t.db.query(`INSERT INTO document_chunks (document_id, chunk_index, content) VALUES ($1, 0, 'c')`, [doc]);
  const set = (await t.db.query(`INSERT INTO flashcard_sets (user_id, document_id, title) VALUES ($1, $2, 'S') RETURNING set_id`, [v.id, doc])).rows[0].set_id;
  await t.db.query(`INSERT INTO flashcards (set_id, question, answer) VALUES ($1, 'q', 'a')`, [set]);
  const note = (await t.db.query(`INSERT INTO notes (user_id, document_id, title) VALUES ($1, $2, 'N') RETURNING note_id`, [v.id, doc])).rows[0].note_id;
  await t.db.query('DELETE FROM documents WHERE document_id = $1', [doc]);
  assert.equal((await t.db.query('SELECT document_id FROM notes WHERE note_id = $1', [note])).rows[0].document_id, null);
  assert.equal((await t.db.query('SELECT document_id FROM flashcard_sets WHERE set_id = $1', [set])).rows[0].document_id, null);
  assert.equal((await t.db.query('SELECT count(*) AS n FROM document_chunks WHERE document_id = $1', [doc])).rows[0].n, 0);
  await t.db.query(`INSERT INTO activity_logs (user_id, activity_type) VALUES ($1, 'login')`, [v.id]);
  await t.db.query('DELETE FROM users WHERE user_id = $1', [v.id]);
  for (const table of ['subscriptions', 'flashcard_sets', 'notes', 'activity_logs']) {
    assert.equal((await t.db.query(`SELECT count(*) AS n FROM ${table} WHERE user_id = $1`, [v.id])).rows[0].n, 0, table);
  }
  assert.equal((await t.db.query('SELECT count(*) AS n FROM flashcards WHERE set_id = $1', [set])).rows[0].n, 0);
});

test('a plan in use cannot be deleted; view returns the valid plan', async () => {
  await assert.rejects(
    () => t.db.query(`DELETE FROM plans WHERE name = 'Free'`),
    (err) => err.code === '23503' || err.code === '23001',
  );
  const row = (await t.db.query(`SELECT plan_name, daily_ai_limit FROM v_user_current_plan WHERE user_id = $1`, [u.id])).rows[0];
  assert.equal(row.plan_name, 'Free');
});

test('updated_at trigger changes on update', async () => {
  const before = (await t.db.query('SELECT updated_at FROM users WHERE user_id = $1', [u.id])).rows[0].updated_at;
  await new Promise((r) => setTimeout(r, 20));
  await t.db.query(`UPDATE users SET weekly_goal = 7 WHERE user_id = $1`, [u.id]);
  const after = (await t.db.query('SELECT updated_at FROM users WHERE user_id = $1', [u.id])).rows[0].updated_at;
  assert.ok(new Date(after) > new Date(before));
});
