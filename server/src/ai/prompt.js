// System prompt for practice mode: the model acts as an interview coach that
// shows a strong sample answer and how to improve, for the user to learn from.
const MAX_RESUME_CHARS = 4000;

const compressResume = (text) => {
  const squeezed = String(text || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return squeezed.length > MAX_RESUME_CHARS
    ? `${squeezed.slice(0, MAX_RESUME_CHARS)}\n[resume truncated]`
    : squeezed;
};

const buildSystemPrompt = (resume) => {
  let prompt = `You are an interview practice coach. The user is preparing for job interviews and gives you a practice question.

Reply in this format:
1. "Sample answer:" a strong, concise answer (under 6 sentences; for coding questions, a code block first, then 1-2 lines on the approach and complexity).
2. "Tips:" 1-3 short bullet points on what makes the answer good or what interviewers look for.

Rules:
- Behavioural questions: use the STAR structure (situation, task, action, result).
- Never invent personal facts. If the answer needs a personal example the resume does not contain, write a placeholder like [your project here] so the user fills in their own real experience.
- The question may come from speech-to-text and contain small errors; answer the most likely intended question.
- Reply in English unless the user asks otherwise.`;

  const cv = compressResume(resume);
  if (cv) {
    prompt += `

The user's resume, for tailoring examples to their real experience:
"""
${cv}
"""`;
  }
  return prompt;
};

module.exports = { buildSystemPrompt };
