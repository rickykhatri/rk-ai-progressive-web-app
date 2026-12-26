/**
 * Smart auto-correction and punctuation normalization for speech-to-text transcripts.
 * Cleans up common phonetic speech recognition typos, capitalizes sentence starts,
 * and normalizes technical terms (AI, Rk Ai, PDF, Excel, Word, CSV, API, etc.).
 */
export function autoCorrectSpeechTranscript(raw: string): string {
  if (!raw || typeof raw !== "string") return "";

  let text = raw.trim();
  if (!text) return "";

  // Common phonetic / speech typo replacements
  const phoneticMap: Array<[RegExp, string]> = [
    [/^rk ai\b/i, "Rk Ai"],
    [/\brk ai\b/gi, "Rk Ai"],
    [/\brikhi\b/gi, "Ricky"],
    [/\bricky khatri\b/gi, "Ricky Khatri"],
    [/\bexcel sheet\b/gi, "Excel spreadsheet"],
    [/\bword doc\b/gi, "Word document"],
    [/\bpdf file\b/gi, "PDF file"],
    [/\bjavascript\b/gi, "JavaScript"],
    [/\btypescript\b/gi, "TypeScript"],
    [/\bgithub\b/gi, "GitHub"],
    [/\bapi\b/gi, "API"],
    [/\bui\b/gi, "UI"],
    [/\bux\b/gi, "UX"],
    [/\burl\b/gi, "URL"],
    [/\bhtml\b/gi, "HTML"],
    [/\bcss\b/gi, "CSS"],
    [/\bjson\b/gi, "JSON"],
  ];

  for (const [pattern, replacement] of phoneticMap) {
    text = text.replace(pattern, replacement);
  }

  // Capitalize first letter
  if (text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }

  // Capitalize after sentence-ending punctuation (. ! ?)
  text = text.replace(/([.!?]\s+)([a-z])/g, (_match, sep, char) => sep + char.toUpperCase());

  // Ensure trailing punctuation if sentence is descriptive and doesn't end with punctuation
  const lastChar = text.slice(-1);
  if (![".", "!", "?", ",", ";", ":"].includes(lastChar) && text.split(/\s+/).length > 3) {
    // If it's a question word starter, end with '?', else '.'
    const lower = text.toLowerCase();
    if (
      lower.startsWith("what ") ||
      lower.startsWith("how ") ||
      lower.startsWith("why ") ||
      lower.startsWith("where ") ||
      lower.startsWith("when ") ||
      lower.startsWith("who ") ||
      lower.startsWith("can you ") ||
      lower.startsWith("could you ") ||
      lower.startsWith("is ") ||
      lower.startsWith("are ") ||
      lower.startsWith("do ") ||
      lower.startsWith("does ")
    ) {
      text += "?";
    } else {
      text += ".";
    }
  }

  return text;
}
