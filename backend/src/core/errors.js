'use strict';
// One error class for every expected failure. The error handler turns it
// into {"error": {"code", "message", "details"}} with the right HTTP status.

class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const E = {
  badRequest: (code, message, details) => new AppError(400, code, message, details),
  unauthorized: (code = 'UNAUTHORIZED', message = 'Authentication is required') => new AppError(401, code, message),
  forbidden: (code = 'FORBIDDEN', message = 'You do not have permission to do this') => new AppError(403, code, message),
  notFound: (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found`),
  conflict: (code, message) => new AppError(409, code, message),
  tooLarge: (code, message) => new AppError(413, code, message),
  validation: (details, message = 'The request data is not valid') => new AppError(422, 'VALIDATION_ERROR', message, details),
  tooMany: (code, message) => new AppError(429, code, message),
  notImplemented: (message) => new AppError(501, 'NOT_IMPLEMENTED', message),
  badGateway: (code = 'AI_UPSTREAM_ERROR', message = 'The AI provider could not complete the request') => new AppError(502, code, message),
  unavailable: (code = 'SERVICE_UNAVAILABLE', message = 'The service is temporarily unavailable') => new AppError(503, code, message),
};

module.exports = { AppError, E };
