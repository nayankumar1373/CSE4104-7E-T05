'use strict';
const { E } = require('./errors');

const MAX_BODY_BYTES = 1024 * 1024; // 1 MB of JSON is enough for every endpoint

// Result helpers: route handlers return one of these.
const ok = (body, headers) => ({ status: 200, body, headers });
const created = (body, headers) => ({ status: 201, body, headers });
const noContent = () => ({ status: 204 });
const text = (body, headers) => ({ status: 200, text: body, headers });

/** Reads and parses a JSON body. Empty body -> {}. */
function readJson(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        const limitMb = Math.max(1, Math.round(maxBytes / (1024 * 1024)));
        reject(E.tooLarge('PAYLOAD_TOO_LARGE', `Request body is larger than ${limitMb} MB`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (size === 0) return resolve({});
      const type = req.headers['content-type'] || '';
      if (!type.toLowerCase().includes('application/json')) {
        return reject(E.badRequest('UNSUPPORTED_MEDIA_TYPE', 'Content-Type must be application/json'));
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(E.badRequest('INVALID_JSON', 'The request body is not valid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
}

function cors(req, res, allowedOrigins) {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

function write(res, result, requestId) {
  res.setHeader('X-Request-Id', requestId);
  if (result.headers) for (const [k, v] of Object.entries(result.headers)) res.setHeader(k, v);
  if (result.status === 204) {
    res.statusCode = 204;
    return res.end();
  }
  if (result.text !== undefined) {
    res.statusCode = result.status;
    if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end(result.text);
  }
  const payload = JSON.stringify(result.body ?? {});
  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(payload));
  return res.end(payload);
}

module.exports = { ok, created, noContent, text, readJson, securityHeaders, cors, write };
