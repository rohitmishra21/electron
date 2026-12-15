const express = require('express');
const { requireAuth } = require('../middleware/auth');
const asyncHandler = require('../utils/asyncHandler');
const { usableProviders } = require('../ai/providerStore');
const { streamAnswer, transcribe } = require('../ai/client');
const { shouldFailOver } = require('../ai/failover');
const { buildSystemPrompt } = require('../ai/prompt');
const { buildCopilotSystemPrompt } = require('../ai/copilotPrompt');
const { parseRateLimitHeaders } = require('../ai/quota');

const router = express.Router();
router.use(requireAuth);

const MAX_QUESTION = 4000;
const MAX_RESUME = 20000;
const MAX_HISTORY_TURNS = 3;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

const cleanHistory = (history) => (Array.isArray(history) ? history : [])
  .slice(-MAX_HISTORY_TURNS)
  .map((t) => ({
    question: String(t?.question || '').slice(0, 500),
    answer: String(t?.answer || '').slice(0, 600),
  }))
  .filter((t) => t.question && t.answer);

/**
 * GET /api/ai/providers
 * The providers the admin has enabled with a key, and the model each one uses.
 * Only public details are returned, never a key.
 */
router.get('/providers', asyncHandler(async (_req, res) => {
  const list = await usableProviders();
  res.json({
    providers: list.map(({ provider, model }) => ({
      id: provider.id,
      label: provider.label,
      audio: provider.audio,
      model,
    })),
  });
}));

/**
 * POST /api/ai/ask  { question, history?, resume?, providerId? }
 *
 * Streams NDJSON, one JSON object per line:
 *   {"type":"start","provider":"Groq","model":"..."}
 *   {"type":"delta","text":"..."}            (many)
 *   {"type":"switch","from":"Groq","to":"Gemini"}  (quota fallback)
 *   {"type":"done","truncated":false}
 *   {"type":"error","message":"..."}
 */
router.post('/ask', asyncHandler(async (req, res) => {
  const question = String(req.body?.question || '').trim();
  if (!question) return res.status(400).json({ error: 'Question is empty.' });
  if (question.length > MAX_QUESTION) return res.status(400).json({ error: 'Question is too long.' });

  const resume = String(req.body?.resume || '').slice(0, MAX_RESUME);
  const history = cleanHistory(req.body?.history);

  const found = await usableProviders();
  if (!found.length) {
    return res.status(503).json({ error: 'No AI provider is configured yet. Ask the admin to add a key.' });
  }
  // The provider the user picked goes first; the rest stay as fallbacks.
  const preferred = String(req.body?.providerId || '');
  const candidates = [
    ...found.filter((c) => c.provider.id === preferred),
    ...found.filter((c) => c.provider.id !== preferred),
  ];

  res.status(200);
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  // Stop paying for tokens the moment the user cancels or closes the app.
  const controller = new AbortController();
  res.on('close', () => { if (!res.writableEnded) controller.abort(); });

  const send = (obj) => { if (!res.writableEnded) res.write(`${JSON.stringify(obj)}\n`); };
  // The copilot app sends mode 'copilot' and gets its own prompt and framing.
  // Other callers (the practice app) keep the coach prompt.
  const copilotMode = req.body?.mode === 'copilot';
  const systemPrompt = copilotMode ? buildCopilotSystemPrompt(resume) : buildSystemPrompt(resume);
  const askedText = copilotMode ? `The interviewer asked this question: ${question}` : question;

  for (let i = 0; i < candidates.length; i += 1) {
    const { provider, apiKey, model } = candidates[i];
    let streamed = false;
    let rateHeaders = null;
    // Quota is sent before the answer ends, so the copilot can show it.
    const sendQuota = () => {
      if (copilotMode && rateHeaders) {
        send({ type: 'quota', report: parseRateLimitHeaders(rateHeaders, provider) });
      }
    };
    send({ type: 'start', provider: provider.label, model });

    try {
      const result = await streamAnswer({
        provider,
        apiKey,
        model,
        systemPrompt,
        history,
        question: askedText,
        signal: controller.signal,
        onDelta: (text) => { streamed = true; send({ type: 'delta', text }); },
        onHead: (headers) => { rateHeaders = headers; },
      });
      sendQuota();
      send({ type: 'done', truncated: result.truncated });
      return res.end();
    } catch (err) {
      if (controller.signal.aborted) return res.end();
      sendQuota();

      const next = candidates[i + 1];
      // Only switch provider if nothing has reached the user yet.
      if (!streamed && next && shouldFailOver(err)) {
        console.warn(`[ai] ${provider.label} failed (${err.message}); trying ${next.provider.label}`);
        send({ type: 'switch', from: provider.label, to: next.provider.label });
        continue;
      }
      console.warn(`[ai] ${provider.label} failed: ${err.message}`);
      send({ type: 'error', message: `${provider.label}: ${err.message}`, partial: streamed });
      return res.end();
    }
  }
  return res.end();
}));

/**
 * POST /api/ai/transcribe   body: raw audio (Content-Type audio/wav)
 * Returns { text }.
 */
router.post(
  '/transcribe',
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: MAX_AUDIO_BYTES }),
  asyncHandler(async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length < 1000) {
      return res.status(400).json({ error: 'The recording is empty or too short.' });
    }
    const mimeType = String(req.headers['content-type'] || 'audio/wav').split(';')[0];

    const candidates = await usableProviders({ needsAudio: true });
    if (!candidates.length) {
      return res.status(503).json({ error: 'Voice needs a Groq or Gemini key. Ask the admin, or type the question.' });
    }

    let lastError = null;
    for (const { provider, apiKey, model } of candidates) {
      try {
        const text = await transcribe(provider, apiKey, model, req.body, mimeType);
        if (!text) return res.status(422).json({ error: 'Could not hear anything in that recording.' });
        return res.json({ text });
      } catch (err) {
        lastError = err;
        console.warn(`[ai] transcribe via ${provider.label} failed: ${err.message}`);
        if (!shouldFailOver(err)) break;
      }
    }
    return res.status(502).json({ error: `Speech-to-text failed: ${lastError?.message || 'unknown error'}` });
  }),
);

module.exports = router;
