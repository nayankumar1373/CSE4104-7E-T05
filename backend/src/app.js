'use strict';
const crypto = require('node:crypto');
const { Router } = require('./core/router');
const { AppError } = require('./core/errors');
const { ok, readJson, securityHeaders, cors, write } = require('./core/http');
const { authenticate, requireRole } = require('./middleware/auth');
const { rateLimit } = require('./middleware/rateLimit');
const { createShared } = require('./modules/shared');
const { createAIProvider } = require('./services/ai/provider');
const { createExtractor } = require('./services/extractor');
const { createMaterialService } = require('./services/ai/material.service');
const { createContentUnderstandingService } = require('./services/ai/understanding.service');
const { createKnowledgeService } = require('./services/ai/knowledge.service');
const { createMasteryService } = require('./services/ai/mastery.service');
const { createRetrievalService } = require('./services/ai/retrieval.service');
const { createQualityValidationService } = require('./services/ai/validation.service');
const { createFlashcardGenerationService } = require('./services/ai/features/flashcards.service');
const { createQuizGenerationService } = require('./services/ai/features/quizzes.service');
const { createNotesGenerationService } = require('./services/ai/features/notes.service');
const { createChatService } = require('./services/ai/features/chat.service');

const UPLOAD_MAX_BODY_BYTES = 36 * 1024 * 1024; // allows up to 25 MB PDFs as base64

const MODULES = [
  require('./modules/auth/routes'),
  require('./modules/profile/routes'),
  require('./modules/dashboard/routes'),
  require('./modules/documents/routes'),
  require('./modules/flashcards/routes'),
  require('./modules/quizzes/routes'),
  require('./modules/notes/routes'),
  require('./modules/chat/routes'),
  require('./modules/ai/routes'),
  require('./modules/plans/routes'),
  require('./modules/admin/routes'),
];

/** Turns any thrown value into { status, body, headers } without leaking internals. */
function errorResult(err, requestId, log) {
  const wrap = (status, code, message, details, headers) => ({
    status,
    headers,
    body: { error: { code, message, ...(details ? { details } : {}), request_id: requestId } },
  });
  if (err instanceof AppError) return wrap(err.status, err.code, err.message, err.details, err.headers);

  // PostgreSQL errors (SQLSTATE codes)
  switch (err && err.code) {
    case '23505': return wrap(409, 'CONFLICT', 'This record already exists');
    case '23503': case '23001': return wrap(409, 'REFERENCE_ERROR', 'A related record does not exist or is still in use');
    case '23502': case '23514': case '22001': case '22003': case '22007': case '22P02': case '22023':
      return wrap(422, 'INVALID_DATA', 'The data was rejected by the database rules');
    case '57014': return wrap(503, 'DATABASE_TIMEOUT', 'The database took too long to answer. Try again');
    case '57P01': case 'ECONNREFUSED': case 'ECONNRESET': case 'ETIMEDOUT': case '08006': case '08001': case '53300':
      log(`[db] unavailable: ${err.message}`);
      return wrap(503, 'DATABASE_UNAVAILABLE', 'The service is temporarily unavailable. Try again later');
    default:
  }
  log(`[error] ${requestId}`, err);
  return wrap(500, 'INTERNAL_ERROR', 'Something went wrong on the server');
}

/**
 * Builds the HTTP request handler.
 * Request flow: security headers -> CORS -> JSON body -> router -> middleware -> handler -> JSON response.
 * Every error is caught here, so one bad request can never stop the server.
 */
function createApp({ config, db, logger = console, fetchImpl, extractor }) {
  const router = new Router();
  const shared = createShared({ db });
  const resolvedFetch = fetchImpl || globalThis.fetch;
  const ai = createAIProvider({ config, db, fetchImpl: resolvedFetch });
  const docExtractor = extractor || createExtractor({ fetchImpl: resolvedFetch });
  const autoExtractLinks = !config.isTest || Boolean(extractor || fetchImpl);

  // Shared AI Learning Architecture services
  const material = createMaterialService({ db, extractor: docExtractor, autoExtractLinks });
  const understanding = createContentUnderstandingService({ ai });
  const knowledge = createKnowledgeService({ db, ai, understanding });
  const mastery = createMasteryService({ db });
  const retrieval = createRetrievalService({ db, mastery });
  const validation = createQualityValidationService({ ai, config });
  const aiFeatures = {
    flashcards: createFlashcardGenerationService({ db, shared, ai, material, knowledge, retrieval, validation }),
    quizzes: createQuizGenerationService({ db, shared, ai, material, knowledge, retrieval, validation }),
    notes: createNotesGenerationService({ db, shared, ai, material, knowledge, retrieval, validation }),
    chat: createChatService({ db, shared, ai, material, knowledge, retrieval, validation }),
  };

  if (!config.isTest) {
    void knowledge.cleanupStaleLocks();
  }

  const auth = authenticate({ db, config });
  const admin = requireRole('admin');
  const student = requireRole('student');
  const authLimiter = rateLimit({ windowMs: config.authRateLimitWindowMs, max: config.authRateLimitMax, name: 'auth' });
  const deps = {
    router, db, config, shared, ai, extractor: docExtractor, autoExtractLinks,
    material, understanding, knowledge, mastery, retrieval, validation, aiFeatures,
    auth, admin, student, authLimiter,
  };

  router.get('/api/health', async () => {
    let database = 'up';
    try { await db.ping(); } catch { database = 'down'; }
    return { status: database === 'up' ? 200 : 503, body: { status: database === 'up' ? 'ok' : 'degraded', database, uptime_s: Math.round(process.uptime()), version: '0.6.0' } };
  });
  router.get('/', async () => ok({ name: 'EduNexa AI API', version: '0.6.0', docs: '/api/health' }));
  for (const register of MODULES) register(router, deps);

  async function handler(req, res) {
    const started = process.hrtime.bigint();
    const requestId = crypto.randomUUID();
    securityHeaders(res);
    cors(req, res, config.corsOrigins);
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { url = new URL('http://localhost/'); }
    const forwarded = config.trustProxy ? String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
    const ctx = {
      req, res, requestId,
      method: req.method,
      path: url.pathname.length > 1 ? url.pathname.replace(/\/+$/, '') : url.pathname,
      query: Object.fromEntries(url.searchParams),
      params: {}, body: {}, user: null,
      ip: forwarded || req.socket.remoteAddress || 'unknown',
    };
    let result;
    try {
      if (req.method === 'OPTIONS') {
        result = { status: 204 };
      } else {
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
          const maxBytes = req.method === 'POST' && ctx.path === '/api/documents/upload'
            ? UPLOAD_MAX_BODY_BYTES
            : undefined;
          ctx.body = await readJson(req, maxBytes);
        }
        result = await router.dispatch(ctx);
      }
    } catch (err) {
      result = errorResult(err, requestId, (...args) => logger.error(...args));
    }
    try {
      write(res, result, requestId);
    } catch (err) {
      logger.error('[http] could not write response', err);
      res.destroy();
    }
    if (config.logRequests) {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      logger.log(`${req.method} ${ctx.path} ${result.status} ${ms.toFixed(0)}ms`);
    }
  }

  return { handler, router, shared, knowledge, mastery, material, retrieval, validation };
}

module.exports = { createApp };
