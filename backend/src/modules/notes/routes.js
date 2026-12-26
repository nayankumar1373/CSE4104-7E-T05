'use strict';
const { ok, created, noContent, text } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parseId, parsePagination, paged, buildSet, z } = require('../../core/validate');

const title = z.string({ required_error: 'Title is required' }).trim().min(1, 'Title is required').max(200, 'Title is too long');
const content = z.string().max(100_000, 'Content is too long (maximum 100,000 characters)');

const schemas = {
  create: z.object({
    title,
    content: content.default(''),
    document_id: z.string().uuid().nullable().optional(),
    source_type: z.enum(['pdf', 'web', 'image', 'youtube', 'topic', 'text', 'document']).nullable().optional(),
  }),
  update: z.object({ title: title.optional(), content: content.optional() })
    .refine((v) => Object.keys(v).length > 0, 'Send at least one field to update'),
  list: z.object({ q: z.string().trim().max(100).optional() }),
  exportQuery: z.object({ format: z.enum(['txt', 'md'], { errorMap: () => ({ message: 'format must be txt or md' }) }).default('md') }),
};

const COLUMNS = 'note_id, document_id, title, content, source_type, created_at';

module.exports = function noteRoutes(router, { db, shared, auth }) {
  const owned = async (id, userId) => {
    const { rows } = await db.query(
      `SELECT n.note_id, n.document_id, n.title, n.content, n.source_type, n.created_at,
              d.title AS document_title
         FROM notes n
         LEFT JOIN documents d ON d.document_id = n.document_id
        WHERE n.note_id = $1 AND n.user_id = $2`,
      [id, userId],
    );
    if (!rows[0]) throw E.notFound('Note');
    return rows[0];
  };

  // POST /api/notes : save a note written by the student (AI notes: POST /generate, Week 08)
  router.post('/api/notes', auth, async (ctx) => {
    const input = parse(schemas.create, ctx.body);
    if (input.document_id) {
      const doc = await db.query('SELECT 1 FROM documents WHERE document_id = $1 AND user_id = $2', [input.document_id, ctx.user.id]);
      if (!doc.rowCount) throw E.notFound('Document');
    }
    const note = await db.transaction(async (q) => {
      const row = (await q(
        `INSERT INTO notes (user_id, document_id, title, content, source_type) VALUES ($1, $2, $3, $4, $5)
         RETURNING ${COLUMNS}`,
        [ctx.user.id, input.document_id ?? null, input.title, input.content, input.source_type ?? null])).rows[0];
      await shared.logActivity(q, ctx.user.id, 'note_saved', row.note_id);
      return row;
    });
    return created(note);
  });

  // GET /api/notes?q=
  router.get('/api/notes', auth, async (ctx) => {
    const { q } = parse(schemas.list, ctx.query);
    const pg = parsePagination(ctx.query);
    const pattern = q ? `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
    const where = 'n.user_id = $1 AND ($2::text IS NULL OR n.title ILIKE $2 OR n.content ILIKE $2)';
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT n.note_id, n.document_id, n.title, left(n.content, 160) AS preview, n.source_type, n.created_at,
                d.title AS document_title
           FROM notes n
           LEFT JOIN documents d ON d.document_id = n.document_id
          WHERE ${where} ORDER BY n.created_at DESC LIMIT $3 OFFSET $4`,
        [ctx.user.id, pattern, pg.limit, pg.offset]),
      db.query(`SELECT count(*) AS n FROM notes n WHERE ${where}`, [ctx.user.id, pattern]),
    ]);
    return ok(paged(rows.rows, total.rows[0].n, pg));
  });

  // GET /api/notes/:id
  router.get('/api/notes/:id', auth, async (ctx) => ok(await owned(parseId(ctx.params.id), ctx.user.id)));

  // PUT /api/notes/:id
  router.put('/api/notes/:id', auth, async (ctx) => {
    const set = buildSet(parse(schemas.update, ctx.body), 3);
    const { rows } = await db.query(
      `UPDATE notes SET ${set.clause} WHERE note_id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
      [parseId(ctx.params.id), ctx.user.id, ...set.values]);
    if (!rows[0]) throw E.notFound('Note');
    return ok(rows[0]);
  });

  // GET /api/notes/:id/export?format=txt|md
  router.get('/api/notes/:id/export', auth, async (ctx) => {
    const { format } = parse(schemas.exportQuery, ctx.query);
    const note = await owned(parseId(ctx.params.id), ctx.user.id);
    const body = format === 'md' ? `# ${note.title}\n\n${note.content}\n` : `${note.title}\n${'='.repeat(note.title.length)}\n\n${note.content}\n`;
    const name = note.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'note';
    return text(body, {
      'Content-Type': format === 'md' ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${name}.${format}"`,
    });
  });

  // DELETE /api/notes/:id
  router.delete('/api/notes/:id', auth, async (ctx) => {
    const { rowCount } = await db.query('DELETE FROM notes WHERE note_id = $1 AND user_id = $2',
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rowCount) throw E.notFound('Note');
    return noContent();
  });
};
