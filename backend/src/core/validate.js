'use strict';
const { z } = require('zod');
const { E } = require('./errors');

/** Validates data with a zod schema. Returns the parsed data or throws a 422 AppError. */
function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (result.success) return result.data;
  const details = result.error.issues.map((issue) => ({
    field: issue.path.join('.') || '(body)',
    message: issue.message,
  }));
  throw E.validation(details);
}

const uuid = z.string().uuid();

/** Path parameter that must be a UUID, otherwise 400 INVALID_ID. */
function parseId(value, name = 'id') {
  if (!uuid.safeParse(value).success) {
    throw E.badRequest('INVALID_ID', `${name} must be a valid UUID`);
  }
  return value;
}

/** ?page=1&limit=20 -> { page, limit, offset } (limit 1..100) */
function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

function paged(rows, total, { page, limit }) {
  return { data: rows, pagination: { page, limit, total, pages: Math.ceil(total / limit) || 0 } };
}

/** Builds "col1 = $2, col2 = $3" from an object of already validated fields. */
function buildSet(fields, startIndex = 1) {
  const keys = Object.keys(fields).filter((k) => fields[k] !== undefined);
  return {
    clause: keys.map((k, i) => `${k} = $${startIndex + i}`).join(', '),
    values: keys.map((k) => fields[k]),
    count: keys.length,
  };
}

module.exports = { z, parse, parseId, parsePagination, paged, buildSet };
