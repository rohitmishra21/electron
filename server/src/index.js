const mongoose = require('mongoose');
const config = require('./config');
const { createApp } = require('./app');
const { ensureAdmin } = require('./seed');

const start = async (mongoUri = config.mongoUri) => {
  await mongoose.connect(mongoUri, { dbName: config.mongoDbName, serverSelectionTimeoutMS: 10000 });
  console.log(`[server] MongoDB connected (database: ${config.mongoDbName})`);
  await ensureAdmin();

  const app = createApp();
  return new Promise((resolve, reject) => {
    const server = app.listen(config.port, config.host, () => {
      console.log(`[server] API running at http://${config.host}:${config.port}`);
      resolve(server);
    });
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        reject(new Error(`Port ${config.port} is already in use. Another copy of the server is probably running; close it or change PORT in server/.env.`));
      } else {
        reject(err);
      }
    });
  });
};

if (require.main === module) {
  start().catch((err) => {
    console.error('[server] Failed to start:', err.message);
    process.exit(1);
  });
}

module.exports = { start };
