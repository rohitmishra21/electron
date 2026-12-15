const bcrypt = require('bcryptjs');
const config = require('./config');
const User = require('./models/User');

// Creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD, only if there is
// no admin yet. Changing those values later does NOT change an existing admin.
const ensureAdmin = async () => {
  if (await User.exists({ role: 'admin' })) return;

  if (!config.adminEmail || config.adminPassword.length < 6) {
    console.warn('[seed] No admin exists. Set ADMIN_EMAIL and ADMIN_PASSWORD (6+ chars) in server/.env and restart.');
    return;
  }

  await User.create({
    name: 'Admin',
    email: config.adminEmail,
    role: 'admin',
    passwordHash: await bcrypt.hash(config.adminPassword, 10),
  });
  console.log(`[seed] Created admin ${config.adminEmail}`);
};

module.exports = { ensureAdmin };
