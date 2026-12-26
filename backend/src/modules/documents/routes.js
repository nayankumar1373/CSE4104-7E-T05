'use strict';
const { ok, created, noContent } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse, parseId, parsePagination, paged, z } = require('../../core/validate');
const { saveDocumentChunks, EXTRACTION_VERSION } = require('../../services/ai/material.service');
const { computeKnowledgeProgress } = require('../../services/ai/knowledge.service');

const url = z.string({ required_error: 'url is required' }).trim().max(2000).url('Enter a valid URL')
  .refine((v) => /^https?:\/\//i.test(v), 'URL must start with http or https');
const title = z.string().trim().min(1, 'Title is required').max(200, 'Title is too long');

const schemas = {
  upload: z.object({
    title,
    source_type: z.enum(['pdf', 'image', 'docx', 'pptx', 'text'], {
      errorMap: () => ({ message: 'source_type must be pdf, image, docx, pptx, or text' }),
    }),
    storage_url: z.string().trim().min(1, 'storage_url is required').max(1000).optional(),
    file_size_kb: z.number({ required_error: 'file_size_kb is required' }).int().min(1, 'File is empty').max(1_000_000),
    file_base64: z.string().min(1).optional(),
    original_format: z.enum(['pdf', 'docx', 'pptx', 'txt', 'md', 'image']).optional(),
    text_content: z.string().min(1).max(500_000).optional(),
  }).refine((v) => Boolean(v.storage_url || v.file_base64 || v.text_content), {
    message: 'storage_url, file_base64, or text_content is required',
    path: ['storage_url'],
  }),
  link: z.object({ url, title: title.optional() }),
  rename: z.object({ title }),
  list: z.object({ type: z.enum(['pdf', 'youtube', 'web', 'image', 'docx', 'pptx', 'text']).optional() }),
};

const COLUMNS = `document_id, title, source_type, storage_url, source_url, file_size_kb, content_hash, extraction_version, page_count, duration_seconds, original_format, status, uploaded_at`;
const D_COLUMNS = `d.document_id, d.title, d.source_type, d.storage_url, d.source_url, d.file_size_kb, d.content_hash, d.extraction_version, d.page_count, d.duration_seconds, d.original_format, d.status, d.uploaded_at`;
const USED_IN_SQL = `ARRAY_REMOVE(ARRAY[
  CASE WHEN EXISTS (
    SELECT 1 FROM chat_sessions cs WHERE cs.document_id = d.document_id AND cs.user_id = d.user_id
    UNION ALL
    SELECT 1 FROM chat_session_documents csd
      JOIN chat_sessions cs ON cs.session_id = csd.session_id
     WHERE csd.document_id = d.document_id AND cs.user_id = d.user_id
  ) THEN 'chat' END,
  CASE WHEN EXISTS (
    SELECT 1 FROM flashcard_sets fs WHERE fs.document_id = d.document_id AND fs.user_id = d.user_id
  ) THEN 'cards' END,
  CASE WHEN EXISTS (
    SELECT 1 FROM notes n WHERE n.document_id = d.document_id AND n.user_id = d.user_id
  ) THEN 'notes' END,
  CASE WHEN EXISTS (
    SELECT 1 FROM quizzes q WHERE q.document_id = d.document_id AND q.user_id = d.user_id
  ) THEN 'quiz' END
], NULL) AS used_in`;

/** Returns the YouTube video id, or null if the link is not a YouTube video. */
function youtubeId(link) {
  let u;
  try { u = new URL(link); } catch { return null; }
  const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'youtu.be') {
    const id = u.pathname.replace(/^\/+/, '').split('/')[0];
    return /^[\w-]{11}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') {
      const v = u.searchParams.get('v');
      return v && /^[\w-]{11}$/.test(v) ? v : null;
    }
    const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})(?:\/|$)/);
    if (m) return m[1];
  }
  return null;
}

function decodeBase64File(raw) {
  const cleaned = String(raw || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!cleaned) return Buffer.alloc(0);
  return Buffer.from(cleaned, 'base64');
}

module.exports = function documentRoutes(router, { db, config, shared, extractor, material, knowledge, autoExtractLinks = true, auth }) {
  function withKnowledgeFields(row) {
    if (!row) return row;
    const { knowledge_stats, window_checkpoints, ...rest } = row;
    const progress = computeKnowledgeProgress({
      knowledge_status: rest.knowledge_status,
      knowledge_stats,
      window_checkpoints,
    });
    return { ...rest, ...progress };
  }

  function kickOffBackgroundPreparation(userId, documentId) {
    if (!knowledge || !material) return false;
    void (async () => {
      try {
        const docs = await material.loadDocumentsWithChunks(userId, [documentId]);
        if (docs.length > 0) {
          await knowledge.ensureKnowledgeForDocuments(userId, docs);
        }
      } catch (err) {
        console.error(`[documents] background knowledge preparation failed for ${documentId}:`, err?.message || err);
      }
    })();
    return true;
  }

  function maybeAutoPrepare(userId, doc) {
    if (config?.autoExtractKnowledge && doc.status === 'ready' && (doc.chunk_count ?? 0) > 0 && knowledge && material) {
      kickOffBackgroundPreparation(userId, doc.document_id);
      return { ...doc, knowledge_status: 'processing', knowledge_progress: 15 };
    }
    return { ...doc, knowledge_status: 'none', knowledge_progress: 0 };
  }
  async function insert(userId, values, chunks = [], meta = {}) {
    return db.transaction(async (q) => {
      const { rows } = await q(
        `INSERT INTO documents (user_id, title, source_type, storage_url, source_url, file_size_kb, extraction_version, page_count, duration_seconds, original_format, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING ${COLUMNS}`,
        [
          userId,
          values.title,
          values.source_type,
          values.storage_url ?? null,
          values.source_url ?? null,
          values.file_size_kb ?? null,
          EXTRACTION_VERSION,
          meta.pageCount ?? null,
          meta.durationSeconds ?? null,
          values.original_format ?? null,
          values.status ?? 'processing',
        ],
      );
      const doc = rows[0];
      const saved = await saveDocumentChunks(q, doc.document_id, chunks, meta);
      await shared.logActivity(q, userId, 'document_added', doc.document_id);
      return {
        ...doc,
        content_hash: saved.contentHash ?? doc.content_hash,
        chunk_count: saved.chunkCount,
        used_in: [],
      };
    });
  }

  // POST /api/documents/upload  (UC-05)
  // Supports PDF, DOCX, PPTX, plain text/markdown, and image uploads with real text/slide extraction.
  router.post('/api/documents/upload', auth, async (ctx) => {
    const input = parse(schemas.upload, ctx.body);
    const plan = await shared.getPlan(ctx.user.id);
    const maxBytes = plan.max_file_mb * 1024 * 1024;
    if (input.file_size_kb > plan.max_file_mb * 1024) {
      throw E.tooLarge('FILE_TOO_LARGE', `The ${plan.plan_name} plan allows files up to ${plan.max_file_mb} MB`);
    }

    const storageUrl = input.storage_url || `upload://${encodeURIComponent(input.title)}`;
    const format = input.original_format || input.source_type;

    if (input.text_content) {
      const chunks = extractor.chunkText(input.text_content).map((c, idx) => ({ ...c, chunk_index: idx }));
      const doc = await insert(
        ctx.user.id,
        {
          title: input.title,
          source_type: input.source_type,
          storage_url: storageUrl,
          file_size_kb: Math.max(1, Math.round(Buffer.byteLength(input.text_content, 'utf8') / 1024)),
          original_format: format,
          status: chunks.length ? 'ready' : 'failed',
        },
        chunks,
      );
      return created(maybeAutoPrepare(ctx.user.id, doc));
    }

    if (input.file_base64 && ['pdf', 'docx', 'pptx'].includes(format)) {
      const buffer = decodeBase64File(input.file_base64);
      if (buffer.length > maxBytes) {
        throw E.tooLarge('FILE_TOO_LARGE', `The ${plan.plan_name} plan allows files up to ${plan.max_file_mb} MB`);
      }

      try {
        let extracted;
        if (format === 'docx') {
          extracted = await extractor.extractDocxPages(buffer);
        } else if (format === 'pptx') {
          extracted = await extractor.extractPptxSlides(buffer);
        } else {
          extracted = await extractor.extractPdfPages(buffer);
        }
        const chunks = extractor.chunkPages(extracted.pages);
        const doc = await insert(
          ctx.user.id,
          {
            title: input.title,
            source_type: input.source_type,
            storage_url: storageUrl,
            file_size_kb: Math.max(1, Math.round(buffer.length / 1024)),
            original_format: format,
            status: 'ready',
          },
          chunks,
          { pageCount: extracted.pageCount },
        );
        return created(maybeAutoPrepare(ctx.user.id, { ...doc, page_count: extracted.pageCount }));
      } catch (err) {
        const failed = await insert(ctx.user.id, {
          title: input.title,
          source_type: input.source_type,
          storage_url: storageUrl,
          file_size_kb: input.file_size_kb,
          original_format: format,
          status: 'failed',
        });
        return created({ ...failed, knowledge_status: 'none', knowledge_progress: 0, error: err.message || `Could not extract text from this ${format.toUpperCase()} file` });
      }
    }

    const uploaded = await insert(ctx.user.id, {
      ...input,
      storage_url: storageUrl,
      original_format: format,
      status: input.file_base64 ? 'ready' : 'processing',
    });
    return created({ ...uploaded, knowledge_status: 'none', knowledge_progress: 0 });
  });

  // POST /api/documents/youtube
  router.post('/api/documents/youtube', auth, async (ctx) => {
    const input = parse(schemas.link, ctx.body);
    const id = youtubeId(input.url);
    if (!id) throw E.validation([{ field: 'url', message: 'Enter a valid YouTube video link' }]);

    if (!autoExtractLinks) {
      return created(await insert(ctx.user.id, {
        title: input.title || `YouTube video ${id}`,
        source_type: 'youtube',
        source_url: input.url,
        status: 'processing',
      }));
    }

    try {
      const { title: fetchedTitle, description, transcript, entries, durationSeconds } = await extractor.extractYoutubeTranscript(id);
      const chunks = entries && entries.length && extractor.chunkYoutubeEntries
        ? extractor.chunkYoutubeEntries(entries, { description })
        : [
            ...(description
              ? [{ chunk_index: 0, content: `Video Description & Links:\n${description}`, page_number: null, section_title: 'Video Description & Links' }]
              : []),
            ...extractor.chunkText(transcript).map((c, idx) => ({ ...c, chunk_index: description ? idx + 1 : idx })),
          ];
      const finalTitle = (input.title || fetchedTitle || `YouTube video ${id}`).slice(0, 200);
      const doc = await insert(
        ctx.user.id,
        {
          title: finalTitle,
          source_type: 'youtube',
          source_url: input.url,
          status: 'ready',
        },
        chunks,
        { durationSeconds: durationSeconds ?? null },
      );
      return created(maybeAutoPrepare(ctx.user.id, doc));
    } catch (err) {
      const failed = await insert(ctx.user.id, {
        title: (input.title || `YouTube video ${id}`).slice(0, 200),
        source_type: 'youtube',
        source_url: input.url,
        status: 'failed',
      });
      return created({ ...failed, knowledge_status: 'none', knowledge_progress: 0, error: err.message || 'Could not extract YouTube transcript' });
    }
  });

  // POST /api/documents/web
  router.post('/api/documents/web', auth, async (ctx) => {
    const input = parse(schemas.link, ctx.body);
    const fallbackTitle = new URL(input.url).hostname;

    if (!autoExtractLinks) {
      return created(await insert(ctx.user.id, {
        title: input.title || fallbackTitle,
        source_type: 'web',
        source_url: input.url,
        status: 'processing',
      }));
    }

    try {
      const { title: fetchedTitle, text } = await extractor.extractWebPage(input.url);
      const chunks = extractor.chunkText(text).map((c, idx) => ({ ...c, chunk_index: idx }));
      const finalTitle = (input.title || fetchedTitle || fallbackTitle).slice(0, 200);
      const doc = await insert(
        ctx.user.id,
        {
          title: finalTitle,
          source_type: 'web',
          source_url: input.url,
          status: 'ready',
        },
        chunks,
      );
      return created(maybeAutoPrepare(ctx.user.id, doc));
    } catch (err) {
      const failed = await insert(ctx.user.id, {
        title: (input.title || fallbackTitle).slice(0, 200),
        source_type: 'web',
        source_url: input.url,
        status: 'failed',
      });
      return created({ ...failed, knowledge_status: 'none', knowledge_progress: 0, error: err.message || 'Could not extract text from this web page' });
    }
  });

  // POST /api/documents/:id/prepare
  router.post('/api/documents/:id/prepare', auth, async (ctx) => {
    const id = parseId(ctx.params.id);
    const { rows } = await db.query(
      `SELECT d.document_id, d.status,
              (SELECT count(*)::int FROM document_chunks c WHERE c.document_id = d.document_id) AS chunk_count
         FROM documents d
        WHERE d.document_id = $1 AND d.user_id = $2`,
      [id, ctx.user.id],
    );
    if (!rows[0]) throw E.notFound('Document');
    if ((rows[0].chunk_count ?? 0) === 0) {
      throw E.validation([{ field: 'document_id', message: 'Document has no extracted text to prepare' }]);
    }

    if (knowledge?.resetFailedForRetry) {
      await knowledge.resetFailedForRetry(ctx.user.id, id);
    }
    kickOffBackgroundPreparation(ctx.user.id, id);
    return ok({
      document_id: id,
      knowledge_status: 'processing',
      knowledge_progress: 15,
    });
  });

  // GET /api/documents?type=&page=&limit=
  router.get('/api/documents', auth, async (ctx) => {
    const { type } = parse(schemas.list, ctx.query);
    const pg = parsePagination(ctx.query);
    const where = 'd.user_id = $1 AND ($2::text IS NULL OR d.source_type = $2)';
    const [rows, total] = await Promise.all([
      db.query(
        `SELECT ${D_COLUMNS}, ${USED_IN_SQL},
                dk.status AS knowledge_status,
                dk.stats AS knowledge_stats,
                dk.window_checkpoints
           FROM documents d
           LEFT JOIN document_knowledge dk ON dk.document_id = d.document_id AND dk.user_id = d.user_id
          WHERE ${where}
          ORDER BY d.uploaded_at DESC
          LIMIT $3 OFFSET $4`,
        [ctx.user.id, type ?? null, pg.limit, pg.offset],
      ),
      db.query(`SELECT count(*) AS n FROM documents d WHERE ${where}`, [ctx.user.id, type ?? null]),
    ]);
    return ok(paged(rows.rows.map(withKnowledgeFields), total.rows[0].n, pg));
  });

  // GET /api/documents/:id/pages
  router.get('/api/documents/:id/pages', auth, async (ctx) => {
    const id = parseId(ctx.params.id);
    const { rows: docRows } = await db.query(
      `SELECT document_id, title, page_count FROM documents WHERE document_id = $1 AND user_id = $2`,
      [id, ctx.user.id],
    );
    if (!docRows[0]) throw E.notFound('Document');

    const { rows: chunkRows } = await db.query(
      `SELECT chunk_index, page_number, section_title, content
         FROM document_chunks
        WHERE document_id = $1
        ORDER BY COALESCE(page_number, chunk_index + 1) ASC, chunk_index ASC`,
      [id],
    );

    const byPage = new Map();
    for (const ch of chunkRows) {
      const pageNum = Number.isInteger(ch.page_number) && ch.page_number >= 1
        ? ch.page_number
        : ch.chunk_index + 1;
      if (!byPage.has(pageNum)) {
        byPage.set(pageNum, {
          page: pageNum,
          section_title: ch.section_title || null,
          parts: [],
        });
      }
      const entry = byPage.get(pageNum);
      if (!entry.section_title && ch.section_title) entry.section_title = ch.section_title;
      if (ch.content) entry.parts.push(ch.content);
    }

    const pages = [...byPage.values()]
      .sort((a, b) => a.page - b.page)
      .map((p) => ({
        page: p.page,
        section_title: p.section_title,
        content: p.parts.join('\n\n'),
      }));

    return ok({
      document_id: id,
      title: docRows[0].title,
      total_pages: Math.max(docRows[0].page_count || 0, pages.length),
      pages,
    });
  });

  // GET /api/documents/:id
  router.get('/api/documents/:id', auth, async (ctx) => {
    const { rows } = await db.query(
      `SELECT ${D_COLUMNS}, ${USED_IN_SQL},
              dk.status AS knowledge_status,
              dk.stats AS knowledge_stats,
              dk.window_checkpoints,
              (SELECT count(*) FROM document_chunks c WHERE c.document_id = d.document_id) AS chunk_count
         FROM documents d
         LEFT JOIN document_knowledge dk ON dk.document_id = d.document_id AND dk.user_id = d.user_id
        WHERE d.document_id = $1 AND d.user_id = $2`,
      [parseId(ctx.params.id), ctx.user.id],
    );
    if (!rows[0]) throw E.notFound('Document');
    return ok(withKnowledgeFields(rows[0]));
  });

  // PATCH /api/documents/:id
  router.patch('/api/documents/:id', auth, async (ctx) => {
    const { title: newTitle } = parse(schemas.rename, ctx.body);
    const { rows } = await db.query(
      `UPDATE documents SET title = $1 WHERE document_id = $2 AND user_id = $3 RETURNING ${COLUMNS}`,
      [newTitle, parseId(ctx.params.id), ctx.user.id],
    );
    if (!rows[0]) throw E.notFound('Document');
    return ok(rows[0]);
  });

  // DELETE /api/documents/:id  (chunks are removed by ON DELETE CASCADE; sets, quizzes, notes and chats keep their data)
  router.delete('/api/documents/:id', auth, async (ctx) => {
    const { rowCount } = await db.query('DELETE FROM documents WHERE document_id = $1 AND user_id = $2',
      [parseId(ctx.params.id), ctx.user.id]);
    if (!rowCount) throw E.notFound('Document');
    return noContent();
  });
};
