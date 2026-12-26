'use strict';
const { E } = require('../core/errors');
const jwt = require('../utils/jwt');

/**
 * authenticate(deps) -> middleware
 * 1. reads "Authorization: Bearer <token>"
 * 2. verifies the signature and expiry
 * 3. loads the user and checks: account exists, is active, and the token
 *    version still matches (logout / password change revokes old tokens)
 * Sets ctx.user = { id, role, email, fullName }
 */
function authenticate({ db, config }) {
  return async (ctx) => {
    const header = ctx.req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (!match) throw E.unauthorized('MISSING_TOKEN', 'Send the header "Authorization: Bearer <token>"');
    const payload = jwt.verify(match[1], config.jwtSecret);
    const { rows } = await db.query(
      'SELECT user_id, email, full_name, role, status, token_version FROM users WHERE user_id = $1',
      [payload.sub],
    );
    const user = rows[0];
    if (!user) throw E.unauthorized('INVALID_TOKEN', 'The account no longer exists');
    if (user.token_version !== payload.tv) throw E.unauthorized('TOKEN_REVOKED', 'This session has ended. Please log in again');
    if (user.status !== 'active') throw E.forbidden('ACCOUNT_SUSPENDED', 'This account is suspended');
    ctx.user = { id: user.user_id, role: user.role, email: user.email, fullName: user.full_name };
  };
}

/** requireRole('admin') / requireRole('student') -> middleware; must run after authenticate. */
function requireRole(...roles) {
  return (ctx) => {
    if (!ctx.user || !roles.includes(ctx.user.role)) {
      const msg = roles.length === 1 && roles[0] === 'admin'
        ? 'Only administrators can use this endpoint'
        : 'This endpoint is restricted to student accounts';
      throw E.forbidden('FORBIDDEN', msg);
    }
  };
}

module.exports = { authenticate, requireRole };
