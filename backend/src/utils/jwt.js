'use strict';
const crypto = require('node:crypto');
const { E } = require('../core/errors');

// Minimal JSON Web Token (RFC 7519) implementation, HS256 only.
// Token = base64url(header).base64url(payload).base64url(HMAC-SHA256 signature)
// Only HS256 is accepted when verifying, which blocks the "alg: none" attack.

const b64 = (input) => Buffer.from(input).toString('base64url');
const HEADER = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

function sign(payload, secret, expiresInSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds, jti: crypto.randomUUID() }));
  const signature = crypto.createHmac('sha256', secret).update(`${HEADER}.${body}`).digest('base64url');
  return `${HEADER}.${body}.${signature}`;
}

function verify(token, secret) {
  const invalid = () => E.unauthorized('INVALID_TOKEN', 'The access token is not valid');
  if (typeof token !== 'string') throw invalid();
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== HEADER) throw invalid();
  const expected = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  const given = Buffer.from(parts[2], 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) throw invalid();
  let payload;
  try {
    payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw invalid();
  }
  if (typeof payload.exp !== 'number' || payload.exp <= Math.floor(Date.now() / 1000)) {
    throw E.unauthorized('TOKEN_EXPIRED', 'The access token has expired. Please log in again');
  }
  return payload;
}

module.exports = { sign, verify };
