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
    defaultModel: 'llama-3.1-8b-instant',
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

module.exports = { CATALOG, PROVIDER_IDS };
