require('dotenv').config();

const parseOrigins = (raw) => {
  if (!raw) return ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:80', 'http://localhost'];
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
};

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5001,
  corsOrigins: parseOrigins(process.env.CORS_ORIGIN),
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    database: process.env.DB_NAME || 'EmployeHub',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || 'Isha1821',
    ssl: process.env.DB_SSL === 'true',
    connectionLimit: Number(process.env.DB_POOL_LIMIT) || 10,
  },
  autoInitDb: process.env.AUTO_INIT_DB === 'true',
  jwt: {
    secret: process.env.JWT_SECRET || 'dev-only-peoplehub-secret-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  },
};
