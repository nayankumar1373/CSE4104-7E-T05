'use strict';
const crypto = require('node:crypto');
const { E } = require('../../core/errors');
const { estimateTokens } = require('../extractor');

const EXTRACTION_VERSION = 'ext-v1';

/** Computes deterministic SHA-256 fingerprint over normalized chunk contents. */
function computeContentHash(chunks) {
  const hash = crypto.createHash('sha256');
  const ordered = [...(chunks || [])].sort((a, b) => (a.chunk_index ?? 0) - (b.chunk_index ?? 0));
  for (const c of ordered) {
    hash.update(String(c.chunk_index ?? 0));
    hash.update(':');
    hash.update(String(c.page_number ?? ''));
    hash.update(':');
    hash.update(String(c.start_seconds ?? ''));
    hash.update(':');
    hash.update(String(c.content || '').trim());
    hash.update('\n');
  }
  return hash.digest('hex');
}

function normalizeChunks(rawChunks) {
  return (rawChunks || []).map((c, idx) => {
    const content = String(c.content || '').trim();
    return {
      chunk_index: c.chunk_index ?? idx,
      content,
      page_number: c.page_number ?? null,
      section_title: c.section_title ? String(c.section_title).slice(0, 200) : null,
      start_seconds: Number.isFinite(c.start_seconds) ? Math.max(0, Math.floor(c.start_seconds)) : null,
      end_seconds: Number.isFinite(c.end_seconds) ? Math.max(0, Math.floor(c.end_seconds)) : null,
      token_count: Number.isFinite(c.token_count) ? Math.max(1, Math.floor(c.token_count)) : estimateTokens(content),
    };
  }).filter((c) => c.content.length > 0);
}

function parseYoutubeVideoId(link) {
  try {
    const u = new URL(link);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.replace(/^\/+/, '').split('/')[0];
      return /^[\w-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = u.searchParams.get('v');
      if (v && /^[\w-]{11}$/.test(v)) return v;
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})(?:\/|$)/);
      if (m) return m[1];
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Persists normalized chunks into document_chunks and updates document metadata
 * (content_hash, extraction_version, page_count, duration_seconds).
 */
async function saveDocumentChunks(q, documentId, rawChunks, { pageCount = null, durationSeconds = null } = {}) {
  const rows = normalizeChunks(rawChunks);
  if (!rows.length) return { chunkCount: 0, contentHash: null };

  await q(
    `INSERT INTO document_chunks (document_id, chunk_index, content, page_number, section_title, start_seconds, end_seconds, token_count)
     SELECT $1::uuid, x.chunk_index, x.content, x.page_number, x.section_title, x.start_seconds, x.end_seconds, x.token_count
       FROM jsonb_to_recordset($2::jsonb)
            AS x(chunk_index int, content text, page_number int, section_title text, start_seconds int, end_seconds int, token_count int)
     ON CONFLICT (document_id, chunk_index) DO UPDATE
        SET content = EXCLUDED.content,
            page_number = EXCLUDED.page_number,
            section_title = EXCLUDED.section_title,
            start_seconds = EXCLUDED.start_seconds,
            end_seconds = EXCLUDED.end_seconds,
            token_count = EXCLUDED.token_count`,
    [documentId, JSON.stringify(rows)],
  );

  const contentHash = computeContentHash(rows);
  const maxPage = rows.reduce((m, r) => (r.page_number && r.page_number > m ? r.page_number : m), 0);
  const maxSec = rows.reduce((m, r) => (r.end_seconds && r.end_seconds > m ? r.end_seconds : m), 0);
  const resolvedPages = pageCount || (maxPage > 0 ? maxPage : null);
  const resolvedDuration = durationSeconds || (maxSec > 0 ? maxSec : null);

  await q(
    `UPDATE documents
        SET content_hash = $2,
            extraction_version = $3,
            page_count = COALESCE($4, page_count),
            duration_seconds = COALESCE($5, duration_seconds)
      WHERE document_id = $1`,
    [documentId, contentHash, EXTRACTION_VERSION, resolvedPages, resolvedDuration],
  );

  return { chunkCount: rows.length, contentHash };
}

function createMaterialService({ db, extractor, autoExtractLinks = false }) {
  async function tryExtractMissingChunks(docs) {
    if (!extractor) return;
    for (const doc of docs) {
      if (!doc.source_url) continue;
      try {
        let chunks = [];
        let durationSeconds = null;
        if (doc.source_type === 'web') {
          const res = await extractor.extractWebPage(doc.source_url);
          chunks = extractor.chunkText(res.text).map((c, idx) => ({ ...c, chunk_index: idx }));
        } else if (doc.source_type === 'youtube') {
          const vid = parseYoutubeVideoId(doc.source_url);
          if (vid) {
            const res = await extractor.extractYoutubeTranscript(vid);
            durationSeconds = res.durationSeconds ?? null;
            chunks = res.entries && res.entries.length && extractor.chunkYoutubeEntries
              ? extractor.chunkYoutubeEntries(res.entries, { description: res.description })
              : [
                  ...(res.description
                    ? [{ chunk_index: 0, content: `Video Description & Links:\n${res.description}`, page_number: null, section_title: 'Video Description & Links' }]
                    : []),
                  ...extractor.chunkText(res.transcript).map((c, idx) => ({ ...c, chunk_index: res.description ? idx + 1 : idx })),
                ];
          }
        }
        if (chunks.length) {
          await saveDocumentChunks(db.query, doc.document_id, chunks, { durationSeconds });
          await db.query(`UPDATE documents SET status = 'ready' WHERE document_id = $1`, [doc.document_id]);
        }
      } catch {
        // Ignore on-demand extraction errors and let caller report missing chunks cleanly
      }
    }
  }

  /**
   * Loads owned documents and all their normalized chunks (with chunk_id UUIDs).
   * Lazily backfills content_hash & token_count for legacy chunks created before v1.2 migration.
   */
  async function loadDocumentsWithChunks(userId, docIds, { allowEmpty = false } = {}) {
    const uniqueIds = [...new Set((docIds || []).filter(Boolean))];
    if (!uniqueIds.length) {
      throw E.validation([{ field: 'document_id', message: 'document_id or document_ids is required when source is document' }]);
    }

    const { rows: docs } = await db.query(
      `SELECT document_id, user_id, title, source_type, source_url, storage_url,
              content_hash, extraction_version, page_count, duration_seconds, original_format, status
         FROM documents
        WHERE document_id = ANY($1::uuid[]) AND user_id = $2`,
      [uniqueIds, userId],
    );
    if (docs.length !== uniqueIds.length) throw E.notFound('Document');

    const loadChunks = () =>
      db.query(
        `SELECT c.chunk_id, c.document_id, d.title AS doc_title, c.chunk_index, c.content,
                c.page_number, c.section_title, c.start_seconds, c.end_seconds, c.token_count
           FROM document_chunks c
           JOIN documents d ON d.document_id = c.document_id
          WHERE c.document_id = ANY($1::uuid[])
          ORDER BY c.document_id, c.chunk_index`,
        [uniqueIds],
      );

    let { rows: chunks } = await loadChunks();
    if (autoExtractLinks) {
      const hasChunks = new Set(chunks.map((c) => c.document_id));
      const missingDocs = docs.filter((d) => !hasChunks.has(d.document_id) && d.source_url);
      if (missingDocs.length > 0) {
        await tryExtractMissingChunks(missingDocs);
        chunks = (await loadChunks()).rows;
      }
    }

    if (!chunks.length && !allowEmpty) {
      throw E.validation([
        {
          field: 'document_id',
          message: 'Selected document has no extracted text chunks yet. Please re-upload it or choose another document.',
        },
      ]);
    }

    const chunksByDoc = new Map();
    for (const ch of chunks) {
      const normalized = {
        ...ch,
        token_count: ch.token_count || estimateTokens(ch.content),
      };
      if (!chunksByDoc.has(ch.document_id)) chunksByDoc.set(ch.document_id, []);
      chunksByDoc.get(ch.document_id).push(normalized);
    }

    const docsById = new Map(docs.map((d) => [d.document_id, d]));
    const orderedDocs = [];
    for (const id of uniqueIds) {
      const doc = docsById.get(id);
      const docChunks = chunksByDoc.get(id) || [];
      let contentHash = doc.content_hash;
      if (!contentHash && docChunks.length > 0) {
        contentHash = computeContentHash(docChunks);
        await db.query(
          `UPDATE documents SET content_hash = $2, extraction_version = COALESCE(extraction_version, $3) WHERE document_id = $1`,
          [id, contentHash, EXTRACTION_VERSION],
        ).catch(() => {});
      }
      orderedDocs.push({
        ...doc,
        content_hash: contentHash || computeContentHash([]),
        extraction_version: doc.extraction_version || EXTRACTION_VERSION,
        chunks: docChunks,
        totalTokens: docChunks.reduce((sum, c) => sum + c.token_count, 0),
      });
    }

    return orderedDocs;
  }

  return {
    EXTRACTION_VERSION,
    computeContentHash,
    normalizeChunks,
    saveDocumentChunks,
    loadDocumentsWithChunks,
    parseYoutubeVideoId,
  };
}

module.exports = {
  createMaterialService,
  computeContentHash,
  normalizeChunks,
  saveDocumentChunks,
  parseYoutubeVideoId,
  EXTRACTION_VERSION,
};
