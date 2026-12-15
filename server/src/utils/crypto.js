// Provider API keys are stored encrypted (AES-256-GCM), so a leaked database
// dump does not leak usable keys on its own.
const crypto = require('node:crypto');
const config = require('../config');

const KEY = Buffer.from(config.encryptionKey, 'hex');

const encrypt = (plain) => {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, data].map((b) => b.toString('base64')).join('.');
};

const decrypt = (stored) => {
  if (!stored) return '';
  const [iv, tag, data] = String(stored).split('.').map((s) => Buffer.from(s, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', KEY, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
};

module.exports = { encrypt, decrypt };
