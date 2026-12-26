'use strict';
const { AppError, E } = require('./errors');

// A very small router. A route is: method + path pattern + middleware... + handler.
// Patterns use :name for parameters, e.g. /api/documents/:id
// Middleware and handlers receive one "ctx" object and may be async.
// Middleware returns nothing (or throws); the last function (handler) returns a result.

class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, ...fns) {
    if (fns.length === 0) throw new Error(`Route ${method} ${pattern} has no handler`);
    const names = [];
    const source = pattern.replace(/\/:([A-Za-z_]+)/g, (_, name) => {
      names.push(name);
      return '/([^/]+)';
    });
    this.routes.push({ method, pattern, names, regex: new RegExp(`^${source}/?$`), fns });
    return this;
  }

  get(p, ...f) { return this.add('GET', p, ...f); }
  post(p, ...f) { return this.add('POST', p, ...f); }
  put(p, ...f) { return this.add('PUT', p, ...f); }
  patch(p, ...f) { return this.add('PATCH', p, ...f); }
  delete(p, ...f) { return this.add('DELETE', p, ...f); }

  /** Runs the matching route and returns its result. Throws AppError (404/405) if none. */
  async dispatch(ctx) {
    const allowed = new Set();
    for (const route of this.routes) {
      const match = route.regex.exec(ctx.path);
      if (!match) continue;
      if (route.method !== ctx.method) {
        allowed.add(route.method);
        continue;
      }
      ctx.params = {};
      route.names.forEach((name, i) => {
        try {
          ctx.params[name] = decodeURIComponent(match[i + 1]);
        } catch {
          throw E.badRequest('INVALID_PATH', 'The URL contains an invalid encoded value');
        }
      });
      ctx.route = route.pattern;
      let result;
      for (const fn of route.fns) {
        result = await fn(ctx);
        if (result !== undefined) return result;
      }
      throw new Error(`Handler for ${route.method} ${route.pattern} returned nothing`);
    }
    if (allowed.size) {
      const err = new AppError(405, 'METHOD_NOT_ALLOWED', `Use one of: ${[...allowed].join(', ')}`);
      err.headers = { Allow: [...allowed].join(', ') };
      throw err;
    }
    throw new AppError(404, 'ROUTE_NOT_FOUND', `No route for ${ctx.method} ${ctx.path}`);
  }
}

module.exports = { Router };
