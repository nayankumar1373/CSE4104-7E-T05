'use strict';
const http = require('node:http');
const { load } = require('../src/config/env');
const { createDb } = require('../src/db/pool');
const { createApp } = require('../src/app');
const { hashPassword } = require('../src/utils/password');
const jwt = require('../src/utils/jwt');

const silent = { log() {}, error() {} };
let passwordHash;

/** Starts the real application on a random port, connected to the TEST database. */
async function startApp({ fetchImpl, configOverrides } = {}) {
  const baseConfig = load();
  const config = configOverrides ? Object.freeze({ ...baseConfig, ...configOverrides }) : baseConfig;
  if (!/_test(\?|$)/.test(config.databaseUrl)) {
    throw new Error('Refusing to run: DATABASE_URL must point to a database whose name ends with _test');
  }
  const db = createDb(config);
  const { handler, shared } = createApp({ config, db, logger: silent, fetchImpl });
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function api(method, path, { token, body, headers = {}, rawBody, contentType = 'application/json' } = {}) {
    const init = { method, headers: { ...headers } };
    if (token) init.headers.Authorization = `Bearer ${token}`;
    if (body !== undefined || rawBody !== undefined) {
      init.headers['Content-Type'] = contentType;
      init.body = rawBody !== undefined ? rawBody : JSON.stringify(body);
    }
    const res = await fetch(base + path, init);
    const raw = await res.text();
    let json;
    try { json = raw ? JSON.parse(raw) : undefined; } catch { json = undefined; }
    return { status: res.status, headers: res.headers, body: json, text: raw };
  }

  async function reset() {
    await db.query('TRUNCATE users CASCADE');
    await db.query(`UPDATE plans SET daily_ai_limit = 10, max_file_mb = 10, price_bdt = 0, is_active = true WHERE name = 'Free'`);
    await db.query(`UPDATE plans SET daily_ai_limit = 100, max_file_mb = 25, price_bdt = 199, is_active = true WHERE name = 'Pro'`);
  }

  /** Creates a user directly in the database (fast) and returns a valid token. */
  async function makeUser({ email, name = 'Test Student', role = 'student', plan = 'Free' } = {}) {
    passwordHash = passwordHash || (await hashPassword('Passw0rd1'));
    const mail = email || `user${Math.random().toString(36).slice(2, 10)}@example.com`;
    const { rows } = await db.query(
      `INSERT INTO users (email, full_name, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING user_id, token_version`,
      [mail, name, role, passwordHash]);
    const id = rows[0].user_id;
    await db.query(
      `INSERT INTO subscriptions (user_id, plan_id, end_date)
       SELECT $1::uuid, plan_id, CASE WHEN name = 'Pro' THEN app_today() + 30 END FROM plans WHERE name = $2`, [id, plan]);
    const token = jwt.sign({ sub: id, role, tv: rows[0].token_version }, config.jwtSecret, 3600);
    return { id, email: mail, token, password: 'Passw0rd1' };
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  }

  return { config, db, shared, api, reset, makeUser, close, base };
}

module.exports = { startApp };
