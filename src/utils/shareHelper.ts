import type { ChatMessage, ChatThread } from "../types/chat";
import {
  buildCustomTextFile,
  buildMarkdownCsvFile,
  buildMarkdownExcelFile,
  buildWordFile,
  sanitizeFilename,
} from "./fileGenerator";
import { buildMessagePDFFile, buildThreadPDFFile } from "./pdfGenerator";

export type ShareFormat = "text" | "pdf" | "docx" | "xlsx" | "csv" | "md";

export type SharePayload =
  | {
      kind: "thread";
      thread: ChatThread;
    }
  | {
      kind: "message";
      message: ChatMessage;
      threadTitle: string;
    }
  | {
      kind: "file";
      title: string;
      description?: string;
      textPreview?: string;
      filename: string;
      formatLabel: string;
      file?: File;
      buildFile?: () => Promise<File> | File;
    }
  | {
      kind: "text";
      title: string;
      text: string;
      filename?: string;
    };

export function formatThreadAsShareText(thread: ChatThread): string {
  const header = `${thread.title || "Rk Ai Conversation"}`;
  const divider = "─".repeat(Math.min(Math.max(header.length, 16), 40));
  const body = thread.messages
    .map((m) => {
      const sender = m.role === "user" ? "You" : "Rk Ai";
      const content = (m.text || m.error || "").trim();
      if (!content) return "";
      return `${sender}:\n${content}`;
    })
    .filter(Boolean)
    .join("\n\n");

  return `${header}\n${divider}\n\n${body}\n\n— Shared from Rk Ai`;
}

export function formatThreadAsMarkdown(thread: ChatThread): string {
  const header = `# ${thread.title || "Rk Ai Conversation"}`;
  const meta = `_Exported from Rk Ai · Designed and Developed by Ricky Khatri_`;
  const body = thread.messages
    .map((m) => `## ${m.role === "user" ? "You" : "Rk Ai"}\n\n${m.text || m.error || ""}`)
    .join("\n\n---\n\n");
  return `${header}\n\n${meta}\n\n${body}`;
}

export function formatMessageAsShareText(
  message: ChatMessage,
  threadTitle?: string
): string {
  const titleLine = threadTitle ? `${threadTitle}\n\n` : "";
  return `${titleLine}${(message.text || message.error || "").trim()}\n\n— Shared from Rk Ai`;
}

export function getSharePayloadTitle(payload: SharePayload): string {
  if (payload.kind === "thread") return payload.thread.title || "Rk Ai Chat";
  if (payload.kind === "message") return payload.threadTitle || "Rk Ai Output";
  return payload.title || "Rk Ai Share";
}

export function getSharePayloadText(payload: SharePayload): string {
  if (payload.kind === "thread") return formatThreadAsShareText(payload.thread);
  if (payload.kind === "message") {
    return formatMessageAsShareText(payload.message, payload.threadTitle);
  }
  if (payload.kind === "text") return payload.text;
  if (payload.textPreview?.trim()) {
    return `${payload.title} (${payload.filename})\n\n${payload.textPreview.trim()}\n\n— Shared from Rk Ai`;
  }
  return `File: ${payload.filename} (${payload.formatLabel})\nShared from Rk Ai`;
}

export async function buildShareFileForPayload(
  payload: SharePayload,
  format: ShareFormat
): Promise<File> {
  if (payload.kind === "file") {
    if (payload.file) return payload.file;
    if (payload.buildFile) return await payload.buildFile();
    return buildCustomTextFile(
      payload.filename || "rk_ai_file.txt",
      payload.textPreview || payload.title
    );
  }

  if (payload.kind === "thread") {
    const title = payload.thread.title || "rk_ai_chat";
    const base = sanitizeFilename(title, "rk_ai_chat");
    switch (format) {
      case "pdf":
        return buildThreadPDFFile(payload.thread);
      case "docx":
        return await buildWordFile({
          title,
          subtitle: `Conversation (${payload.thread.messages.length} messages)`,
          content: payload.thread.messages
            .map(
              (m) =>
                `### ${m.role === "assistant" ? "Rk Ai" : "You"}\n\n${m.text || m.error || ""}`
            )
            .join("\n\n---\n\n"),
          filename: base,
        });
      case "xlsx": {
        const combinedMd = payload.thread.messages
          .map((m) => `${m.role === "assistant" ? "Rk Ai" : "You"}: ${m.text}`)
          .join("\n\n");
        return buildMarkdownExcelFile(combinedMd, base);
      }
      case "csv": {
        const combinedMd = payload.thread.messages
          .map((m) => `${m.role === "assistant" ? "Rk Ai" : "You"}: ${m.text}`)
          .join("\n\n");
        return buildMarkdownCsvFile(combinedMd, base);
      }
      case "md":
        return buildCustomTextFile(`${base}.md`, formatThreadAsMarkdown(payload.thread));
      case "text":
      default:
        return buildCustomTextFile(`${base}.txt`, formatThreadAsShareText(payload.thread));
    }
  }

  if (payload.kind === "message") {
    const title = payload.threadTitle || "rk_ai_output";
    const base = sanitizeFilename(title, "rk_ai_output");
    const content = payload.message.text || payload.message.error || "";
    switch (format) {
      case "pdf":
        return buildMessagePDFFile(payload.message, title);
      case "docx":
        return await buildWordFile({
          title,
          subtitle: "Shared from Rk Ai",
          content,
          filename: base,
        });
      case "xlsx":
        return buildMarkdownExcelFile(content, base);
      case "csv":
        return buildMarkdownCsvFile(content, base);
      case "md":
        return buildCustomTextFile(`${base}.md`, content);
      case "text":
      default:
        return buildCustomTextFile(`${base}.txt`, formatMessageAsShareText(payload.message, title));
    }
  }

  // payload.kind === "text"
  const base = sanitizeFilename(payload.filename || payload.title || "rk_ai_note", "rk_ai_note");
  switch (format) {
    case "pdf":
      return buildCustomTextFile(`${base}.txt`, payload.text);
    case "docx":
      return await buildWordFile({
        title: payload.title,
        subtitle: "Shared from Rk Ai",
        content: payload.text,
        filename: base,
      });
    case "xlsx":
      return buildMarkdownExcelFile(payload.text, base);
    case "csv":
      return buildMarkdownCsvFile(payload.text, base);
    case "md":
      return buildCustomTextFile(`${base}.md`, payload.text);
    case "text":
    default: {
      const targetName =
        payload.filename && payload.filename.includes(".")
          ? payload.filename
          : `${base}.txt`;
      return buildCustomTextFile(targetName, payload.text);
    }
  }
}

export function buildUrlSafeSnippet(
  text: string,
  maxChars = 1400
): { snippet: string; wasTruncated: boolean } {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (normalized.length <= maxChars) {
    return { snippet: normalized, wasTruncated: false };
  }
  const slice = normalized.slice(0, maxChars - 58);
  const lastSpace = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(" "));
  const cleanCut = lastSpace > maxChars * 0.5 ? slice.slice(0, lastSpace) : slice;
  return {
    snippet: `${cleanCut.trimEnd()}\n\n... (Copy or share file for full text)`,
    wasTruncated: true,
  };
}

export function supportsNativeShare(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

export function supportsNativeFileShare(file: File): boolean {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    return false;
  }
  if (typeof navigator.canShare !== "function") {
    return false;
  }
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export interface NativeShareResult {
  ok: boolean;
  cancelled?: boolean;
  reason?: "unsupported" | "file-unsupported" | "blocked";
}

export async function triggerNativeShare(options: {
  title: string;
  text?: string;
  file?: File;
}): Promise<NativeShareResult> {
  if (!supportsNativeShare()) {
    return { ok: false, reason: "unsupported" };
  }

  try {
    if (options.file) {
      if (supportsNativeFileShare(options.file)) {
        await navigator.share({
          title: options.title,
          text: options.text ? buildUrlSafeSnippet(options.text, 600).snippet : undefined,
          files: [options.file],
        });
        return { ok: true };
      }
      return { ok: false, reason: "file-unsupported" };
    }

    await navigator.share({
      title: options.title,
      text: options.text || options.title,
    });
    return { ok: true };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return { ok: false, cancelled: true };
    }
    return { ok: false, reason: "blocked" };
  }
}

export interface ThirdPartyShareTarget {
  id: string;
  label: string;
  description: string;
  href: string;
  external: boolean;
}

export function getThirdPartyShareLinks(
  title: string,
  fullText: string
): { targets: ThirdPartyShareTarget[]; wasTruncated: boolean } {
  const { snippet, wasTruncated } = buildUrlSafeSnippet(fullText, 1350);
  const { snippet: tweetSnippet } = buildUrlSafeSnippet(fullText, 250);
  const { snippet: emailSnippet } = buildUrlSafeSnippet(fullText, 1800);
  const safeAppUrl =
    typeof window !== "undefined" && /^https?:\/\//i.test(window.location.origin)
      ? window.location.origin
      : "https://rickykhatri.github.io";

  const targets: ThirdPartyShareTarget[] = [
    {
      id: "whatsapp",
      label: "WhatsApp",
      description: "Send to chat or group",
      href: `https://wa.me/?text=${encodeURIComponent(snippet)}`,
      external: true,
    },
    {
      id: "telegram",
      label: "Telegram",
      description: "Share via Telegram",
      href: `https://t.me/share/url?url=${encodeURIComponent(safeAppUrl)}&text=${encodeURIComponent(snippet)}`,
      external: true,
    },
    {
      id: "gmail",
      label: "Gmail",
      description: "Compose in Gmail web",
      href: `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(title.slice(0, 120))}&body=${encodeURIComponent(emailSnippet)}`,
      external: true,
    },
    {
      id: "email",
      label: "Email App",
      description: "Open default mail app",
      href: `mailto:?subject=${encodeURIComponent(title.slice(0, 120))}&body=${encodeURIComponent(emailSnippet)}`,
      external: false,
    },
    {
      id: "linkedin",
      label: "LinkedIn",
      description: "Post on LinkedIn feed",
      href: `https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(snippet)}`,
      external: true,
    },
    {
      id: "twitter",
      label: "X (Twitter)",
      description: "Post snippet on X",
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetSnippet)}`,
      external: true,
    },
    {
      id: "reddit",
      label: "Reddit",
      description: "Submit to a subreddit",
      href: `https://www.reddit.com/submit?title=${encodeURIComponent(title.slice(0, 260))}&text=${encodeURIComponent(snippet)}`,
      external: true,
    },
  ];

  return { targets, wasTruncated };
}

export async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to textarea fallback
  }
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "true");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
