const jwt = require('jsonwebtoken');
const config = require('../config');
const User = require('../models/User');

const signToken = (user) => jwt.sign(
  { sub: user._id.toString(), v: user.tokenVersion, role: user.role },
  config.jwtSecret,
  { expiresIn: config.jwtExpiresIn },
);

// Runs on EVERY protected request and re-reads the user from MongoDB, so when
// the admin switches someone off, their very next request is refused.
const requireAuth = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Please log in.', code: 'NO_TOKEN' });

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch {
      return res.status(401).json({ error: 'Your session expired. Please log in again.', code: 'BAD_TOKEN' });
    }

    const user = await User.findById(payload.sub);
    if (!user || user.tokenVersion !== payload.v) {
      return res.status(401).json({ error: 'Your session expired. Please log in again.', code: 'BAD_TOKEN' });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: 'Your access has been disabled by the admin.', code: 'DISABLED' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
};

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admins only.', code: 'NOT_ADMIN' });
  return next();
};

module.exports = { signToken, requireAuth, requireAdmin };
