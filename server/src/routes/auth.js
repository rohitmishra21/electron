const express = require('express');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { signToken, requireAuth } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');

const router = express.Router();

// POST /api/auth/login  { email, password }
router.post('/login', asyncHandler(async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

  const user = await User.findOne({ email });
  const ok = user ? await bcrypt.compare(password, user.passwordHash) : false;
  if (!ok) return res.status(401).json({ error: 'Wrong email or password.', code: 'BAD_LOGIN' });
  if (!user.isActive) {
    return res.status(403).json({ error: 'Your access has been disabled by the admin.', code: 'DISABLED' });
  }

  user.lastLoginAt = new Date();
  await user.save();
  return res.json({ token: signToken(user), user: user.toSafeJSON() });
}));

// GET /api/auth/me  -- the Electron app polls this to notice when it is disabled
router.get('/me', requireAuth, (req, res) => res.json({ user: req.user.toSafeJSON() }));

module.exports = router;
