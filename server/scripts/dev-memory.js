// Runs the API against a temporary in-memory MongoDB, for trying things out
// when MongoDB is not installed. ALL DATA IS LOST when this process stops.
const { MongoMemoryServer } = require('mongodb-memory-server');

(async () => {
  const mongo = await MongoMemoryServer.create();
  console.log('[dev-memory] Temporary MongoDB started (data is lost on exit)');
  const { start } = require('../src/index');
  await start(mongo.getUri('interview_practice'));

  const stop = async () => { await mongo.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
})().catch((err) => {
  console.error('[dev-memory] Failed:', err.message);
  process.exit(1);
});
