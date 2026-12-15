const Provider = require('../models/Provider');
const { CATALOG, PROVIDER_IDS } = require('./catalog');
const { decrypt } = require('../utils/crypto');

// Every catalog provider merged with its saved settings, in priority order.
const listAllProviders = async () => {
  const docs = await Provider.find({});
  const byId = new Map(docs.map((d) => [d.providerId, d]));
  return PROVIDER_IDS
    .map((id, index) => {
      const doc = byId.get(id);
      return {
        ...CATALOG[id],
        doc,
        hasKey: !!doc?.apiKeyEnc,
        keyLast4: doc?.keyLast4 || '',
        model: doc?.model || '',
        enabled: !!doc?.enabled,
        priority: doc ? doc.priority : index + 1,
      };
    })
    .sort((a, b) => a.priority - b.priority);
};

// Enabled providers that have a key, ready to call, best first.
const usableProviders = async ({ needsAudio = false } = {}) => {
  const all = await listAllProviders();
  return all
    .filter((p) => p.enabled && p.hasKey)
    .filter((p) => !needsAudio || p.audio !== 'none')
    .map((p) => ({
      provider: CATALOG[p.id],
      apiKey: decrypt(p.doc.apiKeyEnc),
      model: p.model || CATALOG[p.id].defaultModel,
    }));
};

const publicView = (p) => ({
  id: p.id,
  label: p.label,
  audio: p.audio,
  keyUrl: p.keyUrl,
  defaultModel: p.defaultModel,
  hasKey: p.hasKey,
  keyLast4: p.keyLast4,
  model: p.model,
  enabled: p.enabled,
  priority: p.priority,
});

module.exports = { listAllProviders, usableProviders, publicView };
