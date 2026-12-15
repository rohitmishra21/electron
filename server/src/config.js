const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const fail = (message) => {
  console.error(`\n[config] ${message}\nSee server/.env.example.\n`);
  process.exit(1);
};

const config = {
  port: Number(process.env.PORT) || 5000,
  host: process.env.HOST || '127.0.0.1',
  mongoUri: process.env.MONGO_URI,
  // Used whatever database name the URI has (Atlas strings usually have none).
  mongoDbName: process.env.MONGO_DB || 'interview_practice',
  jwtSecret: process.env.JWT_SECRET,
  encryptionKey: process.env.ENCRYPTION_KEY,
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  jwtExpiresIn: '7d',
};

if (!config.mongoUri) fail('MONGO_URI is missing.');
if (!config.jwtSecret || config.jwtSecret.length < 32) fail('JWT_SECRET must be at least 32 characters.');
if (!/^[0-9a-fA-F]{64}$/.test(config.encryptionKey || '')) fail('ENCRYPTION_KEY must be exactly 64 hex characters.');

module.exports = config;
