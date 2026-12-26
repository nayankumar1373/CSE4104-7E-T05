'use strict';
const http = require('node:http');
const { load } = require('./config/env');
const { createDb } = require('./db/pool');
const { createApp } = require('./app');

async function main() {
  const config = load();
  const db = createDb(config);
  try {
    await db.ping();
  } catch (err) {
    console.error(`Cannot connect to the database: ${err.message}`);
    console.error('Check DATABASE_URL in backend/.env and that the schema is loaded (npm run db:schema).');
    process.exit(1);
  }
  const { handler } = createApp({ config, db });
  const server = http.createServer(handler);
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.listen(config.port, () => console.log(`EduNexa AI API listening on http://localhost:${server.address().port}`));

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => { await db.close(); process.exit(0); });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => console.error('[unhandledRejection]', reason));
  process.on('uncaughtException', (err) => { console.error('[uncaughtException]', err); process.exit(1); });
}

if (require.main === module) main();
module.exports = { main };
