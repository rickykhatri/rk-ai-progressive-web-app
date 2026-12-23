export interface ParsedEmailDraft {
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  fullText: string;
  isFormalDraft: boolean;
}

const EMAIL_ADDR_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

function extractEmails(value: string): string[] {
  const matches = value.match(EMAIL_ADDR_RE) ?? [];
  return Array.from(new Set(matches.map((m) => m.trim())));
}

/**
 * Strip common Markdown formatting so pasted/emailed content reads cleanly.
 */
export function stripMarkdownForEmail(input: string): string {
  return input
    .replace(/\r\n/g, "\n")
    // Unwrap triple-backtick code fences (keep inner text)
    .replace(/^```[^\n]*\n([\s\S]*?)\n```$/gm, "$1")
    // Convert markdown links [label](url) -> label (url)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)")
    // Strip heading hashes
    .replace(/^#{1,6}\s+/gm, "")
    // Strip bold/italic markers
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    // Strip horizontal rules
    .replace(/^\s*[-*_]{3,}\s*$/gm, "")
    // Collapse excess blank lines
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function unwrapSingleEmailBlock(text: string): string {
  const fenced = text.match(/```(?:email|mail|text|txt|markdown|md)?\s*\n([\s\S]*?)\n```/i);
  if (fenced && /(^|\n)\s*(?:\*{0,2}|_{0,2})(?:subject|to)(?:\*{0,2}|_{0,2})\s*:/i.test(fenced[1])) {
    return fenced[1].trim();
  }
  return text;
}

function cleanHeaderLineValue(raw: string): string {
  return raw
    .replace(/\*\*/g, "")
    .replace(/__/g, "")
    .replace(/^`|`$/g, "")
    .trim();
}

/**
 * Detects whether a chat message contains an email draft (To/Cc/Bcc/Subject headers
 * or greeting + sign-off structure) and parses its fields cleanly.
 */
export function parseEmailDraft(
  rawText: string,
  fallbackSubject?: string
): ParsedEmailDraft | null {
  const text = rawText.trim();
  if (!text) return null;

  const candidate = unwrapSingleEmailBlock(text);
  const lines = candidate.replace(/\r\n/g, "\n").split("\n");

  const headerRe = /^(?:>+\s*)?(?:\*{1,2}|_{1,2})?(to|cc|bcc|subject)(?:\*{1,2}|_{1,2})?\s*:\s*(.*)$/i;

  let to: string[] = [];
  let cc: string[] = [];
  let bcc: string[] = [];
  let subject = "";
  let firstHeaderIdx = -1;
  let lastHeaderIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const match = trimmed.match(headerRe);
    if (!match) {
      // Stop scanning headers once we hit substantial body text after finding headers
      if (firstHeaderIdx !== -1 && trimmed.length > 0 && i - lastHeaderIdx > 1) {
        break;
      }
      continue;
    }

    const field = match[1].toLowerCase();
    const value = cleanHeaderLineValue(match[2] ?? "");

    if (firstHeaderIdx === -1) firstHeaderIdx = i;
    lastHeaderIdx = i;

    if (field === "to") to = extractEmails(value);
    else if (field === "cc") cc = extractEmails(value);
    else if (field === "bcc") bcc = extractEmails(value);
    else if (field === "subject" && !subject) subject = value;
  }

  const hasExplicitSubject = Boolean(subject);
  const hasAnyHeader = firstHeaderIdx !== -1;

  // Fallback: detect greeting + sign-off structure even without Subject header
  const hasGreeting = /(?:^|\n)\s*(?:dear|hi|hello|hey|greetings|good\s+(?:morning|afternoon|evening)|to whom it may concern)\b[^\n]{0,60},/i.test(
    candidate
  );
  const hasSignOff = /(?:^|\n)\s*(?:best(?:\s+regards)?|kind\s+regards|warm\s+regards|regards|sincerely|thanks(?:\s+and\s+regards)?|thank\s+you|cheers|yours\s+(?:truly|faithfully|sincerely)|respectfully)\s*,?\s*(?:\n|$)/i.test(
    candidate
  );

  if (!hasExplicitSubject && !(hasGreeting && hasSignOff)) {
    return null;
  }

  let bodyRaw = candidate;
  if (hasAnyHeader && lastHeaderIdx !== -1) {
    // Take lines after the header block, and skip any closing separator right after
    const afterHeaders = lines.slice(lastHeaderIdx + 1).join("\n").trim();
    if (afterHeaders) {
      bodyRaw = afterHeaders;
    }
  }

  // Drop trailing conversational assistant note after a horizontal rule (e.g., "---\nLet me know if you'd like changes!")
  bodyRaw = bodyRaw.replace(
    /\n\s*[-*_]{3,}\s*\n\s*(?:let me know|feel free|hope this helps|would you like|if you(?:'d| would) like)[\s\S]*$/i,
    ""
  );

  // Strip common opening preamble when no explicit header block was sliced
  if (!hasAnyHeader) {
    bodyRaw = bodyRaw.replace(
      /^(?:here(?:'s| is)\s+(?:a|an|the|your)\s+[^\n:]*email[^\n:]*:\s*\n+)/i,
      ""
    );
  }

  const body = stripMarkdownForEmail(bodyRaw);
  if (!body) return null;

  const finalSubject = subject || cleanHeaderLineValue(fallbackSubject || "");
  const headerLines: string[] = [];
  if (to.length > 0) headerLines.push(`To: ${to.join(", ")}`);
  if (cc.length > 0) headerLines.push(`Cc: ${cc.join(", ")}`);
  if (finalSubject) headerLines.push(`Subject: ${finalSubject}`);
  const fullText = headerLines.length > 0 ? `${headerLines.join("\n")}\n\n${body}` : body;

  return {
    to,
    cc,
    bcc,
    subject: finalSubject,
    body,
    fullText,
    isFormalDraft: hasExplicitSubject || (hasGreeting && hasSignOff),
  };
}

/**
 * Builds a safe mailto: URL from a message (parsed email draft or plain reply).
 * Caps body length to avoid OS/browser mailto URI limits (~1800 chars encoded).
 */
export function buildMailtoHref(
  rawText: string,
  fallbackSubject?: string
): { href: string; parsed: ParsedEmailDraft | null; truncated: boolean } {
  const parsed = parseEmailDraft(rawText, fallbackSubject);
  const subject = (parsed?.subject || cleanHeaderLineValue(fallbackSubject || "Message from Rk Ai")).slice(
    0,
    180
  );
  const fullBody = parsed?.body || stripMarkdownForEmail(rawText);

  const MAX_BODY_CHARS = 1200;
  const truncated = fullBody.length > MAX_BODY_CHARS;
  const body = truncated
    ? `${fullBody.slice(0, MAX_BODY_CHARS).trimEnd()}\n\n[Truncated — use Copy Email for full text]`
    : fullBody;

  const params: string[] = [];
  if (parsed?.cc.length) params.push(`cc=${encodeURIComponent(parsed.cc.join(","))}`);
  if (parsed?.bcc.length) params.push(`bcc=${encodeURIComponent(parsed.bcc.join(","))}`);
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
  if (body) params.push(`body=${encodeURIComponent(body)}`);

  const toPart = parsed?.to.length ? parsed.to.map(encodeURIComponent).join(",") : "";
  const query = params.length > 0 ? `?${params.join("&")}` : "";

  return {
    href: `mailto:${toPart}${query}`,
    parsed,
    truncated,
  };
}
