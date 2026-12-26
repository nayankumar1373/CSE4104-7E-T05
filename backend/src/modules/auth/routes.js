'use strict';
const crypto = require('node:crypto');
const { ok, created } = require('../../core/http');
const { E } = require('../../core/errors');
const { parse } = require('../../core/validate');
const { hashPassword, verifyPassword, verifyDummy } = require('../../utils/password');
const jwt = require('../../utils/jwt');
const { publicUser, USER_COLUMNS } = require('../shared');
const S = require('./schemas');

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

module.exports = function authRoutes(router, { db, config, shared, auth, authLimiter }) {
  const issueToken = (user, tokenVersion) =>
    jwt.sign({ sub: user.user_id, role: user.role, tv: tokenVersion }, config.jwtSecret, config.jwtExpiresIn);

  const session = (user, tokenVersion) => ({
    token: issueToken(user, tokenVersion),
    token_type: 'Bearer',
    expires_in: config.jwtExpiresIn,
    user: publicUser(user),
  });

  // POST /api/auth/register  (UC-01, FR-01, FR-03)
  router.post('/api/auth/register', authLimiter, async (ctx) => {
    const input = parse(S.register, ctx.body);
    const exists = await db.query('SELECT 1 FROM users WHERE lower(email) = $1', [input.email]);
    if (exists.rowCount) throw E.conflict('EMAIL_ALREADY_REGISTERED', 'An account with this email already exists');
    const passwordHash = await hashPassword(input.password);
    let user;
    try {
      user = await db.transaction(async (q) => {
        const { rows } = await q(
          `INSERT INTO users (email, full_name, password_hash) VALUES ($1, $2, $3)
           RETURNING ${USER_COLUMNS}`,
          [input.email, input.name, passwordHash],
        );
        await q(
          `INSERT INTO subscriptions (user_id, plan_id)
           SELECT $1::uuid, plan_id FROM plans WHERE name = 'Free'`,
          [rows[0].user_id],
        );
        await shared.logActivity(q, rows[0].user_id, 'register', rows[0].user_id);
        return rows[0];
      });
    } catch (err) {
      // two people registering the same email at the same moment
      if (err.code === '23505') throw E.conflict('EMAIL_ALREADY_REGISTERED', 'An account with this email already exists');
      throw err;
    }
    return created(session(user, 0));
  });

  // POST /api/auth/login  (UC-02, FR-04)
  router.post('/api/auth/login', authLimiter, async (ctx) => {
    const input = parse(S.login, ctx.body);
    const { rows } = await db.query(
      `SELECT ${USER_COLUMNS}, password_hash, token_version FROM users WHERE lower(email) = $1`,
      [input.email],
    );
    const user = rows[0];
    const invalid = () => E.unauthorized('INVALID_CREDENTIALS', 'Email or password is incorrect');
    if (!user) {
      await verifyDummy(input.password);
      throw invalid();
    }
    if (!user.password_hash || !(await verifyPassword(input.password, user.password_hash))) throw invalid();
    if (user.status !== 'active') throw E.forbidden('ACCOUNT_SUSPENDED', 'This account is suspended. Contact the administrator');
    await db.query('UPDATE users SET last_login_at = now() WHERE user_id = $1', [user.user_id]);
    await shared.logActivity(db.query, user.user_id, 'login', user.user_id);
    return ok(session(user, user.token_version));
  });

  // GET /api/auth/google  (FR-02) - planned for Week 09 (feature completion)
  router.get('/api/auth/google', () => {
    throw E.notImplemented('Google sign-in will be added in Week 09 (OAuth through the identity provider)');
  });

  // POST /api/auth/logout  (FR-05) - revokes every token issued before now
  router.post('/api/auth/logout', auth, async (ctx) => {
    await db.query('UPDATE users SET token_version = token_version + 1 WHERE user_id = $1', [ctx.user.id]);
    return ok({ message: 'Logged out successfully' });
  });

  // POST /api/auth/forgot-password  (FR-06) - same reply for any email
  router.post('/api/auth/forgot-password', authLimiter, async (ctx) => {
    const { email } = parse(S.forgot, ctx.body);
    const token = crypto.randomBytes(32).toString('hex');
    const { rowCount } = await db.query(
      `UPDATE users SET reset_token_hash = $1, reset_token_expires_at = now() + interval '30 minutes'
        WHERE lower(email) = $2 AND auth_provider = 'email' AND status = 'active' AND role = 'student'`,
      [sha256(token), email],
    );
    const body = { message: 'If this email is registered, a password reset link has been sent.' };
    if (rowCount) {
      // E-mail delivery is added in Week 09. Until then the link is printed in the server log (development only).
      if (!config.isProduction && !config.isTest) console.log(`[reset-link] ${config.frontendUrl}/reset-password?token=${token}`);
      if (config.exposeResetToken) body.reset_token = token;
    }
    return ok(body);
  });

  // POST /api/auth/reset-password
  router.post('/api/auth/reset-password', authLimiter, async (ctx) => {
    const input = parse(S.reset, ctx.body);
    const passwordHash = await hashPassword(input.new_password);
    // One statement: checks the token and its expiry, changes the password, makes the token single-use
    // and revokes all old sessions.
    const { rowCount } = await db.query(
      `UPDATE users
          SET password_hash = $1, reset_token_hash = NULL, reset_token_expires_at = NULL,
              token_version = token_version + 1
        WHERE reset_token_hash = $2 AND reset_token_expires_at > now()`,
      [passwordHash, sha256(input.token)],
    );
    if (!rowCount) throw E.badRequest('INVALID_OR_EXPIRED_TOKEN', 'The reset link is invalid or has expired');
    return ok({ message: 'Password updated. Please log in with your new password.' });
  });

  // POST /api/auth/change-password
  router.post('/api/auth/change-password', auth, authLimiter, async (ctx) => {
    const input = parse(S.changePassword, ctx.body);
    const { rows } = await db.query('SELECT password_hash FROM users WHERE user_id = $1', [ctx.user.id]);
    if (!rows[0].password_hash || !(await verifyPassword(input.current_password, rows[0].password_hash))) {
      throw E.unauthorized('INVALID_CREDENTIALS', 'Current password is incorrect');
    }
    const passwordHash = await hashPassword(input.new_password);
    const updated = await db.query(
      `UPDATE users SET password_hash = $1, token_version = token_version + 1
        WHERE user_id = $2 RETURNING ${USER_COLUMNS}, token_version`,
      [passwordHash, ctx.user.id],
    );
    // the current device stays logged in with a new token
    return ok({ message: 'Password changed', ...session(updated.rows[0], updated.rows[0].token_version) });
  });
};
