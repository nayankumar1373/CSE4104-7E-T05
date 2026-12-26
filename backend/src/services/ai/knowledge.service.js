'use strict';
const crypto = require('node:crypto');
const {
  KNOWLEDGE_SCHEMA_VERSION,
  UNDERSTANDING_PROMPT_VERSION,
} = require('./understanding.service');
const { EXTRACTION_VERSION } = require('./material.service');

const LOCK_TTL_SECONDS = 120;
const MAX_RETRY_ATTEMPTS = 3;
const POLL_MAX_WAIT_MS = 25_000;

/**
 * Strong 5-part composite cache key:
 *   contentHash | extractionVersion | schemaVersion | promptVersion | modelKey
 * Ensures any change to source content, extractor, schema, prompt, or model
 * produces a clean cache miss instead of serving stale knowledge.
 */
function computeKnowledgeCacheKey({
  contentHash,
  extractionVersion = EXTRACTION_VERSION,
  schemaVersion = KNOWLEDGE_SCHEMA_VERSION,
  promptVersion = UNDERSTANDING_PROMPT_VERSION,
  modelKey,
}) {
  return crypto
    .createHash('sha256')
    .update(
      [
        String(contentHash || ''),
        String(extractionVersion || EXTRACTION_VERSION),
        String(schemaVersion ?? KNOWLEDGE_SCHEMA_VERSION),
        String(promptVersion || UNDERSTANDING_PROMPT_VERSION),
        String(modelKey || ''),
      ].join('|'),
    )
    .digest('hex');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Derives user-facing knowledge preparation status & progress (0..100)
 * from a document_knowledge row (or joined columns).
 */
function computeKnowledgeProgress(row) {
  const status = row?.knowledge_status ?? row?.status ?? null;
  if (!status) return { knowledge_status: 'none', knowledge_progress: 0 };
  if (status === 'ready') return { knowledge_status: 'ready', knowledge_progress: 100 };
  if (status === 'failed') return { knowledge_status: 'failed', knowledge_progress: 0 };
  if (status === 'pending') return { knowledge_status: 'pending', knowledge_progress: 15 };
  if (status === 'processing') {
    const checkpoints = row?.window_checkpoints && typeof row.window_checkpoints === 'object'
      ? row.window_checkpoints
      : {};
    const doneCount = Object.values(checkpoints).filter((c) => c && c.status === 'done').length;
    const stats = row?.knowledge_stats ?? row?.stats ?? {};
    const totalWindows = Number(stats?.total_windows ?? stats?.window_count) || 0;
    if (totalWindows <= 0 || doneCount <= 0) {
      return { knowledge_status: 'processing', knowledge_progress: 15 };
    }
    const progress = Math.min(95, 15 + Math.round((doneCount / totalWindows) * 80));
    return { knowledge_status: 'processing', knowledge_progress: progress };
  }
  return { knowledge_status: 'none', knowledge_progress: 0 };
}

function createKnowledgeService({ db, ai, understanding }) {
  // In-process single-flight coalescing map: key = `${documentId}:${cacheKey}`
  const inFlight = new Map();

  async function loadReadyKnowledge(userId, documentId, cacheKey) {
    const { rows } = await db.query(
      `SELECT knowledge_id, document_id, user_id, content_hash, extraction_version, schema_version,
              prompt_version, model_key, cache_key, status, overview, outline, terminology,
              comparisons, formulas, key_points, stats, updated_at
         FROM document_knowledge
        WHERE document_id = $1 AND user_id = $2 AND cache_key = $3 AND status = 'ready'`,
      [documentId, userId, cacheKey],
    );
    if (!rows[0]) return null;
    const row = rows[0];
    const { rows: concepts } = await db.query(
      `SELECT concept_id, knowledge_id, document_id, topic_id, topic_path, title, kind,
              importance, difficulty, definition, details, source_evidence
         FROM knowledge_concepts
        WHERE knowledge_id = $1 AND user_id = $2
        ORDER BY importance DESC, created_at ASC`,
      [row.knowledge_id, userId],
    );
    return { ...row, concepts };
  }

  /**
   * Same-user content-hash clone (strictly scoped to user_id — never cross-tenant).
   * Rebinds document_id & chunk_id by chunk_index if the same student re-uploads an identical file.
   */
  async function tryCloneSameUserKnowledge(userId, targetDoc, cacheKey, lockToken) {
    const { rows } = await db.query(
      `SELECT knowledge_id, overview, outline, terminology, comparisons, formulas, key_points, stats
         FROM document_knowledge
        WHERE user_id = $1 AND cache_key = $2 AND status = 'ready' AND document_id <> $3
        ORDER BY updated_at DESC
        LIMIT 1`,
      [userId, cacheKey, targetDoc.document_id],
    );
    if (!rows[0]) return null;

    const src = rows[0];
    const { rows: srcConcepts } = await db.query(
      `SELECT topic_id, topic_path, title, kind, importance, difficulty, definition, details, source_evidence
         FROM knowledge_concepts
        WHERE knowledge_id = $1 AND user_id = $2`,
      [src.knowledge_id, userId],
    );

    const chunkByIndex = new Map((targetDoc.chunks || []).map((c) => [c.chunk_index, c]));
    const rebindEvidence = (list) =>
      (list || []).map((ev) => {
        const mapped = chunkByIndex.get(ev.chunk_index);
        return {
          ...ev,
          document_id: targetDoc.document_id,
          chunk_id: mapped ? mapped.chunk_id : ev.chunk_id,
        };
      });

    const reboundConcepts = srcConcepts.map((c) => ({
      ...c,
      source_evidence: rebindEvidence(c.source_evidence),
    }));

    return commitKnowledge(userId, targetDoc.document_id, lockToken, {
      overview: src.overview,
      outline: src.outline,
      terminology: src.terminology,
      comparisons: src.comparisons,
      formulas: src.formulas,
      key_points: src.key_points,
      stats: { ...(src.stats || {}), cloned_from_same_user: true },
      concepts: reboundConcepts,
    });
  }

  /**
   * Fenced commit: succeeds ONLY if lock_token still matches (prevents zombie workers
   * whose TTL expired from overwriting a newer worker's result).
   */
  async function commitKnowledge(userId, documentId, lockToken, result) {
    const committed = await db.transaction(async (q) => {
      const { rows } = await q(
        `UPDATE document_knowledge
            SET status = 'ready',
                lock_token = NULL,
                lock_expires_at = NULL,
                last_error = NULL,
                next_retry_at = NULL,
                window_checkpoints = '{}'::jsonb,
                overview = $3,
                outline = $4::jsonb,
                terminology = $5::jsonb,
                comparisons = $6::jsonb,
                formulas = $7::jsonb,
                key_points = $8::jsonb,
                stats = $9::jsonb
          WHERE document_id = $1 AND user_id = $2 AND lock_token = $10
          RETURNING knowledge_id, document_id, user_id, content_hash, extraction_version, schema_version,
                    prompt_version, model_key, cache_key, status, overview, outline, terminology,
                    comparisons, formulas, key_points, stats, updated_at`,
        [
          documentId,
          userId,
          result.overview || '',
          JSON.stringify(result.outline || []),
          JSON.stringify(result.terminology || []),
          JSON.stringify(result.comparisons || []),
          JSON.stringify(result.formulas || []),
          JSON.stringify(result.key_points || []),
          JSON.stringify(result.stats || {}),
          lockToken,
        ],
      );
      if (!rows[0]) return null; // fencing token rejected stale worker
      const kb = rows[0];

      await q('DELETE FROM knowledge_concepts WHERE knowledge_id = $1', [kb.knowledge_id]);

      let concepts = [];
      if (result.concepts && result.concepts.length > 0) {
        const payload = result.concepts.map((c) => ({
          topic_id: c.topic_id || 't1',
          topic_path: String(c.topic_path || c.title).slice(0, 240),
          title: String(c.title).slice(0, 200),
          kind: c.kind || 'concept',
          importance: c.importance ?? 3,
          difficulty: c.difficulty || 'medium',
          definition: c.definition,
          details: c.details || {},
          source_evidence: Array.isArray(c.source_evidence) ? c.source_evidence : [],
        }));
        concepts = (
          await q(
            `INSERT INTO knowledge_concepts
               (knowledge_id, document_id, user_id, topic_id, topic_path, title, kind, importance, difficulty, definition, details, source_evidence)
             SELECT $1::uuid, $2::uuid, $3::uuid, x.topic_id, x.topic_path, x.title, x.kind, x.importance, x.difficulty, x.definition, x.details, x.source_evidence
               FROM jsonb_to_recordset($4::jsonb) AS x(
                 topic_id text, topic_path text, title text, kind text, importance smallint,
                 difficulty text, definition text, details jsonb, source_evidence jsonb
               )
             RETURNING concept_id, knowledge_id, document_id, topic_id, topic_path, title, kind,
                       importance, difficulty, definition, details, source_evidence`,
            [kb.knowledge_id, documentId, userId, JSON.stringify(payload)],
          )
        ).rows;
      }

      return { ...kb, concepts };
    });

    return committed;
  }

  async function cleanupStaleLocks() {
    try {
      await db.query(
        `UPDATE document_knowledge
            SET status = 'failed',
                lock_token = NULL,
                lock_expires_at = NULL,
                last_error = COALESCE(last_error, 'Worker interrupted before completion (lock expired)')
          WHERE status = 'processing' AND lock_expires_at < now()`,
      );
    } catch {
      // ignore startup cleanup errors
    }
  }

  /**
   * Crash-safe double-checked single-flight knowledge loader/builder:
   *  1. Fast-path cache read (5-part composite cache_key)
   *  2. In-process single-flight coalescing + post-wait cache re-check
   *  3. Atomic DB lock acquisition with TTL & fencing lock_token (refuses to overwrite ready matching cache_key)
   *  4. Mandatory post-lock cache re-check inside critical section before invoking AI
   *  5. Window checkpoint persistence + lock TTL heartbeat on each batch
   *  6. Graceful error recording (preserving completed window_checkpoints)
   */
  async function ensureDocumentKnowledge(userId, doc, { modelTier = 'fast' } = {}) {
    const modelKey = ai.resolveModelForTier(modelTier);
    const cacheKey = computeKnowledgeCacheKey({
      contentHash: doc.content_hash,
      extractionVersion: doc.extraction_version || EXTRACTION_VERSION,
      schemaVersion: KNOWLEDGE_SCHEMA_VERSION,
      promptVersion: UNDERSTANDING_PROMPT_VERSION,
      modelKey,
    });

    // 1. Fast-path cache hit
    const cached = await loadReadyKnowledge(userId, doc.document_id, cacheKey);
    if (cached) return { knowledge: cached, cacheHit: true };

    // 2. Coalesce same-process concurrent requests
    const flightKey = `${doc.document_id}:${cacheKey}`;
    if (inFlight.has(flightKey)) {
      await inFlight.get(flightKey).catch(() => {});
      // Mandatory post-wait cache re-check!
      const afterWait = await loadReadyKnowledge(userId, doc.document_id, cacheKey);
      if (afterWait) return { knowledge: afterWait, cacheHit: true };
    }

    const runner = (async () => {
      // Sweep expired locks for this document lazily (preserving valid window_checkpoints!)
      await db.query(
        `UPDATE document_knowledge
            SET status = 'failed',
                lock_token = NULL,
                lock_expires_at = NULL,
                last_error = 'Lock expired (worker interrupted)'
          WHERE document_id = $1 AND status = 'processing' AND lock_expires_at < now()`,
        [doc.document_id],
      );

      // 3. Atomic single-flight lock acquisition (strictly excludes status='ready' & matching cache_key)
      const lockToken = crypto.randomUUID();
      const { rows: lockRows } = await db.query(
        `INSERT INTO document_knowledge
           (document_id, user_id, content_hash, extraction_version, schema_version, prompt_version, model_key, cache_key,
            status, lock_token, locked_at, lock_expires_at, attempt_count, window_checkpoints)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'processing', $9, now(), now() + ($10 * interval '1 second'), 1, '{}'::jsonb)
         ON CONFLICT (document_id) DO UPDATE
            SET content_hash = EXCLUDED.content_hash,
                extraction_version = EXCLUDED.extraction_version,
                schema_version = EXCLUDED.schema_version,
                prompt_version = EXCLUDED.prompt_version,
                model_key = EXCLUDED.model_key,
                cache_key = EXCLUDED.cache_key,
                status = 'processing',
                lock_token = EXCLUDED.lock_token,
                locked_at = now(),
                lock_expires_at = EXCLUDED.lock_expires_at,
                attempt_count = CASE
                  WHEN document_knowledge.cache_key = EXCLUDED.cache_key THEN document_knowledge.attempt_count + 1
                  ELSE 1
                END,
                window_checkpoints = CASE
                  WHEN document_knowledge.cache_key = EXCLUDED.cache_key THEN document_knowledge.window_checkpoints
                  ELSE '{}'::jsonb
                END
          WHERE document_knowledge.cache_key <> EXCLUDED.cache_key
             OR (document_knowledge.status = 'failed'
                 AND document_knowledge.attempt_count < $11
                 AND (document_knowledge.next_retry_at IS NULL OR document_knowledge.next_retry_at <= now()))
             OR (document_knowledge.status = 'processing' AND document_knowledge.lock_expires_at < now())
          RETURNING knowledge_id, status, cache_key, lock_token, window_checkpoints, attempt_count`,
        [
          doc.document_id,
          userId,
          doc.content_hash,
          doc.extraction_version || EXTRACTION_VERSION,
          KNOWLEDGE_SCHEMA_VERSION,
          UNDERSTANDING_PROMPT_VERSION,
          modelKey,
          cacheKey,
          lockToken,
          LOCK_TTL_SECONDS,
          MAX_RETRY_ATTEMPTS,
        ],
      );

      // 4A. Lock NOT acquired (another worker is processing, already ready, or in retry backoff)
      if (!lockRows[0]) {
        const deadline = Date.now() + POLL_MAX_WAIT_MS;
        while (Date.now() < deadline) {
          // Always re-check cache immediately!
          const ready = await loadReadyKnowledge(userId, doc.document_id, cacheKey);
          if (ready) return { knowledge: ready, cacheHit: true };

          const { rows: stateRows } = await db.query(
            `SELECT status, lock_expires_at, next_retry_at, attempt_count
               FROM document_knowledge WHERE document_id = $1 AND user_id = $2`,
            [doc.document_id, userId],
          );
          const st = stateRows[0];
          if (!st || st.status === 'failed') break;
          if (st.status === 'processing' && st.lock_expires_at && new Date(st.lock_expires_at) < new Date()) break;
          await sleep(600 + Math.floor(Math.random() * 250));
        }
        // Final post-wait cache re-check
        const readyAfterPoll = await loadReadyKnowledge(userId, doc.document_id, cacheKey);
        if (readyAfterPoll) return { knowledge: readyAfterPoll, cacheHit: true };
        return { knowledge: null, cacheHit: false, degraded: true };
      }

      // 4B. Lock ACQUIRED -> MANDATORY POST-LOCK CACHE RE-CHECK before calling AI!
      const recheckReady = await loadReadyKnowledge(userId, doc.document_id, cacheKey);
      if (recheckReady) {
        return { knowledge: recheckReady, cacheHit: true };
      }

      // Check intra-user identical-hash clone before calling AI (0 tokens!)
      const cloned = await tryCloneSameUserKnowledge(userId, doc, cacheKey, lockToken);
      if (cloned) {
        return { knowledge: cloned, cacheHit: true };
      }

      const existingCheckpoints = lockRows[0].window_checkpoints || {};

      try {
        const understood = await understanding.understandDocument({
          userId,
          doc,
          existingCheckpoints,
          modelTier,
          onWindowsPlanned: async ({ totalWindows }) => {
            await db.query(
              `UPDATE document_knowledge
                  SET stats = COALESCE(stats, '{}'::jsonb) || jsonb_build_object('total_windows', $3::int)
                WHERE document_id = $1 AND lock_token = $2`,
              [doc.document_id, lockToken, totalWindows],
            );
          },
          onWindowComplete: async (batchPatch) => {
            // Persist succeeded window checkpoints + renew lock TTL heartbeat (fenced by lock_token)
            await db.query(
              `UPDATE document_knowledge
                  SET window_checkpoints = COALESCE(window_checkpoints, '{}'::jsonb) || $3::jsonb,
                      lock_expires_at = now() + ($4 * interval '1 second')
                WHERE document_id = $1 AND lock_token = $2`,
              [doc.document_id, lockToken, JSON.stringify(batchPatch), LOCK_TTL_SECONDS],
            );
          },
        });

        const committed = await commitKnowledge(userId, doc.document_id, lockToken, understood);
        if (committed) return { knowledge: committed, cacheHit: false };

        // Fencing rejected our write because another worker already finished; re-check cache!
        const winner = await loadReadyKnowledge(userId, doc.document_id, cacheKey);
        return { knowledge: winner, cacheHit: Boolean(winner) };
      } catch (err) {
        const attempt = lockRows[0].attempt_count || 1;
        const backoffSec = Math.min(160, 10 * Math.pow(2, attempt - 1));
        const patchCheckpoints = err.partialCheckpoints || existingCheckpoints;
        await db.query(
          `UPDATE document_knowledge
              SET status = 'failed',
                  lock_token = NULL,
                  lock_expires_at = NULL,
                  last_error = $3,
                  next_retry_at = now() + ($4 * interval '1 second'),
                  window_checkpoints = $5::jsonb
            WHERE document_id = $1 AND lock_token = $2`,
          [
            doc.document_id,
            lockToken,
            String(err.message || 'Understanding failed').slice(0, 1000),
            backoffSec,
            JSON.stringify(patchCheckpoints || {}),
          ],
        ).catch(() => {});
        return { knowledge: null, cacheHit: false, degraded: true, error: err };
      }
    })();

    inFlight.set(flightKey, runner);
    try {
      return await runner;
    } finally {
      if (inFlight.get(flightKey) === runner) {
        inFlight.delete(flightKey);
      }
    }
  }

  async function ensureKnowledgeForDocuments(userId, docs, opts = {}) {
    const results = [];
    for (const doc of docs) {
      if (!doc.chunks || !doc.chunks.length) {
        results.push({ doc, knowledge: null, cacheHit: false, degraded: true });
        continue;
      }
      const res = await ensureDocumentKnowledge(userId, doc, opts);
      results.push({ doc, ...res });
    }
    return results;
  }

  async function resetFailedForRetry(userId, documentId) {
    await db.query(
      `UPDATE document_knowledge
          SET attempt_count = 0,
              next_retry_at = NULL,
              last_error = NULL
        WHERE document_id = $1 AND user_id = $2 AND status = 'failed'`,
      [documentId, userId],
    );
  }

  return {
    computeKnowledgeCacheKey,
    computeKnowledgeProgress,
    loadReadyKnowledge,
    ensureDocumentKnowledge,
    ensureKnowledgeForDocuments,
    resetFailedForRetry,
    cleanupStaleLocks,
  };
}

module.exports = {
  createKnowledgeService,
  computeKnowledgeCacheKey,
  computeKnowledgeProgress,
  LOCK_TTL_SECONDS,
  MAX_RETRY_ATTEMPTS,
};
