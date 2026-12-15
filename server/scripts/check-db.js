// Checks that MONGO_URI in server/.env works, without printing it.
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');

const uri = process.env.MONGO_URI || '';
if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
  console.log('MONGO_URI is not set yet (it must start with mongodb+srv:// or mongodb://).');
  process.exit(1);
}
const host = uri.replace(/^mongodb(\+srv)?:\/\/([^@]*@)?/, '').split(/[/?]/)[0];
mongoose.connect(uri, { dbName: process.env.MONGO_DB || 'interview_practice', serverSelectionTimeoutMS: 15000 })
  .then(async () => {
    await mongoose.connection.db.admin().ping();
    console.log(`OK: connected to ${host}, database "${mongoose.connection.name}"`);
    await mongoose.disconnect();
  })
  .catch((err) => {
    console.log(`FAILED (${host}): ${err.message}`);
    process.exit(1);
  });
