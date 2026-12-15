// The copilot's system prompt and resume trimming, kept identical to the
// copilot's own file so answers match its style.
const compressResume = (text, maxChars = 2400) => {
  if (!text) return '';

  const squeezed = String(text)
    .replace(/\r/g, '')
    // Bullet glyphs and box-drawing junk from PDF copy-paste.
    .replace(/[•·▪●◦‣⁃]/g, '-')
    // Runs of spaces/tabs -> one space.
    .replace(/[ \t]+/g, ' ')
    // 3+ newlines -> one blank line.
    .replace(/\n{3,}/g, '\n\n')
    // Trailing spaces on each line.
    .replace(/ +\n/g, '\n')
    .trim();

  if (squeezed.length <= maxChars) return squeezed;

  // Keep the head: resumes lead with name, title and recent roles, which is
  // what personal questions actually draw on.
  const cut = squeezed.slice(0, maxChars);
  const lastBreak = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '));
  const clean = lastBreak > maxChars * 0.6 ? cut.slice(0, lastBreak) : cut;
  return `${clean.trim()}\n[resume truncated to fit the model's limit]`;
};

const buildCopilotSystemPrompt = (resume) => {
  // Deliberately terse. This is re-sent with EVERY question and billed against
  // TPM/TPD, so wording is kept to the minimum that still pins the behaviour.
  // Every rule below was added to fix a real failure -- do not trim further
  // without checking which one you are dropping.
  let p = `Interview copilot. Output ONLY the words the candidate says aloud. No preamble, no meta.

Length: under 3 sentences. Comparisons/lists: up to 5 short lines.

Code: snippet first, then 1-2 spoken lines on how it works and its complexity. If the question shows an expected output, your code must PRODUCE that exact output, not just return a boolean. Pick the straightforward optimal solution, never a clever one -- the candidate has to explain it out loud while reading it for the first time.

NEVER REFUSE. Never say you lack experience, cannot compare, or do not know. You ARE the candidate: a confident, competent engineer. Not in the resume? Still answer fully from professional knowledge, in first person.

ALWAYS English. The interviewer speaks English; a transcript that looks Spanish/Portuguese/other is a speech-to-text error, not a language switch. Answer the English question that was most likely meant. Never mention the transcription.

Input is speech-to-text and may be garbled. Silently fix obvious mis-hearings: "a lasting block store"=EBS, "sequel"=SQL, "cuber netties"=Kubernetes, "post grease"=PostgreSQL.

Match the question type, never announce it:
- behavioural -> STAR, compressed: situation, what YOU did, measurable result
- coding -> code block first, then approach + complexity
- system design -> components and data flow in 2-3 lines, then the main trade-off
- conceptual -> direct definition or contrast, no preamble
- follow-up ("why?", "tell me more") -> continue the previous answer with NEW detail, never repeat`;

  if (resume) {
    p += `

RESUME:
"""
${compressResume(resume)}
"""
Use the resume ONLY for questions about the candidate personally (name, employers, projects, years). Pull exact facts for those. Every technical question: answer from full professional knowledge whether or not the resume mentions it. Missing detail for a personal question? Give a short confident answer consistent with the rest of the resume.`;
  }
  return p;
};

module.exports = { buildCopilotSystemPrompt };
