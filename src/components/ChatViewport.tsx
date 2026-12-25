import React, { useEffect, useRef, useState } from "react";
import {
  AlarmClock,
  ArrowUp,
  BedDouble,
  Bus,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSearch,
  FileSpreadsheet,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mail,
  Menu,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  Plane,
  Plug,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Square,
  Ticket,
  TrainFront,
  Volume2,
  X,
} from "lucide-react";
import type {
  AssistantPersona,
  ChatAttachment,
  ChatMessage,
  ChatThread,
  ModelId,
} from "../types/chat";
import { STARTER_PROMPTS } from "../data/assistants";
import { useSpeechInput } from "../hooks/useSpeechInput";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { InlineChatMediaCard } from "./InlineChatMediaCard";
import { useInAppBrowser } from "./InAppBrowserModal";
import { PWAInstallButton } from "./PWAInstallButton";
import { RkLogo } from "./RkLogo";
import { AdsenseBanner } from "./AdsenseBanner";

import { detectBookingIntent, type BookingPrefill } from "../data/bookingData";
import { buildMailtoHref } from "../utils/emailHelper";
import {
  exportMarkdownToCsv,
  exportMarkdownToExcel,
  exportWordDocument,
  extractTablesFromMarkdown,
} from "../utils/fileGenerator";
import { exportMessageToPDF, exportThreadToPDF } from "../utils/pdfGenerator";
import { consumeIncomingShare } from "../utils/shareTarget";
import type { SharePayload } from "../utils/shareHelper";

interface ChatViewportProps {
  thread: ChatThread | null;
  activePersona: AssistantPersona;
  personas: AssistantPersona[];
  activeModel: ModelId;
  useSearch: boolean;
  useMcp: boolean;
  isGenerating: boolean;
  streamStatus: string;
  isOnline: boolean;
  onOpenSidebar: () => void;
  onNewChat: () => void;
  onSelectPersona: (id: string) => void;
  onChangeModel: (model: ModelId) => void;
  onToggleSearch: () => void;
  onToggleMcp: () => void;
  onSendMessage: (
    text: string,
    attachments: ChatAttachment[],
    overridePersonaId?: string,
    overrideSearch?: boolean
  ) => void;
  onStopGenerating: () => void;
  onRegenerateLast: () => void;
  onEditMessage?: (messageId: string, newText: string) => void;
  onExportCurrent: () => void;
  onShare?: (payload: SharePayload) => void;
  onOpenStudio?: (tab?: "image" | "video" | "pdf") => void;
  onOpenFiles?: (
    tab?: "create" | "read",
    format?: "xlsx" | "csv" | "docx" | "pdf" | "custom"
  ) => void;
  onOpenGoogleSearch?: (initialQuery?: string) => void;
  onOpenEventsAlarms?: (tab?: "alarms" | "events") => void;
  onOpenBooking?: (prefill?: BookingPrefill) => void;
  activeAlarmCount?: number;
  musicPlayerSlot?: React.ReactNode;
  activeMediaId?: string | null;
  activeMediaIndex?: number;
  activeMediaPlaying?: boolean;
  onActivateMedia?: (messageId: string, index: number, play: boolean) => void;
  onToggleMediaPlay?: (messageId: string, play: boolean) => void;
  onSelectMediaIndex?: (messageId: string, index: number) => void;
}

const PLAIN_TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "markdown",
  "yaml",
  "yml",
  "ini",
  "env",
  "log",
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "py",
  "html",
  "htm",
  "css",
  "scss",
  "sql",
  "xml",
  "svg",
  "sh",
  "bash",
  "bat",
  "ps1",
  "java",
  "c",
  "cpp",
  "h",
  "go",
  "rs",
  "php",
  "rb",
  "ics",
  "vcf",
]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function readAsPlainText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsText(file);
  });
}

async function readFileAsAttachment(
  file: File
): Promise<{ attachment?: ChatAttachment; error?: string }> {
  const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (file.size > 18 * 1024 * 1024) {
    return { error: `"${file.name}" exceeds the 18 MB file limit.` };
  }

  try {
    if (file.type.startsWith("image/")) {
      const result = await readAsDataUrl(file);
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      return {
        attachment: {
          id,
          name: file.name,
          mimeType: file.type,
          size: file.size,
          kind: "image",
          data: base64,
          previewUrl: result,
          metaLabel: `Image · ${formatBytes(file.size)}`,
        },
      };
    }

    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const mime = (file.type || "").toLowerCase();
    const isPlainTextCode =
      (PLAIN_TEXT_EXTENSIONS.has(ext) ||
        (mime.startsWith("text/") && mime !== "text/csv" && mime !== "text/tab-separated-values")) &&
      file.size < 2 * 1024 * 1024;

    if (!isPlainTextCode) {
      const dataUrl = await readAsDataUrl(file);
      const base64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
      const res = await fetch("/api/parse-file", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type,
          dataBase64: base64,
        }),
      });

      if (!res.ok) {
        const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
        return {
          error: errPayload.error || `Unable to read "${file.name}".`,
        };
      }

      const parsed = (await res.json()) as {
        kind: "text" | "document";
        extractedText: string;
        metaLabel: string;
        isScannedPdf?: boolean;
      };

      return {
        attachment: {
          id,
          name: file.name,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
          kind: parsed.kind,
          data: parsed.extractedText,
          rawBase64:
            parsed.isScannedPdf && base64.length < 10_000_000 ? base64 : undefined,
          metaLabel: parsed.metaLabel,
        },
      };
    }

    const text = await readAsPlainText(file);
    const lines = text ? text.split("\n").length : 0;
    return {
      attachment: {
        id,
        name: file.name,
        mimeType: file.type || "text/plain",
        size: file.size,
        kind: "text",
        data: text,
        metaLabel: `${ext ? ext.toUpperCase() : "Text"} · ${lines} lines`,
      },
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : `Failed to read "${file.name}".`,
    };
  }
}

export const ChatViewport: React.FC<ChatViewportProps> = ({
  thread,
  activePersona,
  personas,
  activeModel,
  useSearch,
  useMcp,
  isGenerating,
  streamStatus,
  isOnline,
  onOpenSidebar,
  onNewChat,
  onSelectPersona,
  onChangeModel,
  onToggleSearch,
  onToggleMcp,
  onSendMessage,
  onStopGenerating,
  onRegenerateLast,
  onEditMessage,
  onExportCurrent,
  onShare,
  onOpenStudio,
  onOpenFiles,
  onOpenGoogleSearch,
  onOpenEventsAlarms,
  onOpenBooking,
  activeAlarmCount = 0,
  musicPlayerSlot,
  activeMediaId = null,
  activeMediaIndex = 0,
  activeMediaPlaying = false,
  onActivateMedia,
  onToggleMediaPlay,
  onSelectMediaIndex,
}) => {
  const { openLink } = useInAppBrowser();
  const [draft, setDraft] = useState("");
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedEmailId, setCopiedEmailId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [downloadedPdfId, setDownloadedPdfId] = useState<string | null>(null);
  const [downloadedFileBadge, setDownloadedFileBadge] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isReadingFiles, setIsReadingFiles] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [sharedNotice, setSharedNotice] = useState<string | null>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setEditingMsgId(null);
    setEditingDraft("");
  }, [thread?.id]);

  useEffect(() => {
    if (!editingMsgId) return;
    const el = editTextareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [editingMsgId]);

  const handleStartEdit = (msg: ChatMessage) => {
    setEditingMsgId(msg.id);
    setEditingDraft(msg.text);
  };

  const handleCancelEdit = () => {
    setEditingMsgId(null);
    setEditingDraft("");
  };

  const handleSaveEdit = (msg: ChatMessage) => {
    const trimmed = editingDraft.trim();
    const hasAttachments = Boolean(msg.attachments && msg.attachments.length > 0);
    if (!trimmed && !hasAttachments) return;
    if (!isOnline) return;
    onEditMessage?.(msg.id, trimmed);
    setEditingMsgId(null);
    setEditingDraft("");
  };

  const handleClearDraft = () => {
    setDraft("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.focus();
    }
  };

  const handleDownloadMessagePDF = (msg: ChatMessage) => {
    exportMessageToPDF(msg, thread?.title || "Rk Ai Response");
    setDownloadedPdfId(msg.id);
    setDownloadedFileBadge({ id: msg.id, label: "Downloaded .pdf" });
    setTimeout(() => setDownloadedPdfId(null), 2200);
    setTimeout(() => setDownloadedFileBadge(null), 2400);
  };

  const handleDownloadMessageExcel = (msg: ChatMessage) => {
    exportMarkdownToExcel(msg.text, thread?.title || "rk_ai_sheet");
    setDownloadedFileBadge({ id: msg.id, label: "Downloaded .xlsx" });
    setTimeout(() => setDownloadedFileBadge(null), 2400);
  };

  const handleDownloadMessageCsv = (msg: ChatMessage) => {
    exportMarkdownToCsv(msg.text, thread?.title || "rk_ai_data");
    setDownloadedFileBadge({ id: msg.id, label: "Downloaded .csv" });
    setTimeout(() => setDownloadedFileBadge(null), 2400);
  };

  const handleDownloadMessageWord = async (msg: ChatMessage) => {
    await exportWordDocument({
      title: thread?.title || "Rk Ai Document",
      subtitle: "Created Free with Rk Ai",
      content: msg.text,
      filename: thread?.title || "rk_ai_document",
    });
    setDownloadedFileBadge({ id: msg.id, label: "Downloaded .docx" });
    setTimeout(() => setDownloadedFileBadge(null), 2400);
  };

  const handleDownloadThreadPDF = () => {
    if (thread) {
      exportThreadToPDF(thread);
    }
  };

  const handleComposerPDF = () => {
    if (draft.trim()) {
      onOpenStudio?.("pdf");
    } else if (thread && (thread.messages?.length ?? 0) > 0) {
      exportThreadToPDF(thread);
    } else {
      onOpenStudio?.("pdf");
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const { isSupported: speechSupported, isListening, toggle: toggleSpeech, stop: stopSpeech } =
    useSpeechInput((transcript) => {
      setDraft((prev) => (prev ? `${prev.trimEnd()} ${transcript}` : transcript));
    });

  const messages = thread?.messages ?? [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: isGenerating ? "auto" : "smooth" });
  }, [messages.length, isGenerating, messages[messages.length - 1]?.text]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const handleFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    setFileError(null);
    setIsReadingFiles(true);
    try {
      const files = Array.from(fileList).slice(0, 4);
      const results = await Promise.all(files.map(readFileAsAttachment));
      const valid = results
        .map((r) => r.attachment)
        .filter((a): a is ChatAttachment => Boolean(a));
      const firstErr = results.find((r) => r.error)?.error;
      if (firstErr) {
        setFileError(firstErr);
      }
      if (valid.length > 0) {
        setAttachments((prev) => [...prev, ...valid].slice(0, 4));
      }
    } finally {
      setIsReadingFiles(false);
    }
  };

  useEffect(() => {
    let active = true;
    const checkShare = async () => {
      const shared = await consumeIncomingShare();
      if (!active || !shared) return;

      const textParts = [shared.title, shared.text, shared.url].filter(Boolean);
      if (textParts.length > 0) {
        const formattedText =
          shared.files.length > 0
            ? textParts.join("\n")
            : `Read and explain this shared content:\n\n${textParts.join("\n")}`;
        setDraft((prev) => (prev ? `${prev}\n\n${formattedText}` : formattedText));
      }

      if (shared.files.length > 0) {
        await handleFiles(shared.files);
      }

      setSharedNotice(
        shared.files.length > 0
          ? `Opened from Share Tray (${shared.files.length} ${shared.files.length === 1 ? "file" : "files"} attached)`
          : "Opened from Share Tray"
      );
      textareaRef.current?.focus();
    };

    void checkShare();
    const onFocus = () => {
      void checkShare();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const handleExplainAttached = () => {
    if (isGenerating || attachments.length === 0 || !isOnline) return;
    if (isListening) stopSpeech();
    const promptToSend =
      draft.trim() ||
      "Read the attached file(s) thoroughly and explain all details, structure, key figures, tables, and takeaways clearly.";
    onSendMessage(promptToSend, attachments);
    setDraft("");
    setAttachments([]);
    setSharedNotice(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isGenerating) return;
    const trimmed = draft.trim();
    if (!trimmed && attachments.length === 0) return;
    if (isListening) stopSpeech();
    onSendMessage(trimmed, attachments);
    setDraft("");
    setAttachments([]);
    setSharedNotice(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyEmail = async (msgId: string, content: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        throw new Error("Clipboard API unavailable");
      }
      setCopiedEmailId(msgId);
      setTimeout(() => setCopiedEmailId(null), 1800);
    } catch {
      try {
        const el = document.createElement("textarea");
        el.value = content;
        el.setAttribute("readonly", "true");
        el.style.position = "fixed";
        el.style.opacity = "0";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
        setCopiedEmailId(msgId);
        setTimeout(() => setCopiedEmailId(null), 1800);
      } catch {
        // ignore fallback errors
      }
    }
  };

  const handleToggleSpeak = (msg: ChatMessage) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speakingId === msg.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(msg.text);
    utterance.onend = () => setSpeakingId(null);
    utterance.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utterance);
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData.items);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      const results = await Promise.all(imageFiles.map(readFileAsAttachment));
      const valid = results
        .map((r) => r.attachment)
        .filter((a): a is ChatAttachment => Boolean(a));
      if (valid.length > 0) {
        setAttachments((prev) => [...prev, ...valid].slice(0, 4));
      }
    }
  };

  return (
    <div
      className="relative flex flex-1 flex-col min-w-0 h-full bg-canvas transition-colors duration-200"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      {/* Top Bar: Compact 56px single-row header */}
      <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-line bg-header-bg backdrop-blur-md px-3 sm:px-5 pt-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenSidebar}
            aria-label="Open chat sidebar"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-ink hover:bg-surface-hover lg:hidden cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="min-w-0">
            <h1 className="truncate font-display text-sm sm:text-base font-semibold text-ink-strong">
              {thread ? thread.title : "Rk Ai"}
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-ink-muted truncate">
              <span>{activePersona.name}</span>
              <span aria-hidden="true">·</span>
              <span>
                {activeModel === "gemini-3.5-flash-lite"
                  ? "Rk Lite"
                  : activeModel === "gemini-helium"
                    ? "Rk Fast"
                    : "Rk Pro"}
              </span>
              {useSearch && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">Free Live Web</span>
                </>
              )}
              {useMcp && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-accent-text font-medium">MCP</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenEventsAlarms?.("alarms")}
            title="Open Events & Alarms"
            aria-label="Open Events & Alarms"
            className="min-h-[40px] px-2.5 sm:px-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <AlarmClock className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span className="hidden md:inline">Alarms &amp; Events</span>
            {activeAlarmCount > 0 && (
              <span className="text-[11px] font-semibold text-accent-text tabular-nums">
                {activeAlarmCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onOpenStudio?.()}
            title="Open Creation Studio"
            aria-label="Open Creation Studio"
            className="min-h-[40px] px-2.5 sm:px-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span className="hidden md:inline">Studio</span>
          </button>
          <div className="hidden lg:block shrink-0">
            <PWAInstallButton compact />
          </div>
          {thread && messages.length > 0 ? (
            <div className="flex items-center gap-1.5">
              {onShare && (
                <button
                  type="button"
                  onClick={() => onShare({ kind: "thread", thread })}
                  title="Share conversation to third-party apps or as file"
                  aria-label="Share conversation"
                  className="min-h-[40px] px-3 flex items-center justify-center gap-1.5 rounded-xl bg-accent text-xs font-semibold text-white hover:bg-accent-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap shadow-2xs"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Share</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleDownloadThreadPDF}
                title="Download conversation as PDF"
                aria-label="Download conversation as PDF"
                className="min-h-[40px] px-3 flex items-center justify-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-semibold text-ink-strong hover:bg-surface-hover hover:border-accent-line transition cursor-pointer whitespace-nowrap shadow-2xs"
              >
                <FileText className="w-4 h-4 text-accent-text shrink-0" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={onExportCurrent}
                title="Export chat as Markdown"
                aria-label="Export chat as Markdown"
                className="min-h-[40px] px-2.5 flex items-center justify-center gap-1 rounded-xl border border-line bg-surface text-xs font-medium text-ink-muted hover:text-ink-strong hover:bg-surface-hover transition cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">MD</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onNewChat}
              className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-surface-hover transition cursor-pointer whitespace-nowrap sm:hidden"
            >
              <Plus className="w-4 h-4" />
              <span>New</span>
            </button>
          )}
        </div>
      </header>

      {/* Drag & drop overlay */}
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-accent-soft backdrop-blur-xs border-2 border-dashed border-accent m-3 rounded-2xl">
          <div className="rounded-xl bg-surface px-5 py-3 text-sm font-medium text-ink-strong shadow-lg border border-line">
            Drop PDF, Excel, Word, Images, or code files to read &amp; explain
          </div>
        </div>
      )}

      {/* Main Message Scroll Area */}
      <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex max-w-3xl flex-col items-center justify-center pt-4 sm:pt-10 pb-8">
            <RkLogo size={54} className="shadow-lg shadow-black/15 rounded-2xl" />
            <h2 className="mt-4 font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink-strong text-center text-balance">
              How can Rk Ai help today?
            </h2>
            <p className="mt-1.5 text-sm text-ink-muted text-center">
              Fast, offline-ready Smart Chat PWA · Designed and Developed by{" "}
              <a
                href="https://rickykhatri.github.io/ricky-khatri-cv/"
                onClick={(e) => {
                  e.preventDefault();
                  openLink("https://rickykhatri.github.io/ricky-khatri-cv/", "Ricky Khatri — CV");
                }}
                className="font-medium text-accent-text hover:underline underline-offset-2 cursor-pointer"
              >
                Ricky Khatri
              </a>
            </p>

            {/* Persona selector bar */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-1.5 rounded-xl bg-surface-raised p-1 border border-line">
              {personas.slice(0, 5).map((p) => {
                const selected = p.id === activePersona.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSelectPersona(p.id)}
                    className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                      selected
                        ? "bg-surface text-ink-strong shadow-sm"
                        : "text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>

            {/* Creation Studio Quick Actions */}
            <div className="mt-5 w-full rounded-2xl border border-line bg-surface-raised/40 p-3.5">
              <div className="flex items-center justify-between mb-2.5 px-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-strong">
                  <Sparkles className="w-3.5 h-3.5 text-accent-text" />
                  <span>Rk Creation Studio</span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenStudio?.()}
                  className="text-xs text-accent-text hover:underline cursor-pointer"
                >
                  Open Studio &rarr;
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface p-3 text-center hover:border-accent-line hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                    <FileSearch className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-ink-strong">Read File</span>
                  <span className="text-[11px] text-ink-muted leading-tight">Any File Type</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenFiles?.("create", "xlsx")}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface p-3 text-center hover:border-accent-line hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
                    <FileSpreadsheet className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-ink-strong">Excel &amp; Word</span>
                  <span className="text-[11px] text-ink-muted leading-tight">XLSX, CSV, DOCX</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudio?.("image")}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface p-3 text-center hover:border-accent-line hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-ink-strong">Create Image</span>
                  <span className="text-[11px] text-ink-muted leading-tight">AI Artwork</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudio?.("video")}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface p-3 text-center hover:border-accent-line hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                    <Film className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-ink-strong">Create Video</span>
                  <span className="text-[11px] text-ink-muted leading-tight">Motion Studio</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudio?.("pdf")}
                  className="col-span-2 sm:col-span-1 flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface p-3 text-center hover:border-accent-line hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-accent-text">
                    <FileText className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-semibold text-ink-strong">Create PDF</span>
                  <span className="text-[11px] text-ink-muted leading-tight">Styled Export</span>
                </button>
              </div>
            </div>

            {/* Starter Prompt Grid */}
            <div className="mt-6 grid w-full grid-cols-1 sm:grid-cols-2 gap-3">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    onSendMessage(item.prompt, [], item.personaId, item.useSearch)
                  }
                  className="group flex flex-col justify-between rounded-2xl border border-line bg-surface p-4 text-left hover:border-accent-line hover:bg-surface-raised/60 transition cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-semibold text-ink-strong group-hover:text-accent-text transition-colors">
                      {item.title}
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl space-y-6 pb-4">
            {messages.map((msg, idx) => {
              const isUser = msg.role === "user";
              const isLastAssistant = !isUser && idx === messages.length - 1;

              if (isUser) {
                const isEditingThis = editingMsgId === msg.id;

                if (isEditingThis) {
                  const canSave =
                    isOnline &&
                    (editingDraft.trim().length > 0 ||
                      Boolean(msg.attachments && msg.attachments.length > 0));
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="w-full max-w-[92%] sm:max-w-[82%] rounded-2xl border border-accent-line bg-surface p-3 shadow-sm space-y-2.5">
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 text-[11px] text-ink-muted">
                            {msg.attachments.map((att) => (
                              <span
                                key={att.id}
                                className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-raised px-2 py-0.5 truncate max-w-[180px]"
                              >
                                <FileText className="w-3 h-3 shrink-0 text-accent-text" />
                                <span className="truncate">{att.name}</span>
                              </span>
                            ))}
                          </div>
                        )}
                        <textarea
                          ref={editTextareaRef}
                          value={editingDraft}
                          onChange={(e) => {
                            setEditingDraft(e.target.value);
                            e.target.style.height = "auto";
                            e.target.style.height = `${Math.min(e.target.scrollHeight, 220)}px`;
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.preventDefault();
                              handleCancelEdit();
                            } else if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                              e.preventDefault();
                              handleSaveEdit(msg);
                            }
                          }}
                          rows={2}
                          aria-label="Edit previous message"
                          placeholder="Edit your message..."
                          className="w-full resize-none rounded-xl border border-line bg-surface-raised px-3 py-2 text-[15.5px] leading-relaxed text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none max-h-[220px]"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={handleCancelEdit}
                            className="min-h-[34px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={!canSave}
                            onClick={() => handleSaveEdit(msg)}
                            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                            <span>Save &amp; Resend</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="group flex flex-col items-end gap-1">
                    <div className="max-w-[85%] sm:max-w-[75%] space-y-2 rounded-2xl rounded-tr-md bg-bubble px-4 py-3 text-[16.5px] leading-[1.62] text-bubble-ink shadow-sm">
                      {msg.attachments && msg.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 pb-1">
                          {msg.attachments.map((att) =>
                            att.kind === "image" && att.previewUrl ? (
                              <img
                                key={att.id}
                                src={att.previewUrl}
                                alt={att.name}
                                referrerPolicy="no-referrer"
                                className="h-28 w-28 rounded-xl object-cover border border-white/20"
                              />
                            ) : (
                              <div
                                key={att.id}
                                className="flex items-center gap-2 rounded-lg bg-bubble-chip px-2.5 py-1.5 text-xs text-white"
                              >
                                {/\.xlsx?$|\.csv$|\.ods$/i.test(att.name) ? (
                                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <div className="truncate max-w-[170px] font-medium">
                                    {att.name}
                                  </div>
                                  {att.metaLabel && (
                                    <div className="text-[10px] opacity-80 truncate">
                                      {att.metaLabel}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      )}
                      {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                    </div>
                    {onEditMessage && (
                      <button
                        type="button"
                        onClick={() => handleStartEdit(msg)}
                        title="Edit and resend this message"
                        aria-label="Edit message"
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                );
              }

              const prevUserMsg = idx > 0 && messages[idx - 1].role === "user" ? messages[idx - 1] : null;
              const detectedBooking = prevUserMsg ? detectBookingIntent(prevUserMsg.text) : null;
              const emailInfo =
                msg.text && !msg.error && !(isGenerating && isLastAssistant)
                  ? buildMailtoHref(msg.text, thread?.title)
                  : null;

              return (
                <div key={msg.id} className="flex items-start gap-3 sm:gap-4">
                  <div className="mt-0.5 shrink-0">
                    <RkLogo size={28} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs text-ink-muted">
                      <span className="font-semibold text-ink-strong">
                        Rk Ai
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>

                    {msg.error ? (
                      <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
                        {msg.error}
                      </div>
                    ) : msg.text ? (
                      <>
                        <MarkdownRenderer content={msg.text} onShare={onShare} />
                        {!(isGenerating && isLastAssistant) && (() => {
                          const hasTables = extractTablesFromMarkdown(msg.text).length > 0;
                          const promptLower = (prevUserMsg?.text || "").toLowerCase();
                          const askedFile =
                            /\b(excel|xlsx|spreadsheet|csv|word|docx|doc|pdf|document|sheet|report|invoice|resume|letter|file)\b/.test(
                              promptLower
                            );
                          const showExportBar =
                            hasTables || askedFile || msg.text.length > 200;
                          if (!showExportBar) return null;

                          const showExcelCsv =
                            hasTables ||
                            /\b(excel|xlsx|spreadsheet|csv|sheet|table)\b/.test(promptLower);
                          const isBadgeForMsg = downloadedFileBadge?.id === msg.id;

                          return (
                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised/40 px-3 py-2 text-xs">
                              <div className="flex items-center gap-2 text-ink-strong">
                                {isBadgeForMsg ? (
                                  <>
                                    <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                      {downloadedFileBadge.label}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <FileSpreadsheet className="w-4 h-4 text-accent-text shrink-0" />
                                    <span className="font-medium">
                                      Download free as file
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {showExcelCsv && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadMessageExcel(msg)}
                                      className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-accent-line hover:text-emerald-600 dark:hover:text-emerald-400 border border-line transition cursor-pointer shadow-2xs"
                                    >
                                      <Download className="w-3.5 h-3.5 text-emerald-500" />
                                      <span>Excel (.xlsx)</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadMessageCsv(msg)}
                                      className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-accent-line hover:text-emerald-600 dark:hover:text-emerald-400 border border-line transition cursor-pointer shadow-2xs"
                                    >
                                      <Download className="w-3.5 h-3.5 text-emerald-500" />
                                      <span>CSV (.csv)</span>
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleDownloadMessageWord(msg)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-accent-line hover:text-accent-text border border-line transition cursor-pointer shadow-2xs"
                                >
                                  <Download className="w-3.5 h-3.5 text-accent-text" />
                                  <span>Word (.docx)</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadMessagePDF(msg)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-accent-line hover:text-accent-text border border-line transition cursor-pointer shadow-2xs"
                                >
                                  <Download className="w-3.5 h-3.5 text-accent-text" />
                                  <span>PDF</span>
                                </button>
                                {onShare && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onShare({
                                        kind: "message",
                                        message: msg,
                                        threadTitle: thread?.title || "Rk Ai Output",
                                      })
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-text hover:opacity-90 border border-accent-line transition cursor-pointer shadow-2xs"
                                  >
                                    <Share2 className="w-3.5 h-3.5" />
                                    <span>Share</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </>
                    ) : isGenerating && isLastAssistant ? (
                      <div className="flex items-center gap-2 py-2 text-sm text-ink-muted">
                        <span>{streamStatus}</span>
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent animate-bounce" />
                      </div>
                    ) : null}

                    {/* Inline Music / Video Player directly inside the chat message */}
                    {msg.media && msg.media.items.length > 0 && (
                      <InlineChatMediaCard
                        messageId={msg.id}
                        media={msg.media}
                        isActive={activeMediaId === msg.id}
                        isPlaying={activeMediaId === msg.id && activeMediaPlaying}
                        activeIndex={activeMediaId === msg.id ? activeMediaIndex : 0}
                        onActivate={(id, i, play) => onActivateMedia?.(id, i, play)}
                        onTogglePlay={(id, play) => onToggleMediaPlay?.(id, play)}
                        onSelectIndex={(id, i) => onSelectMediaIndex?.(id, i)}
                      />
                    )}

                    {/* Smart Email Draft Card when reply contains an email draft */}
                    {emailInfo?.parsed && (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-line bg-accent-soft/60 px-4 py-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white shrink-0">
                            <Mail className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-ink-strong truncate">
                              {emailInfo.parsed.subject
                                ? `Email: ${emailInfo.parsed.subject}`
                                : "Email draft ready"}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {emailInfo.parsed.to.length > 0
                                ? `To: ${emailInfo.parsed.to.join(", ")}`
                                : "Copy clean email content or open directly in your email app"}
                              {emailInfo.truncated ? " · Full text via Copy Email" : ""}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyEmail(msg.id, emailInfo.parsed!.fullText)
                            }
                            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink-strong hover:bg-surface-hover hover:border-accent-line active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
                          >
                            {copiedEmailId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5 text-accent-text" />
                                <span>Copy Email</span>
                              </>
                            )}
                          </button>
                          <a
                            href={emailInfo.href}
                            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-white hover:bg-accent-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Open Email</span>
                          </a>
                        </div>
                      </div>
                    )}

                    {/* Smart Travel Booking Card when user asks about railways, bus, flights, or hotels */}
                    {detectedBooking && onOpenBooking && (() => {
                      const tab = detectedBooking.tab;
                      const Icon =
                        tab === "railways"
                          ? TrainFront
                          : tab === "bus"
                            ? Bus
                            : tab === "hotels"
                              ? BedDouble
                              : Plane;
                      const fromVal = detectedBooking.from || detectedBooking.flight?.from;
                      const toVal = detectedBooking.to || detectedBooking.flight?.to;
                      const titleText =
                        tab === "hotels"
                          ? detectedBooking.destination
                            ? `Find hotels in ${detectedBooking.destination}`
                            : "Search & Book Hotels & Stays"
                          : tab === "railways"
                            ? fromVal && toVal
                              ? `Book train: ${fromVal} → ${toVal}`
                              : "Search & Book Railway Tickets"
                            : tab === "bus"
                              ? fromVal && toVal
                                ? `Book bus: ${fromVal} → ${toVal}`
                                : "Search & Book Bus Tickets"
                              : fromVal && toVal
                                ? `Book flight: ${fromVal} → ${toVal}`
                                : "Search & Book Flight Tickets";
                      const subText =
                        tab === "railways"
                          ? "Check IRCTC, ConfirmTkt, ixigo Trains, RailYatri & more in app"
                          : tab === "bus"
                            ? "Compare routes on redBus, AbhiBus, MakeMyTrip, Goibibo & FlixBus"
                            : tab === "hotels"
                              ? "Compare stays on Google Hotels, Booking.com, Agoda & MakeMyTrip"
                              : "Compare fares on Google Flights, Skyscanner, Kayak & MakeMyTrip";
                      const btnLabel =
                        tab === "railways"
                          ? "Open Railways"
                          : tab === "bus"
                            ? "Open Bus"
                            : tab === "hotels"
                              ? "Open Hotels"
                              : "Open Flights";

                      return (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent-line bg-accent-soft/60 px-4 py-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-ink-strong truncate">
                                {titleText}
                              </div>
                              <div className="text-[11px] text-ink-muted truncate">
                                {subText}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenBooking(detectedBooking)}
                            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-white hover:bg-accent-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{btnLabel}</span>
                          </button>
                        </div>
                      );
                    })()}

                    {/* Grounded Web Sources */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="pt-2 border-t border-line">
                        <div className="text-xs font-medium text-ink-muted mb-1.5">
                          Sources
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {msg.sources.map((src, sIdx) => (
                            <a
                              key={`${src.url}-${sIdx}`}
                              href={src.url}
                              onClick={(e) => {
                                e.preventDefault();
                                openLink(src.url, src.title);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink hover:border-accent-line hover:text-accent-text transition max-w-[240px] cursor-pointer"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {src.title || new URL(src.url).hostname}
                              </span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Message Actions */}
                    {msg.text && !(isGenerating && isLastAssistant) && (
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg)}
                          className="min-h-[34px] flex items-center gap-1.5 rounded-lg px-2 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>

                        {emailInfo && (
                          <a
                            href={emailInfo.href}
                            title={
                              emailInfo.parsed
                                ? "Open this email draft in your email app"
                                : "Open this message in your email app"
                            }
                            className="min-h-[34px] flex items-center gap-1.5 rounded-lg px-2 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                          >
                            <Mail className="w-3.5 h-3.5 text-accent-text" />
                            <span>Email</span>
                          </a>
                        )}

                        {typeof window !== "undefined" && "speechSynthesis" in window && (
                          <button
                            type="button"
                            onClick={() => handleToggleSpeak(msg)}
                            className="min-h-[34px] flex items-center gap-1.5 rounded-lg px-2 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                          >
                            {speakingId === msg.id ? (
                              <>
                                <Square className="w-3.5 h-3.5 fill-current text-accent-text" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>Read</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDownloadMessagePDF(msg)}
                          className={`min-h-[34px] flex items-center gap-1.5 rounded-lg px-2 text-xs transition cursor-pointer ${
                            downloadedPdfId === msg.id
                              ? "text-emerald-500 font-medium"
                              : "text-ink-muted hover:bg-surface-hover hover:text-ink-strong"
                          }`}
                          title="Download this answer as formatted PDF"
                        >
                          {downloadedPdfId === msg.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Downloaded PDF</span>
                            </>
                          ) : (
                            <>
                              <FileText className="w-3.5 h-3.5 text-accent-text" />
                              <span>PDF</span>
                            </>
                          )}
                        </button>

                        {onShare && (
                          <button
                            type="button"
                            onClick={() =>
                              onShare({
                                kind: "message",
                                message: msg,
                                threadTitle: thread?.title || "Rk Ai Output",
                              })
                            }
                            title="Share this response to WhatsApp, Telegram, Gmail, LinkedIn, or as PDF/Word/Excel"
                            className="min-h-[34px] flex items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-accent-text hover:bg-accent-soft transition cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>Share</span>
                          </button>
                        )}

                        {isLastAssistant && (
                          <button
                            type="button"
                            onClick={onRegenerateLast}
                            className="min-h-[34px] flex items-center gap-1.5 rounded-lg px-2 text-xs text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      {musicPlayerSlot}

      {/* Bottom Composer */}
      <footer className="composer-scrim shrink-0 px-3 sm:px-6 pt-2 pb-safe space-y-1">
        <AdsenseBanner placement="composer" />
        <form
          onSubmit={handleSubmit}
          className="mx-auto max-w-3xl rounded-2xl border border-line bg-surface shadow-sm focus-within:border-accent transition-colors"
        >
          {/* Attachment Previews & Reading Status */}
          {(attachments.length > 0 || isReadingFiles || fileError || sharedNotice) && (
            <div className="space-y-2 px-3.5 pt-3">
              {sharedNotice && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-accent-line bg-accent-soft px-3 py-1.5 text-xs text-accent-text font-medium">
                  <span>{sharedNotice}</span>
                  <button
                    type="button"
                    onClick={() => setSharedNotice(null)}
                    className="p-0.5 hover:opacity-80 cursor-pointer"
                    aria-label="Dismiss share notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {fileError && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-600 dark:text-rose-300">
                  <span>{fileError}</span>
                  <button
                    type="button"
                    onClick={() => setFileError(null)}
                    className="p-0.5 hover:opacity-80 cursor-pointer"
                    aria-label="Dismiss error"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {isReadingFiles && (
                <div className="flex items-center gap-2 text-xs text-ink-muted">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-accent-text" />
                  <span>Reading document contents...</span>
                </div>
              )}

              {attachments.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {attachments.map((att) => (
                    <div
                      key={att.id}
                      className="relative flex items-center gap-2 rounded-xl border border-line bg-surface-raised p-1.5 pr-7"
                    >
                      {att.kind === "image" && att.previewUrl ? (
                        <img
                          src={att.previewUrl}
                          alt={att.name}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-lg object-cover"
                        />
                      ) : /\.xlsx?$|\.csv$|\.ods$/i.test(att.name) ? (
                        <FileSpreadsheet className="w-4 h-4 ml-1 text-emerald-500 shrink-0" />
                      ) : (
                        <FileText className="w-4 h-4 ml-1 text-accent-text shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="max-w-[140px] truncate text-xs font-medium text-ink-strong">
                          {att.name}
                        </div>
                        {att.metaLabel && (
                          <div className="text-[10px] text-ink-muted truncate">
                            {att.metaLabel}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                        }
                        aria-label={`Remove ${att.name}`}
                        className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink-strong cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}

                  {!isGenerating && !isReadingFiles && isOnline && (
                    <button
                      type="button"
                      onClick={handleExplainAttached}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-accent-soft border border-accent-line px-3 py-2 text-xs font-semibold text-accent-text hover:opacity-90 transition cursor-pointer"
                    >
                      <FileSearch className="w-3.5 h-3.5" />
                      <span>Read &amp; Explain</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="relative">
            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={
                isOnline
                  ? `Message ${activePersona.name} or drop PDF, Excel, Word, Image...`
                  : "Offline — reconnect to send new prompts"
              }
              aria-label="Message input"
              className={`w-full resize-none bg-transparent pl-4 pt-3.5 pb-2 text-[16.5px] leading-relaxed text-ink-strong placeholder:text-ink-muted focus:outline-none max-h-[180px] ${
                draft.length > 0 ? "pr-11" : "pr-4"
              }`}
            />
            {draft.length > 0 && (
              <button
                type="button"
                onClick={handleClearDraft}
                title="Clear text"
                aria-label="Clear message text"
                className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-surface-raised border border-line text-ink-muted hover:text-ink-strong hover:bg-surface-hover transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 flex-1 py-0.5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Upload any file (Excel, Word, CSV, PDF, PPTX, ZIP, Image, Code) to read & explain"
                aria-label="Upload any file to read and explain"
                className="min-h-[38px] px-2.5 flex items-center justify-center gap-1.5 rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Paperclip className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline text-xs font-medium">File</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenFiles?.("create", "xlsx")}
                title="Create, read & download Excel, Word, CSV, PDF & all files free"
                aria-label="Open Files and Docs Studio"
                className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Files</span>
              </button>

              <button
                type="button"
                onClick={onToggleSearch}
                title="Toggle Live Real-Time Web Data"
                className={`min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  useSearch
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 font-semibold"
                    : "text-ink-muted hover:bg-surface-hover hover:text-ink-strong"
                }`}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Web</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenGoogleSearch?.(draft.trim() || undefined)}
                title="Search anything on Google in app"
                aria-label="Search anything on Google"
                className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Search className="w-3.5 h-3.5 text-accent-text shrink-0" />
                <span>Google</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenEventsAlarms?.("alarms")}
                title="Open Events & Alarms Window"
                aria-label="Open Events & Alarms Window"
                className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <AlarmClock className="w-3.5 h-3.5 text-accent-text shrink-0" />
                <span>Alarms</span>
                {activeAlarmCount > 0 && (
                  <span className="text-[11px] font-semibold text-accent-text tabular-nums">
                    {activeAlarmCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onOpenBooking?.(detectBookingIntent(draft) ?? undefined)}
                title="Booking: Railways, Bus, Flights & Hotels"
                aria-label="Open Booking Window"
                className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Ticket className="w-3.5 h-3.5 text-accent-text shrink-0" />
                <span>Booking</span>
              </button>

              <button
                type="button"
                onClick={onToggleMcp}
                title="Toggle MCP Server tools in chat"
                aria-label="Toggle MCP Server tools"
                className={`min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                  useMcp
                    ? "bg-accent-soft text-accent-text border border-accent-line font-semibold"
                    : "text-ink-muted hover:bg-surface-hover hover:text-ink-strong"
                }`}
              >
                <Plug className="w-3.5 h-3.5 shrink-0" />
                <span>MCP</span>
              </button>

              <button
                type="button"
                onClick={handleComposerPDF}
                title="Create a PDF document or download current chat as PDF"
                className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <FileText className="w-3.5 h-3.5 text-accent-text shrink-0" />
                <span>PDF</span>
              </button>

              <div
                role="group"
                aria-label="Model speed and depth"
                className="flex items-center rounded-xl bg-surface-raised p-0.5 shrink-0 ml-0.5"
              >
                <button
                  type="button"
                  onClick={() => onChangeModel("gemini-3.5-flash-lite")}
                  className={`min-h-[32px] rounded-lg px-2.5 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                    activeModel === "gemini-3.5-flash-lite"
                      ? "bg-surface text-ink-strong shadow-xs"
                      : "text-ink-muted hover:text-ink-strong"
                  }`}
                >
                  Lite
                </button>
                <button
                  type="button"
                  onClick={() => onChangeModel("gemini-helium")}
                  className={`min-h-[32px] rounded-lg px-2.5 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                    activeModel === "gemini-helium"
                      ? "bg-surface text-ink-strong shadow-xs"
                      : "text-ink-muted hover:text-ink-strong"
                  }`}
                >
                  Fast
                </button>
                <button
                  type="button"
                  onClick={() => onChangeModel("gemini-4-hydrogen")}
                  className={`min-h-[32px] rounded-lg px-2.5 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                    activeModel === "gemini-4-hydrogen"
                      ? "bg-surface text-ink-strong shadow-xs"
                      : "text-ink-muted hover:text-ink-strong"
                  }`}
                >
                  Pro
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {speechSupported && (
                <button
                  type="button"
                  onClick={toggleSpeech}
                  title={isListening ? "Stop voice input" : "Voice input"}
                  aria-label={isListening ? "Stop voice input" : "Start voice input"}
                  className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition cursor-pointer ${
                    isListening
                      ? "bg-rose-500 text-white"
                      : "text-ink-muted hover:bg-surface-hover hover:text-ink-strong"
                  }`}
                >
                  {isListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
              )}

              {isGenerating ? (
                <button
                  type="button"
                  onClick={onStopGenerating}
                  aria-label="Stop generating"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-ink-strong text-canvas hover:opacity-90 transition cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={(!draft.trim() && attachments.length === 0) || !isOnline}
                  aria-label="Send message"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-accent text-white hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.97] transition cursor-pointer"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </form>
      </footer>
    </div>
  );
};
