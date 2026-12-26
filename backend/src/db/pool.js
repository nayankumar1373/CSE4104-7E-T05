'use strict';
const { Pool, types } = require('pg');

// COUNT(*) returns bigint (type 20). Our counts are small, so return numbers.
types.setTypeParser(20, (value) => Number.parseInt(value, 10));

/**
 * Creates the database helper used by every service.
 *   db.query(text, params)      -> { rows, rowCount }
 *   db.transaction(async (q) => { ... q(text, params) ... })
 * All SQL uses $1, $2 ... placeholders (never string concatenation), which
 * prevents SQL injection.
 */
function createDb(config) {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    ssl: config.databaseSsl ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
  });
  // An error on an idle client must not crash the process.
  pool.on('error', (err) => console.error('[db] idle client error:', err.message));

  const query = (text, params = []) => pool.query(text, params);

  async function transaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work((text, params = []) => client.query(text, params));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* connection already broken */ }
      throw err;
    } finally {
      client.release();
    }
  }

  const ping = async () => (await pool.query('SELECT 1 AS ok')).rows[0].ok === 1;
  const close = () => pool.end();

  return { query, transaction, ping, close };
}

module.exports = { createDb };
