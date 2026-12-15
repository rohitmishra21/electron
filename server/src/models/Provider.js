const mongoose = require('mongoose');
const { PROVIDER_IDS } = require('../ai/catalog');

// One document per AI provider. The static facts (URLs, capabilities) live in
// ai/catalog.js; this holds only what the admin controls.
const providerSchema = new mongoose.Schema({
  providerId: { type: String, enum: PROVIDER_IDS, required: true, unique: true },
  apiKeyEnc: { type: String, default: '' },
  keyLast4: { type: String, default: '' },
  model: { type: String, default: '' },
  enabled: { type: Boolean, default: false },
  // Lower number = tried first. The next enabled provider is the fallback.
  priority: { type: Number, default: 0 },
}, { timestamps: true });

module.exports = mongoose.model('Provider', providerSchema);
