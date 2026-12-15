// Fixed facts about each supported provider. The admin panel controls keys,
// models, on/off and order; everything here is code.
//
// kind:  'gemini' = Google's own API shape, 'openai' = OpenAI-compatible
// audio: 'whisper' = has a speech-to-text endpoint, 'inline' = accepts audio
//        in a normal prompt, 'none' = text only
const CATALOG = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-flash-latest',
    audio: 'inline',
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    kind: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'openai/gpt-oss-20b',
    audio: 'whisper',
    transcribeModel: 'whisper-large-v3-turbo',
    keyUrl: 'https://console.groq.com/keys',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    kind: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    audio: 'none',
    keyUrl: 'https://openrouter.ai/keys',
  },
  cerebras: {
    id: 'cerebras',
    label: 'Cerebras',
    kind: 'openai',
    baseUrl: 'https://api.cerebras.ai/v1',
    defaultModel: 'llama-3.3-70b',
    audio: 'none',
    keyUrl: 'https://cloud.cerebras.ai',
  },
};

const PROVIDER_IDS = Object.keys(CATALOG);

// What a model id is for, judged from its name (providers do not say it in
// their model lists). Only 'chat' models can answer questions.
//   chat   text in -> text out (writes the answers)
//   stt    speech to text (turns a recording into the question)
//   tts    text to speech (reads text aloud; this app does not use it)
//   other  embeddings, moderation, images, ... (not usable here)
const classifyModel = (id) => {
  const name = String(id || '').toLowerCase();
  if (/whisper|transcribe|speech-to-text|\bstt\b/.test(name)) return { kind: 'stt', reasoning: false };
  if (/tts|orpheus|playai|text-to-speech|native-audio|-audio-|live/.test(name)) return { kind: 'tts', reasoning: false };
  if (/embed|rerank|guard|moderat|imagen|image|veo|aqa|vision-only|lyria/.test(name)) return { kind: 'other', reasoning: false };
  // Reasoning models "think" before answering: often smarter, always slower.
  const reasoning = /gpt-oss|qwen3|qwq|deepseek-r1|thinking|reasoning|\bo[134]-|magistral/.test(name);
  return { kind: 'chat', reasoning };
};

module.exports = { CATALOG, PROVIDER_IDS, classifyModel };
