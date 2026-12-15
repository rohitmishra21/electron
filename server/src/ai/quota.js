// Quota parsing, ported from the copilot's quota.js. Same rules for every
// provider; the server reads the headers and sends the copilot the result.

// Quota / usage reporting.
//
// The data is already coming back with every request -- we simply were not
// reading it. Nothing here costs an extra API call except OpenRouter, which
// needs one cheap lookup because credits are not in the response headers.
//
// What each provider can actually tell us:
//   groq       exact remaining tokens + requests + reset time, in response headers
//   cerebras   same OpenAI-style headers (not all deployments send them)
//   openrouter credits used vs limit, via GET /api/v1/key
//   gemini     NO remaining-quota endpoint exists; we count our own usage from
//              usageMetadata instead, so the user at least sees consumption

// ---------- formatting ----------

// 6000000 -> "6M", 1234567 -> "1.23M", 12400 -> "12.4K", 842 -> "842"
const compactNumber = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '?';
  const abs = Math.abs(n);
  if (abs >= 1e9) return (n / 1e9).toFixed(abs >= 1e10 ? 0 : 2).replace(/\.00$/, '') + 'B';
  if (abs >= 1e6) return (n / 1e6).toFixed(abs >= 1e7 ? 0 : 2).replace(/\.00$/, '') + 'M';
  if (abs >= 1e4) return (n / 1e3).toFixed(abs >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return n.toLocaleString();
};

// Groq sends durations like "7.66s", "2m59.56s", "1h2m3s".
const parseDuration = (text) => {
  if (!text) return null;
  const match = String(text).match(/(?:(\d+(?:\.\d+)?)h)?(?:(\d+(?:\.\d+)?)m)?(?:(\d+(?:\.\d+)?)s)?/);
  if (!match) return null;
  const [, h, m, s] = match;
  const seconds = (Number(h) || 0) * 3600 + (Number(m) || 0) * 60 + (Number(s) || 0);
  return seconds > 0 ? seconds : null;
};

// 185 -> "3m 5s", 45 -> "45s", 3700 -> "1h 1m"
const formatDuration = (seconds) => {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  if (total < 3600) {
    const m = Math.floor(total / 60);
    const s = total % 60;
    return s ? `${m}m ${s}s` : `${m}m`;
  }
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  return m ? `${h}h ${m}m` : `${h}h`;
};

// ---------- header parsing (Groq / Cerebras / any OpenAI-compatible) ----------

// Headers arrive two ways: a real Headers instance (plain browser fetch) or a
// lowercase plain object (serialised across IPC from the main process, which
// is the normal path now). Normalise so neither silently reads as empty.
const headerValue = (headers, name) => {
  if (!headers) return null;
  if (typeof headers.get === 'function') return headers.get(name);

  const wanted = String(name).toLowerCase();
  const direct = headers[wanted];
  if (direct !== undefined) return direct;

  // Case-insensitive sweep. HTTP header names are case-insensitive and a proxy
  // may re-case them; matching exactly is how this silently read as empty.
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === wanted) return headers[key];
  }
  return null;
};

const num = (headers, name) => {
  const raw = headerValue(headers, name);
  if (raw === null || raw === undefined || raw === '') return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};

// Two header dialects in the wild:
//   Groq       x-ratelimit-remaining-tokens        (plain)
//   Cerebras   x-ratelimit-remaining-tokens-minute (bucket-suffixed), plus
//              -requests-day, and a `retry-after` in SECONDS on a 429
// Read both, preferring whichever is present.
const firstNum = (headers, names) => {
  for (const name of names) {
    const value = num(headers, name);
    if (value !== null) return value;
  }
  return null;
};

const firstDuration = (headers, names) => {
  for (const name of names) {
    const value = headerValue(headers, name);
    if (value === null || value === undefined || value === '') continue;
    const parsed = parseDuration(value);
    if (parsed !== null) return parsed;
    // Cerebras sends plain seconds ("11726.28"), not "2m3s".
    const raw = Number(value);
    if (Number.isFinite(raw) && raw > 0) return raw;
  }
  return null;
};

// Which window does a bucket cover? Groq sends TOKENS per minute and
// REQUESTS per day under names that do not say so; Cerebras spells it out in
// the header name. Showing a per-minute bucket as if it were the whole quota
// is badly misleading -- "6,977 left" that refills in 8s is not the same as
// "6,977 left today".
const inferWindow = (headers, bases, resetSec, declared) => {
  // A provider that documents its semantics always wins over guessing.
  if (declared) return declared;

  for (const base of bases) {
    for (const key of Object.keys(headers || {})) {
      const k = key.toLowerCase();
      if (!k.startsWith(base)) continue;
      if (k.endsWith('-minute')) return 'minute';
      if (k.endsWith('-hour')) return 'hour';
      if (k.endsWith('-day')) return 'day';
    }
  }
  // No suffix: infer from how soon it refills.
  if (resetSec === null || resetSec === undefined) return null;
  if (resetSec <= 90) return 'minute';
  if (resetSec <= 3900) return 'hour';
  return 'day';
};

const WINDOW_LABEL = { minute: 'this minute', hour: 'this hour', day: 'today' };

const parseRateLimitHeaders = (headers, provider) => {
  if (!headers) return null;

  const tokensLeft = firstNum(headers, ['x-ratelimit-remaining-tokens', 'x-ratelimit-remaining-tokens-minute']);
  const tokensMax = firstNum(headers, ['x-ratelimit-limit-tokens', 'x-ratelimit-limit-tokens-minute']);
  const reqLeft = firstNum(headers, ['x-ratelimit-remaining-requests', 'x-ratelimit-remaining-requests-day']);
  const reqMax = firstNum(headers, ['x-ratelimit-limit-requests', 'x-ratelimit-limit-requests-day']);

  // Distinguish "provider reports no quota" from "we have not asked yet".
  // Returning null for both is what made the strip silently blank.
  if (tokensLeft === null && reqLeft === null) return { kind: 'unreported' };

  const resetTokensSec = firstDuration(headers, ['x-ratelimit-reset-tokens', 'x-ratelimit-reset-tokens-minute']);
  const resetRequestsSec = firstDuration(headers, ['x-ratelimit-reset-requests', 'x-ratelimit-reset-requests-day']);

  return {
    kind: 'limits',
    tokensLeft,
    tokensMax,
    requestsLeft: reqLeft,
    requestsMax: reqMax,
    tokensWindow: inferWindow(headers, ['x-ratelimit-limit-tokens', 'x-ratelimit-remaining-tokens'], resetTokensSec, provider?.headerWindows?.tokens),
    requestsWindow: inferWindow(headers, ['x-ratelimit-limit-requests', 'x-ratelimit-remaining-requests'], resetRequestsSec, provider?.headerWindows?.requests),
    resetTokensSec,
    resetRequestsSec,
    // On a 429 this is the authoritative "dead until" figure. Over ~60s means
    // an hourly/daily window is gone, not a per-minute burst.
    retryAfterSec: firstDuration(headers, ['retry-after']),
  };
};

// ---------- OpenRouter credits ----------


module.exports = { parseRateLimitHeaders, compactNumber };
