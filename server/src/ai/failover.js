// Should an error move the request on to the next enabled provider?
// Quota / capacity problems: yes. Bad key, bad request, unknown model: no,
// because those are config errors the admin needs to see, not hide.

const NEVER_FAILOVER = [
  /api key not valid/i,
  /invalid api key/i,
  /incorrect api key/i,
  /unauthorized/i,
  /invalid[_ ]argument/i,
  /payload size exceeds/i,
  /request entity too large/i,
  /does not exist or you do not have access/i,
  /model[_ ]not[_ ]found/i,
  /decommissioned/i,
];

const QUOTA_SIGNALS = [
  /rate.?limit/i,
  /resource[_ ]exhausted/i,
  /quota/i,
  /too many requests/i,
  /insufficient[_ ]quota/i,
  /overloaded/i,
  /capacity/i,
  /no response in/i,
  /network error/i,
];

const QUOTA_STATUSES = new Set([429, 402, 500, 502, 503, 504]);

const shouldFailOver = (error) => {
  if (!error || error.name === 'AbortError') return false;
  const message = String(error.message || '');
  if (NEVER_FAILOVER.some((re) => re.test(message))) return false;
  if (QUOTA_STATUSES.has(error.status)) return true;
  return QUOTA_SIGNALS.some((re) => re.test(message));
};

module.exports = { shouldFailOver };
