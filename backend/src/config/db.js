const mysql = require('mysql2/promise');
const config = require('./env');

const poolOptions = {
  host: config.db.host,
  port: config.db.port,
  database: config.db.database,
  user: config.db.user,
  password: config.db.password,
  waitForConnections: true,
  connectionLimit: config.db.connectionLimit,
  queueLimit: 0,
  dateStrings: ['DATE'],
  timezone: 'Z',
};

if (config.db.ssl) {
  poolOptions.ssl = { rejectUnauthorized: false };
}

const pool = mysql.createPool(poolOptions);

async function testConnection(retries = 10, delayMs = 2000) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const conn = await pool.getConnection();
      await conn.ping();
      conn.release();
      return true;
    } catch (err) {
      if (attempt === retries) {
        throw err;
      }
      console.warn(`[DB] Connection attempt ${attempt}/${retries} failed (${err.code || err.message}). Retrying in ${delayMs}ms...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return false;
}

module.exports = {
  pool,
  testConnection,
};
