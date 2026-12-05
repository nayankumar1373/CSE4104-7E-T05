'use strict';
const { ok, created, noContent } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parseId, parsePagination, paged, z } = require('../../core/validate');

const schemas = {
  create: z.object({
    mode: z.enum(['pdf', 'youtube', 'tutor', 'instant'], { errorMap: () => ({ message: 'mode must be pdf, youtube, tutor or instant' }) }),
    document_id: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1).max(200).optional(),
  }),
  message: z.object({ content: z.string({ required_error: 'content is required' }).trim().min(1, 'content is required').max(4000) }),
  list: z.object({ mode: z.enum(['pdf', 'youtube', 'tutor', 'instant']).optional() }),
};

const COLUMNS = 'session_id, document_id, mode, title, created_at';

module.exports = function chatRoutes(router, { db, shared, auth }) {
  const owned = async (id, userId) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM chat_sessions WHERE session_id = $1 AND user_id = $2`, [id, userId]);
    if (!rows[0]) throw E.notFound('Chat session');
    return rows[0];
  };

  // POST /api/chat/sessions : start a session (the AI answers are added in Week 08)
  router.post('/api/chat/sessions', auth, async (ctx) => {
    const input = parse(schemas.create, ctx.body);
    if ((input.mode === 'pdf' || input.mode === 'youtube') && !input.document_id) {
      throw E.validation([{ field: 'document_id', message: `document_id is required for ${input.mode} chat` }]);
    }
    if (input.document_id) {
      const doc = await db.query('SELECT 1 FROM documents WHERE document_id = $1 AND user_id = $2', [input.document_id, ctx.user.id]);
      if (!doc.rowCount) throw E.notFound('Document');
    }
    const session = await db.transaction(async (q) => {
      const row = (await q(
        `INSERT INTO chat_sessions (user_id, document_id, mode, title) VALUES ($1, $2, $3, COALESCE($4, 'New chat'))
         RETURNING ${COLUMNS}`,
        [ctx.user.id, input.document_id ?? null, input.mode, input.title ?? null])).rows[0];
      await shared.logActivity(q, ctx.user.id, 'chat_started', row.session_id);
      return row;
    });
    return created(session);
  });

  // GET /api/chat/sessions?mode=
  router.get('/api/chat/sessions', auth, async (ctx) => {
    const { mode } = parse(schemas.list, ctx.query);
    const pg = parsePagination(ctx.query);
    const where = 'user_id = $1 AND ($2::text IS NULL OR mode = $2)';
    const [rows, total] = await Promise.all([
      db.query(`SELECT ${COLUMNS} FROM chat_sessions WHERE ${where} ORDER BY created_at DESC LIMIT $3 OFFSET $4`,
        [ctx.user.id, mode ?? null, pg.limit, pg.offset]),
      db.query(`SELECT count(*) AS n FROM chat_sessions WHERE ${where}`, [ctx.user.id, mode ?? null]),
    ]);
    return ok(paged(rows.rows, total.rows[0].n, pg));
  });

  // GET /api/chat/sessions/:id : session with its messages
  router.get('/api/chat/sessions/:id', auth, async (ctx) => {
    const session = await owned(parseId(ctx.params.id), ctx.user.id);
    const messages = await db.query(
      'SELECT message_id, sender, content, source_refs, created_at FROM chat_messages WHERE session_id = $1 ORDER BY created_at, message_id',
      [session.session_id]);
    return ok({ ...session, messages: messages.rows });
  });

  // POST /api/chat/sessions/:id/messages : store the student's message
  router.post('/api/chat/sessions/:id/messages', auth, async (ctx) => {
    const { content } = parse(schemas.message, ctx.body);
    const session = await owned(parseId(ctx.params.id), ctx.user.id);
    const { rows } = await db.query(
      `INSERT INTO chat_messages (session_id, sender, content) VALUES ($1, 'user', $2)
       RETURNING message_id, sender, content, source_refs, created_at`,
      [session.session_id, content]);
    return created(rows[0]);
  });

  // DELETE /api/chat/sessions/:id
  router.delete('/api/chat/sessions/:id', auth, async (ctx) => {
    const { rowCount } = await db.query('DELETE FROM chat_sessions WHERE session_id = $1 AND user_id = $2',
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rowCount) throw E.notFound('Chat session');
    return noContent();
  });
};
