'use strict';
const { ok, created, noContent } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parseId, parsePagination, paged, buildSet, z } = require('../../core/validate');

const text = (label, max = 2000) => z.string({ required_error: `${label} is required` }).trim()
  .min(1, `${label} is required`).max(max, `${label} is too long`);
const card = z.object({ question: text('Question'), answer: text('Answer') });

const schemas = {
  createSet: z.object({
    title: text('Title', 200),
    source: z.enum(['topic', 'text', 'document', 'pdf']).optional(),
    source_type: z.enum(['topic', 'text', 'document', 'pdf']).optional(),
    sourceName: z.string().trim().max(200).optional(),
    source_name: z.string().trim().max(200).optional(),
    difficulty: z.enum(['easy', 'medium', 'hard']).default('medium'),
    document_id: z.string().uuid().nullable().optional(),
    cards: z.array(card).min(1, 'Add at least one card').max(100, 'A set can have at most 100 cards'),
  }),
  renameSet: z.object({ title: text('Title', 200) }),
  editCard: z.object({
    question: text('Question').optional(),
    answer: text('Answer').optional(),
    status: z.enum(['new', 'known', 'review'], { errorMap: () => ({ message: 'status must be new, known or review' }) }).optional(),
  }).refine((v) => Object.keys(v).length > 0, 'Send at least one field to update'),
};

const SET_COLUMNS = 'set_id, document_id, title, source_type, source_name, difficulty, created_at';
const CARD_COLUMNS = 'card_id, set_id, question, answer, status, position';

const normalizeSource = (src) => (src === 'pdf' ? 'document' : src || 'text');

function formatCard(row) {
  return {
    id: row.card_id,
    card_id: row.card_id,
    set_id: row.set_id,
    question: row.question,
    answer: row.answer,
    status: row.status,
    position: row.position,
  };
}

function formatSet(row, cards) {
  const source = normalizeSource(row.source_type);
  const out = {
    id: row.set_id,
    set_id: row.set_id,
    document_id: row.document_id,
    title: row.title,
    source,
    source_type: source,
    sourceName: row.source_name || undefined,
    source_name: row.source_name ?? null,
    difficulty: row.difficulty || 'medium',
    createdAt: row.created_at,
    created_at: row.created_at,
  };
  if (row.card_count !== undefined) out.card_count = Number(row.card_count);
  if (row.known_count !== undefined) out.known_count = Number(row.known_count);
  if (cards) out.cards = cards.map(formatCard);
  return out;
}

module.exports = function flashcardRoutes(router, { db, shared, mastery, auth }) {
  const ownedSet = async (id, userId, q = db.query) => {
    const { rows } = await q(`SELECT ${SET_COLUMNS} FROM flashcard_sets WHERE set_id = $1 AND user_id = $2`, [id, userId]);
    if (!rows[0]) throw E.notFound('Flashcard set');
    return rows[0];
  };

  // POST /api/flashcards/sets : create a set manually
  router.post('/api/flashcards/sets', auth, async (ctx) => {
    const input = parse(schemas.createSet, ctx.body);
    let docTitle = null;
    if (input.document_id) {
      const doc = await db.query('SELECT title FROM documents WHERE document_id = $1 AND user_id = $2', [input.document_id, ctx.user.id]);
      if (!doc.rowCount) throw E.notFound('Document');
      docTitle = doc.rows[0].title;
    }
    const sourceType = normalizeSource(input.source ?? input.source_type ?? (input.document_id ? 'document' : 'text'));
    const sourceName = input.sourceName ?? input.source_name ?? docTitle ?? null;
    const result = await db.transaction(async (q) => {
      const set = (await q(
        `INSERT INTO flashcard_sets (user_id, document_id, title, source_type, source_name, difficulty)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${SET_COLUMNS}`,
        [ctx.user.id, input.document_id ?? null, input.title, sourceType, sourceName, input.difficulty],
      )).rows[0];
      const cards = (await q(
        `INSERT INTO flashcards (set_id, question, answer, position)
         SELECT $1::uuid, t.q, t.a, t.ord - 1
           FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS t(q, a, ord)
         RETURNING ${CARD_COLUMNS}`,
        [set.set_id, input.cards.map((c) => c.question), input.cards.map((c) => c.answer)],
      )).rows.sort((a, b) => a.position - b.position);
      await shared.logActivity(q, ctx.user.id, 'flashcard_set_created', set.set_id);
      return formatSet(set, cards);
    });
    return created(result);
  });

  // GET /api/flashcards/sets
  router.get('/api/flashcards/sets', auth, async (ctx) => {
    const pg = parsePagination(ctx.query);
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT s.set_id, s.document_id, s.title, s.source_type, s.source_name, s.difficulty, s.created_at,
                (SELECT count(*) FROM flashcards f WHERE f.set_id = s.set_id) AS card_count,
                (SELECT count(*) FROM flashcards f WHERE f.set_id = s.set_id AND f.status = 'known') AS known_count
           FROM flashcard_sets s WHERE s.user_id = $1 ORDER BY s.created_at DESC LIMIT $2 OFFSET $3`,
        [ctx.user.id, pg.limit, pg.offset]),
      db.query('SELECT count(*) AS n FROM flashcard_sets WHERE user_id = $1', [ctx.user.id]),
    ]);
    return ok(paged(rows.rows.map((r) => formatSet(r)), total.rows[0].n, pg));
  });

  // GET /api/flashcards/sets/:id
  router.get('/api/flashcards/sets/:id', auth, async (ctx) => {
    const set = await ownedSet(parseId(ctx.params.id), ctx.user.id);
    const cards = await db.query(`SELECT ${CARD_COLUMNS} FROM flashcards WHERE set_id = $1 ORDER BY position`, [set.set_id]);
    return ok(formatSet(set, cards.rows));
  });

  // PATCH /api/flashcards/sets/:id
  router.patch('/api/flashcards/sets/:id', auth, async (ctx) => {
    const { title } = parse(schemas.renameSet, ctx.body);
    const { rows } = await db.query(
      `UPDATE flashcard_sets SET title = $1 WHERE set_id = $2 AND user_id = $3 RETURNING ${SET_COLUMNS}`,
      [title, parseId(ctx.params.id), ctx.user.id]);
    if (!rows[0]) throw E.notFound('Flashcard set');
    return ok(formatSet(rows[0]));
  });

  // DELETE /api/flashcards/sets/:id
  router.delete('/api/flashcards/sets/:id', auth, async (ctx) => {
    const { rowCount } = await db.query('DELETE FROM flashcard_sets WHERE set_id = $1 AND user_id = $2',
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rowCount) throw E.notFound('Flashcard set');
    return noContent();
  });

  // POST /api/flashcards/sets/:id/cards : add one card at the end
  router.post('/api/flashcards/sets/:id/cards', auth, async (ctx) => {
    const input = parse(card, ctx.body);
    const set = await ownedSet(parseId(ctx.params.id), ctx.user.id);
    const { rows } = await db.query(
      `INSERT INTO flashcards (set_id, question, answer, position)
       VALUES ($1, $2, $3, (SELECT COALESCE(max(position) + 1, 0) FROM flashcards WHERE set_id = $1))
       RETURNING ${CARD_COLUMNS}`,
      [set.set_id, input.question, input.answer]);
    return created(formatCard(rows[0]));
  });

  // PATCH /api/flashcards/cards/:id : edit text or mark known / review
  router.patch('/api/flashcards/cards/:id', auth, async (ctx) => {
    const fields = parse(schemas.editCard, ctx.body);
    const set = buildSet(fields, 3);
    const { rows } = await db.query(
      `UPDATE flashcards f SET ${set.clause} FROM flashcard_sets s
        WHERE f.card_id = $1 AND f.set_id = s.set_id AND s.user_id = $2
        RETURNING f.card_id, f.set_id, f.question, f.answer, f.status, f.position`,
      [parseId(ctx.params.id), ctx.user.id, ...set.values]);
    if (!rows[0]) throw E.notFound('Flashcard');
    if (fields.status) {
      await shared.logActivity(db.query, ctx.user.id, 'flashcard_reviewed', rows[0].card_id);
      if (mastery) await mastery.recordFlashcardReview(ctx.user.id, rows[0].card_id, fields.status);
    }
    return ok(formatCard(rows[0]));
  });

  // DELETE /api/flashcards/cards/:id
  router.delete('/api/flashcards/cards/:id', auth, async (ctx) => {
    const { rowCount } = await db.query(
      `DELETE FROM flashcards f USING flashcard_sets s
        WHERE f.card_id = $1 AND f.set_id = s.set_id AND s.user_id = $2`,
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rowCount) throw E.notFound('Flashcard');
    return noContent();
  });
};
module.exports.formatSet = formatSet;
module.exports.formatCard = formatCard;
module.exports.SET_COLUMNS = SET_COLUMNS;
module.exports.CARD_COLUMNS = CARD_COLUMNS;
