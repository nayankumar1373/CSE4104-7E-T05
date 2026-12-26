'use strict';
const { ok, created, noContent } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parseId, parsePagination, paged, z } = require('../../core/validate');

const schemas = {
  create: z.object({
    mode: z.enum(['pdf', 'youtube'], { errorMap: () => ({ message: 'mode must be pdf or youtube' }) }),
    document_id: z.string().uuid().nullable().optional(),
    document_ids: z.array(z.string().uuid()).max(20, 'Attach at most 20 documents').optional(),
    title: z.string().trim().min(1).max(200).optional(),
  }),
  rename: z.object({
    title: z.string().trim().min(1, 'Title is required').max(200).optional(),
    metadata: z.record(z.unknown()).optional(),
  }).refine((v) => v.title !== undefined || v.metadata !== undefined, {
    message: 'Send title or metadata to update',
  }),
  message: z.object({
    content: z.string({ required_error: 'content is required' }).trim().min(1, 'content is required').max(4000),
  }),
  list: z.object({ mode: z.enum(['pdf', 'youtube']).optional() }),
};

const COLUMNS = 'session_id, document_id, mode, title, metadata, created_at, updated_at';

function formatMessage(row) {
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  const citations = Array.isArray(meta.citations)
    ? meta.citations
    : Array.isArray(row.source_refs)
      ? row.source_refs
      : [];
  const out = {
    id: row.message_id,
    message_id: row.message_id,
    role: row.sender,
    sender: row.sender,
    content: row.content,
    source_refs: citations,
    createdAt: row.created_at,
    created_at: row.created_at,
  };
  if (Array.isArray(meta.bullets) && meta.bullets.length > 0) out.bullets = meta.bullets;
  if (Array.isArray(meta.timestamps) && meta.timestamps.length > 0) out.timestamps = meta.timestamps;
  if (citations.length > 0) out.citations = citations;
  if (typeof meta.notFound === 'boolean') out.notFound = meta.notFound;
  return out;
}

function formatSession(row, docs = [], messages) {
  const docIds = docs.map((d) => d.document_id);
  const docNames = docs.map((d) => d.title);
  const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  const out = {
    id: row.session_id,
    session_id: row.session_id,
    document_id: row.document_id ?? docIds[0] ?? null,
    document_ids: docIds,
    documents: docs.map((d) => ({
      document_id: d.document_id,
      title: d.title,
      ...(d.source_type ? { source_type: d.source_type } : {}),
      ...(d.source_url ? { source_url: d.source_url } : {}),
      ...(typeof d.word_count === 'number' ? { word_count: d.word_count } : {}),
    })),
    docNames,
    mode: row.mode,
    title: row.title,
    metadata: meta,
    created_at: row.created_at,
    updatedAt: row.updated_at || row.created_at,
    updated_at: row.updated_at || row.created_at,
  };
  if (messages) out.messages = messages.map(formatMessage);
  return out;
}

async function loadSessionDocs(q, sessionIds) {
  if (!sessionIds.length) return new Map();
  const { rows } = await q(
    `SELECT csd.session_id, d.document_id, d.title, d.source_type, d.source_url, csd.position,
            COALESCE((
              SELECT SUM(array_length(regexp_split_to_array(btrim(dc.content), '\\s+'), 1))::int
                FROM document_chunks dc
               WHERE dc.document_id = d.document_id AND length(btrim(dc.content)) > 0
            ), 0) AS word_count
       FROM chat_session_documents csd
       JOIN documents d ON d.document_id = csd.document_id
      WHERE csd.session_id = ANY($1::uuid[])
      ORDER BY csd.position, d.title`,
    [sessionIds],
  );
  const bySession = new Map();
  for (const r of rows) {
    if (!bySession.has(r.session_id)) bySession.set(r.session_id, []);
    bySession.get(r.session_id).push({
      document_id: r.document_id,
      title: r.title,
      source_type: r.source_type,
      source_url: r.source_url,
      word_count: Number(r.word_count) || 0,
    });
  }
  return bySession;
}

module.exports = function chatRoutes(router, { db, shared, auth }) {
  const owned = async (id, userId) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM chat_sessions WHERE session_id = $1 AND user_id = $2`, [id, userId]);
    if (!rows[0]) throw E.notFound('Chat session');
    return rows[0];
  };

  // POST /api/chat/sessions : start a single- or multi-PDF / YouTube chat session
  router.post('/api/chat/sessions', auth, async (ctx) => {
    const input = parse(schemas.create, ctx.body);
    const rawIds = [
      ...(input.document_ids || []),
      ...(input.document_id ? [input.document_id] : []),
    ];
    const docIds = [...new Set(rawIds)];
    if (!docIds.length) {
      throw E.validation([{ field: 'document_ids', message: `At least one document is required for ${input.mode} chat` }]);
    }

    const { rows: foundDocs } = await db.query(
      `SELECT d.document_id, d.title, d.source_type, d.source_url,
              COALESCE((
                SELECT SUM(array_length(regexp_split_to_array(btrim(dc.content), '\\s+'), 1))::int
                  FROM document_chunks dc
                 WHERE dc.document_id = d.document_id AND length(btrim(dc.content)) > 0
              ), 0) AS word_count
         FROM documents d
        WHERE d.document_id = ANY($1::uuid[]) AND d.user_id = $2`,
      [docIds, ctx.user.id],
    );
    if (foundDocs.length !== docIds.length) throw E.notFound('Document');

    const docsById = new Map(foundDocs.map((d) => [d.document_id, d]));
    const orderedDocs = docIds.map((id) => docsById.get(id));
    const defaultTitle = input.title || orderedDocs[0]?.title || 'New chat';

    const session = await db.transaction(async (q) => {
      const row = (await q(
        `INSERT INTO chat_sessions (user_id, document_id, mode, title)
         VALUES ($1, $2, $3, $4)
         RETURNING ${COLUMNS}`,
        [ctx.user.id, docIds[0], input.mode, defaultTitle],
      )).rows[0];
      await q(
        `INSERT INTO chat_session_documents (session_id, document_id, position)
         SELECT $1::uuid, t.doc_id, t.ord - 1
           FROM unnest($2::uuid[]) WITH ORDINALITY AS t(doc_id, ord)`,
        [row.session_id, docIds],
      );
      await shared.logActivity(q, ctx.user.id, 'chat_started', row.session_id);
      return row;
    });

    return created(formatSession(session, orderedDocs, []));
  });

  // GET /api/chat/sessions?mode=
  router.get('/api/chat/sessions', auth, async (ctx) => {
    const { mode } = parse(schemas.list, ctx.query);
    const pg = parsePagination(ctx.query);
    const where = 'user_id = $1 AND ($2::text IS NULL OR mode = $2)';
    const [rows, total] = await Promise.all([
      db.query(`SELECT ${COLUMNS} FROM chat_sessions WHERE ${where} ORDER BY updated_at DESC, created_at DESC LIMIT $3 OFFSET $4`,
        [ctx.user.id, mode ?? null, pg.limit, pg.offset]),
      db.query(`SELECT count(*) AS n FROM chat_sessions WHERE ${where}`, [ctx.user.id, mode ?? null]),
    ]);
    const docMap = await loadSessionDocs(db.query, rows.rows.map((r) => r.session_id));
    const items = rows.rows.map((r) => formatSession(r, docMap.get(r.session_id) || []));
    return ok(paged(items, total.rows[0].n, pg));
  });

  // GET /api/chat/sessions/:id : session with attached documents and messages
  router.get('/api/chat/sessions/:id', auth, async (ctx) => {
    const session = await owned(parseId(ctx.params.id), ctx.user.id);
    const [docMap, messages] = await Promise.all([
      loadSessionDocs(db.query, [session.session_id]),
      db.query(
        'SELECT message_id, sender, content, source_refs, metadata, created_at FROM chat_messages WHERE session_id = $1 ORDER BY created_at, message_id',
        [session.session_id],
      ),
    ]);
    return ok(formatSession(session, docMap.get(session.session_id) || [], messages.rows));
  });

  // PATCH /api/chat/sessions/:id : rename or merge metadata on a chat session
  router.patch('/api/chat/sessions/:id', auth, async (ctx) => {
    const input = parse(schemas.rename, ctx.body);
    const sets = [];
    const vals = [parseId(ctx.params.id), ctx.user.id];
    if (input.title !== undefined) {
      vals.push(input.title);
      sets.push(`title = $${vals.length}`);
    }
    if (input.metadata !== undefined) {
      vals.push(JSON.stringify(input.metadata));
      sets.push(`metadata = COALESCE(metadata, '{}'::jsonb) || $${vals.length}::jsonb`);
    }
    const { rows } = await db.query(
      `UPDATE chat_sessions SET ${sets.join(', ')} WHERE session_id = $1 AND user_id = $2 RETURNING ${COLUMNS}`,
      vals,
    );
    if (!rows[0]) throw E.notFound('Chat session');
    const docMap = await loadSessionDocs(db.query, [rows[0].session_id]);
    return ok(formatSession(rows[0], docMap.get(rows[0].session_id) || []));
  });

  // POST /api/chat/sessions/:id/messages : store a student's message
  router.post('/api/chat/sessions/:id/messages', auth, async (ctx) => {
    const { content } = parse(schemas.message, ctx.body);
    const session = await owned(parseId(ctx.params.id), ctx.user.id);
    const { rows } = await db.query(
      `INSERT INTO chat_messages (session_id, sender, content) VALUES ($1, 'user', $2)
       RETURNING message_id, sender, content, source_refs, metadata, created_at`,
      [session.session_id, content],
    );
    await db.query('UPDATE chat_sessions SET updated_at = now() WHERE session_id = $1', [session.session_id]);
    return created(formatMessage(rows[0]));
  });

  // DELETE /api/chat/sessions/:id
  router.delete('/api/chat/sessions/:id', auth, async (ctx) => {
    const { rowCount } = await db.query('DELETE FROM chat_sessions WHERE session_id = $1 AND user_id = $2',
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rowCount) throw E.notFound('Chat session');
    return noContent();
  });
};
module.exports.formatMessage = formatMessage;
module.exports.formatSession = formatSession;
module.exports.loadSessionDocs = loadSessionDocs;
