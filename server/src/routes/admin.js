const express = require('express');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const User = require('../models/User');
const Provider = require('../models/Provider');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');
const { CATALOG, classifyModel } = require('../ai/catalog');
const { listAllProviders, publicView } = require('../ai/providerStore');
const { listModels } = require('../ai/client');
const { encrypt, decrypt } = require('../utils/crypto');

const router = express.Router();
router.use(requireAuth, requireAdmin);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 6;

const findUser = async (id) => (mongoose.isValidObjectId(id) ? User.findById(id) : null);

// ---------------------------------------------------------------- users

router.get('/users', asyncHandler(async (_req, res) => {
  const users = await User.find({}).sort({ createdAt: -1 });
  res.json({ users: users.map((u) => u.toSafeJSON()) });
}));

router.post('/users', asyncHandler(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const role = req.body?.role === 'admin' ? 'admin' : 'user';

  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email.' });
  if (password.length < MIN_PASSWORD) return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD} characters.` });
  if (await User.exists({ email })) return res.status(409).json({ error: 'A user with this email already exists.' });

  const user = await User.create({ name, email, role, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json({ user: user.toSafeJSON() });
}));

// PATCH /users/:id  { name?, isActive?, password?, role? }
router.patch('/users/:id', asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });

  const isSelf = user._id.equals(req.user._id);
  const { name, isActive, password, role } = req.body || {};

  if (typeof name === 'string') user.name = name.trim();

  if (typeof isActive === 'boolean') {
    if (isSelf && !isActive) return res.status(400).json({ error: 'You cannot disable your own account.' });
    user.isActive = isActive;
  }

  if (role === 'admin' || role === 'user') {
    if (isSelf && role !== 'admin') return res.status(400).json({ error: 'You cannot remove your own admin role.' });
    user.role = role;
  }

  if (password !== undefined && password !== '') {
    if (String(password).length < MIN_PASSWORD) return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD} characters.` });
    user.passwordHash = await bcrypt.hash(String(password), 10);
    user.tokenVersion += 1; // log out every existing session of this user
  }

  await user.save();
  res.json({ user: user.toSafeJSON() });
}));

router.delete('/users/:id', asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (user._id.equals(req.user._id)) return res.status(400).json({ error: 'You cannot delete your own account.' });
  await user.deleteOne();
  res.json({ ok: true });
}));

// ------------------------------------------------------------ providers

router.get('/providers', asyncHandler(async (_req, res) => {
  const providers = await listAllProviders();
  res.json({ providers: providers.map(publicView) });
}));

// PUT /providers/:id  { apiKey?, model?, enabled?, priority? }
// apiKey: a new key replaces the old one, "" removes it, omitted keeps it.
router.put('/providers/:id', asyncHandler(async (req, res) => {
  const catalog = CATALOG[req.params.id];
  if (!catalog) return res.status(404).json({ error: 'Unknown provider.' });

  const existing = (await listAllProviders()).find((p) => p.id === catalog.id);
  const doc = existing.doc || new Provider({ providerId: catalog.id, priority: existing.priority });
  const { apiKey, model, enabled, priority } = req.body || {};

  if (typeof apiKey === 'string') {
    const key = apiKey.trim();
    doc.apiKeyEnc = key ? encrypt(key) : '';
    doc.keyLast4 = key ? key.slice(-4) : '';
    if (!key) doc.enabled = false;
  }
  if (typeof model === 'string') {
    const kind = classifyModel(model).kind;
    if (model.trim() && kind !== 'chat') {
      return res.status(400).json({ error: `"${model}" is a ${kind.toUpperCase()} model and cannot answer questions. Pick a Chat model.` });
    }
    doc.model = model.trim();
  }
  if (typeof priority === 'number' && Number.isFinite(priority)) doc.priority = Math.round(priority);
  if (typeof enabled === 'boolean') {
    if (enabled && !doc.apiKeyEnc) return res.status(400).json({ error: 'Add an API key before enabling this provider.' });
    doc.enabled = enabled;
  }

  await doc.save();
  const updated = (await listAllProviders()).find((p) => p.id === catalog.id);
  res.json({ provider: publicView(updated) });
}));

// GET /providers/:id/models -- live model list; also proves the key works
router.get('/providers/:id/models', asyncHandler(async (req, res) => {
  const catalog = CATALOG[req.params.id];
  if (!catalog) return res.status(404).json({ error: 'Unknown provider.' });

  const doc = await Provider.findOne({ providerId: catalog.id });
  if (!doc?.apiKeyEnc) return res.status(400).json({ error: 'No API key saved for this provider.' });

  try {
    const models = await listModels(catalog, decrypt(doc.apiKeyEnc));
    res.json({ models });
  } catch (err) {
    res.status(502).json({ error: `${catalog.label}: ${err.message}` });
  }
}));

module.exports = router;
