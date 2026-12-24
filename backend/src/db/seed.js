const { testConnection, pool } = require('../config/db');
const { ensureSchema, seedIfEmpty } = require('./init');

async function run() {
  try {
    await testConnection(5, 1500);
    await ensureSchema();
    await seedIfEmpty();
    console.log('[DB Init] Database is ready.');
  } catch (err) {
    console.error('[DB Init] Failed:', err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
