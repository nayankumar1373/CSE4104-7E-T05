'use strict';
// Reads and validates environment variables once, at start-up.
// Fail fast: the server refuses to start with a missing or weak secret.

function int(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n)) throw new Error(`Environment variable ${name} must be a number`);
  return n;
}

function load() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const config = {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    isTest: nodeEnv === 'test',
    port: int('PORT', 4000),
    databaseUrl: process.env.DATABASE_URL,
    databaseSsl: process.env.DATABASE_SSL === 'true',
    jwtSecret: process.env.JWT_SECRET,
    jwtExpiresIn: int('JWT_EXPIRES_IN_SECONDS', 86400),
    corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',').map((s) => s.trim()).filter(Boolean),
    paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || '',
    paymentSandbox: process.env.PAYMENT_SANDBOX !== undefined
      ? process.env.PAYMENT_SANDBOX === 'true'
      : nodeEnv === 'test',
    proPlanDays: int('PRO_PLAN_DAYS', 30),
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
    exposeResetToken: nodeEnv === 'test',
    authRateLimitMax: int('RATE_LIMIT_AUTH_MAX', 20),
    authRateLimitWindowMs: int('RATE_LIMIT_AUTH_WINDOW_MS', 60_000),
    trustProxy: process.env.TRUST_PROXY === 'true',
    logRequests: nodeEnv !== 'test',
    openrouterApiKey: (process.env.OPENROUTER_API_KEY || '').trim(),
    openrouterModel: (process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini').trim(),
    openrouterModelFast: (process.env.OPENROUTER_MODEL_FAST || '').trim(),
    openrouterModelBalanced: (process.env.OPENROUTER_MODEL_BALANCED || '').trim(),
    openrouterModelStrong: (process.env.OPENROUTER_MODEL_STRONG || '').trim(),
    openrouterFallbackModel: (process.env.OPENROUTER_FALLBACK_MODEL || 'google/gemini-2.0-flash-001').trim(),
    openrouterSiteUrl: (process.env.OPENROUTER_SITE_URL || process.env.FRONTEND_URL || 'http://localhost:3000').trim(),
    openrouterAppName: (process.env.OPENROUTER_APP_NAME || 'EduNexa AI').trim(),
    openrouterTimeoutMs: int('OPENROUTER_TIMEOUT_MS', 60_000),
    autoExtractKnowledge: process.env.AUTO_EXTRACT_KNOWLEDGE !== undefined
      ? process.env.AUTO_EXTRACT_KNOWLEDGE === 'true'
      : nodeEnv !== 'test',
    aiEnableValidationRepair: process.env.AI_ENABLE_VALIDATION_REPAIR === 'true',
  };
  const problems = [];
  if (!config.databaseUrl) problems.push('DATABASE_URL is required');
  if (!config.jwtSecret) problems.push('JWT_SECRET is required');
  else if (config.jwtSecret.length < 32) problems.push('JWT_SECRET must be at least 32 characters');
  if (config.paymentWebhookSecret.length < 8) problems.push('PAYMENT_WEBHOOK_SECRET must be at least 8 characters');
  if (problems.length) throw new Error('Invalid configuration:\n - ' + problems.join('\n - '));
  return Object.freeze(config);
}

module.exports = { load };
