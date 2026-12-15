// Talks to the AI providers. Only the server ever holds the API keys.
const { classifyModel } = require('./catalog');
const CONNECT_TIMEOUT_MS = 20000; // first byte must arrive within this
const STALL_TIMEOUT_MS = 25000; // max silence between streamed chunks
const ONE_SHOT_TIMEOUT_MS = 45000;
const MAX_OUTPUT_TOKENS = 1200;
const TEMPERATURE = 0.4;

const readErrorMessage = (bodyText, status, statusText) => {
  try {
    const parsed = JSON.parse(bodyText);
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    const message = first?.error?.message || first?.message || first?.error;
    if (typeof message === 'string' && message) return message;
  } catch {
    // not JSON
  }
  return `HTTP ${status} ${statusText || ''}`.trim();
};

const httpError = (message, status) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

// Links the caller's signal to our own controller so either can cancel.
const linkedController = (signal) => {
  const controller = new AbortController();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return controller;
};

const authHeaders = (provider, apiKey) => (provider.kind === 'gemini'
  ? { 'x-goog-api-key': apiKey }
  : { Authorization: `Bearer ${apiKey}` });

// ---------------------------------------------------------------------------
// Streaming answer
// ---------------------------------------------------------------------------

const buildRequest = (provider, model, systemPrompt, history, question) => {
  if (provider.kind === 'gemini') {
    return {
      url: `${provider.baseUrl}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      body: {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, temperature: TEMPERATURE },
        contents: [
          ...history.flatMap((t) => [
            { role: 'user', parts: [{ text: t.question }] },
            { role: 'model', parts: [{ text: t.answer }] },
          ]),
          { role: 'user', parts: [{ text: question }] },
        ],
      },
    };
  }
  // Reasoning models spend hidden "thinking" tokens from the same budget;
  // on Groq, keep that short so the visible answer is not cut off.
  const extra = provider.id === 'groq' && classifyModel(model).reasoning ? { reasoning_effort: 'low' } : {};
  return {
    url: `${provider.baseUrl}/chat/completions`,
    body: {
      ...extra,
      model,
      stream: true,
      max_tokens: MAX_OUTPUT_TOKENS,
      temperature: TEMPERATURE,
      messages: [
        { role: 'system', content: systemPrompt },
        ...history.flatMap((t) => [
          { role: 'user', content: t.question },
          { role: 'assistant', content: t.answer },
        ]),
        { role: 'user', content: question },
      ],
    },
  };
};

// Pulls the new text (and any error / finish reason) out of one SSE payload.
const readChunk = (provider, json) => {
  if (json.error) return { error: json.error.message || 'The provider reported an error.' };
  if (provider.kind === 'gemini') {
    const candidate = json.candidates?.[0];
    return {
      text: candidate?.content?.parts?.map((p) => p.text).filter(Boolean).join('') || '',
      finish: candidate?.finishReason || null,
      blocked: json.promptFeedback?.blockReason || null,
    };
  }
  const choice = json.choices?.[0];
  return { text: choice?.delta?.content || '', finish: choice?.finish_reason || null };
};

/**
 * Streams an answer. Calls onDelta(textPiece) as text arrives and resolves
 * with { text, truncated }. Throws Error (with .status for HTTP errors).
 */
const streamAnswer = async ({ provider, apiKey, model, systemPrompt, history, question, signal, onDelta, onHead }) => {
  const { url, body } = buildRequest(provider, model, systemPrompt, history, question);
  const controller = linkedController(signal);

  let timer = null;
  let timeoutMessage = null;
  const arm = (ms, message) => {
    clearTimeout(timer);
    timer = setTimeout(() => { timeoutMessage = message; controller.abort(); }, ms);
  };

  arm(CONNECT_TIMEOUT_MS, `No response in ${CONNECT_TIMEOUT_MS / 1000}s from ${provider.label}.`);

  let full = '';
  let finish = null;
  let blocked = null;
  let streamError = null;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(provider, apiKey) },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    // Rate-limit headers arrive with every response, success or not. Pass them
    // up so the caller can show the user how much quota is left.
    const headerMap = {};
    response.headers.forEach((value, key) => { headerMap[key.toLowerCase()] = value; });
    onHead?.(headerMap, response.status);

    if (!response.ok) {
      const text = await response.text();
      throw httpError(readErrorMessage(text, response.status, response.statusText), response.status);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let done = false;

    const handleLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload) return;
      if (payload === '[DONE]') { done = true; return; }
      let json;
      try { json = JSON.parse(payload); } catch { return; }
      const chunk = readChunk(provider, json);
      if (chunk.error) { streamError = chunk.error; return; }
      if (chunk.finish) finish = chunk.finish;
      if (chunk.blocked) blocked = chunk.blocked;
      if (chunk.text) {
        full += chunk.text;
        onDelta?.(chunk.text);
      }
    };

    while (!done) {
      const { done: ended, value } = await reader.read();
      if (ended) break;
      arm(STALL_TIMEOUT_MS, `${provider.label} stopped sending for ${STALL_TIMEOUT_MS / 1000}s.`);
      buffer += decoder.decode(value, { stream: true });
      let newline;
      while (!done && (newline = buffer.indexOf('\n')) !== -1) {
        handleLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
      }
    }
    buffer += decoder.decode();
    if (!done && buffer) handleLine(buffer);
    if (done) reader.cancel().catch(() => {});
  } catch (err) {
    if (timeoutMessage) throw new Error(timeoutMessage);
    if (err.name === 'AbortError') throw err;
    if (err.status) throw err;
    throw new Error(`Network error talking to ${provider.label}: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }

  if (streamError) throw new Error(streamError);
  if (!full) {
    if (blocked) throw new Error(`Request blocked by safety filters (${blocked}).`);
    if (finish === 'length' || finish === 'MAX_TOKENS') throw new Error('The model used its whole token budget without answering. Pick a different model.');
    throw new Error('The model returned an empty response.');
  }
  return { text: full, truncated: finish === 'length' || finish === 'MAX_TOKENS' };
};

// ---------------------------------------------------------------------------
// Model list (also works as a "is this key valid?" check)
// ---------------------------------------------------------------------------

const listModels = async (provider, apiKey) => {
  const response = await fetch(`${provider.baseUrl}/models`, {
    headers: authHeaders(provider, apiKey),
    signal: AbortSignal.timeout(ONE_SHOT_TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) throw httpError(readErrorMessage(text, response.status, response.statusText), response.status);
  const data = JSON.parse(text);

  // Every model the key can see, each tagged with what it does (see classifyModel).
  const ids = provider.kind === 'gemini'
    ? (data.models || []).map((m) => String(m.name || '').replace(/^models\//, ''))
    : (data.data || []).map((m) => m.id);

  return [...new Set(ids.filter(Boolean))]
    .map((id) => ({ id, ...classifyModel(id) }))
    .sort((a, b) => a.id.localeCompare(b.id));
};

// ---------------------------------------------------------------------------
// Speech to text. The Electron app always uploads 16 kHz mono WAV.
// ---------------------------------------------------------------------------

const TRANSCRIBE_HINT = 'A technical job interview practice question in English.';

const transcribe = async (provider, apiKey, model, audio, mimeType) => {
  if (provider.audio === 'whisper') {
    const form = new FormData();
    form.append('file', new Blob([audio], { type: mimeType }), 'question.wav');
    form.append('model', provider.transcribeModel);
    form.append('response_format', 'text');
    form.append('language', 'en');
    form.append('temperature', '0');
    form.append('prompt', TRANSCRIBE_HINT);

    const response = await fetch(`${provider.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: authHeaders(provider, apiKey),
      body: form,
      signal: AbortSignal.timeout(ONE_SHOT_TIMEOUT_MS),
    });
    const text = await response.text();
    if (!response.ok) throw httpError(readErrorMessage(text, response.status, response.statusText), response.status);
    return text.trim();
  }

  if (provider.audio === 'inline') {
    const response = await fetch(`${provider.baseUrl}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(provider, apiKey) },
      body: JSON.stringify({
        generationConfig: { temperature: 0, maxOutputTokens: 400 },
        contents: [{
          role: 'user',
          parts: [
            { text: 'Transcribe this English audio exactly. Reply with only the transcription, nothing else.' },
            { inlineData: { mimeType, data: Buffer.from(audio).toString('base64') } },
          ],
        }],
      }),
      signal: AbortSignal.timeout(ONE_SHOT_TIMEOUT_MS),
    });
    const text = await response.text();
    if (!response.ok) throw httpError(readErrorMessage(text, response.status, response.statusText), response.status);
    const data = JSON.parse(text);
    return (data.candidates?.[0]?.content?.parts || []).map((p) => p.text).filter(Boolean).join('').trim();
  }

  throw new Error(`${provider.label} has no speech-to-text.`);
};

module.exports = { streamAnswer, listModels, transcribe };
