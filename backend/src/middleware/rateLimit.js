'use strict';
const { E } = require('../core/errors');

/**
 * Fixed-window rate limiter kept in memory (one server process).
 * Protects login / register / reset endpoints from brute-force attempts.
 * For several server instances use a shared store (Redis) later.
 */
function rateLimit({ windowMs, max, name }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, windowMs);
  timer.unref();

  const middleware = (ctx) => {
    const key = `${name}:${ctx.ip}`;
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retry = Math.ceil((entry.resetAt - now) / 1000);
      const err = E.tooMany('RATE_LIMITED', `Too many requests. Try again in ${retry} seconds`);
      err.headers = { 'Retry-After': String(retry) };
      throw err;
    }
  };
  middleware.reset = () => hits.clear();
  return middleware;
}

module.exports = { rateLimit };
