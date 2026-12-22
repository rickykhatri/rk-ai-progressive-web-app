import React, { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Menu,
  Mic,
  MicOff,
  Paperclip,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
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
import { PWAInstallButton } from "./PWAInstallButton";
import { RkLogo } from "./RkLogo";

import { exportMessageToPDF, exportThreadToPDF } from "../utils/pdfGenerator";

interface ChatViewportProps {
  thread: ChatThread | null;
  activePersona: AssistantPersona;
  personas: AssistantPersona[];
  activeModel: ModelId;
  useSearch: boolean;
  isGenerating: boolean;
  streamStatus: string;
  isOnline: boolean;
  onOpenSidebar: () => void;
  onNewChat: () => void;
  onSelectPersona: (id: string) => void;
  onChangeModel: (model: ModelId) => void;
  onToggleSearch: () => void;
  onSendMessage: (
    text: string,
    attachments: ChatAttachment[],
    overridePersonaId?: string,
    overrideSearch?: boolean
  ) => void;
  onStopGenerating: () => void;
  onRegenerateLast: () => void;
  onExportCurrent: () => void;
  onOpenStudio?: (tab?: "image" | "video" | "pdf") => void;
}

function readFileAsAttachment(file: File): Promise<ChatAttachment | null> {
  return new Promise((resolve) => {
    const id = `att-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === "string" ? reader.result : "";
        const base64 = result.includes(",") ? result.split(",")[1] : result;
        resolve({
          id,
          name: file.name,
          mimeType: file.type,
          size: file.size,
          kind: "image",
          data: base64,
          previewUrl: result,
        });
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      resolve({
        id,
        name: file.name,
        mimeType: file.type || "text/plain",
        size: file.size,
        kind: "text",
        data: text,
      });
    };
    reader.onerror = () => resolve(null);
    reader.readAsText(file);
  });
}

export const ChatViewport: React.FC<ChatViewportProps> = ({
  thread,
  activePersona,
  personas,
  activeModel,
  useSearch,
  isGenerating,
  streamStatus,
  isOnline,
  onOpenSidebar,
  onNewChat,
  onSelectPersona,
  onChangeModel,
  onToggleSearch,
  onSendMessage,
  onStopGenerating,
  onRegenerateLast,
  onExportCurrent,
  onOpenStudio,
}) => {
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [downloadedPdfId, setDownloadedPdfId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDownloadMessagePDF = (msg: ChatMessage) => {
    exportMessageToPDF(msg, thread?.title || "Rk Ai Response");
    setDownloadedPdfId(msg.id);
    setTimeout(() => setDownloadedPdfId(null), 2200);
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

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).slice(0, 4);
    const parsed = await Promise.all(files.map(readFileAsAttachment));
    const valid = parsed.filter((a): a is ChatAttachment => a !== null);
    if (valid.length > 0) {
      setAttachments((prev) => [...prev, ...valid].slice(0, 4));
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
      const parsed = await Promise.all(imageFiles.map(readFileAsAttachment));
      const valid = parsed.filter((a): a is ChatAttachment => a !== null);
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
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenStudio?.()}
            title="Open Creation Studio (AI Image, Motion Video, PDF)"
            aria-label="Open Creation Studio"
            className="min-h-[40px] px-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-surface-hover transition cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span className="hidden xs:inline">Studio</span>
          </button>
          <div className="hidden sm:block">
            <PWAInstallButton compact />
          </div>
          {thread && messages.length > 0 ? (
            <div className="flex items-center gap-1.5">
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
            Drop images or text files to attach to Rk Ai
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
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-text hover:underline underline-offset-2"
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
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenStudio?.("image")}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface p-2.5 text-center hover:border-accent hover:bg-surface-hover transition cursor-pointer"
                >
                  <span className="text-lg">🎨</span>
                  <span className="text-xs font-medium text-ink-strong">Create Image</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudio?.("video")}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface p-2.5 text-center hover:border-accent hover:bg-surface-hover transition cursor-pointer"
                >
                  <span className="text-lg">🎬</span>
                  <span className="text-xs font-medium text-ink-strong">Create Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStudio?.("pdf")}
                  className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface p-2.5 text-center hover:border-accent hover:bg-surface-hover transition cursor-pointer"
                >
                  <span className="text-lg">📄</span>
                  <span className="text-xs font-medium text-ink-strong">Create PDF</span>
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
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] sm:max-w-[75%] space-y-2 rounded-2xl rounded-tr-md bg-bubble px-4 py-3 text-[15px] leading-relaxed text-bubble-ink shadow-sm">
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
                                className="flex items-center gap-1.5 rounded-lg bg-bubble-chip px-2.5 py-1.5 text-xs text-white"
                              >
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate max-w-[160px]">{att.name}</span>
                              </div>
                            )
                          )}
                        </div>
                      )}
                      {msg.text && <p className="whitespace-pre-wrap break-words">{msg.text}</p>}
                    </div>
                  </div>
                );
              }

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
                        <MarkdownRenderer content={msg.text} />
                        {msg.text.length > 200 && !(isGenerating && isLastAssistant) && (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised/40 px-3 py-2 text-xs">
                            <div className="flex items-center gap-2 text-ink-strong">
                              <FileText className="w-4 h-4 text-accent-text shrink-0" />
                              <span className="font-medium">Ready to download or print as PDF</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDownloadMessagePDF(msg)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:border-accent-line hover:text-accent-text border border-line transition cursor-pointer shadow-2xs"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Save PDF</span>
                            </button>
                          </div>
                        )}
                      </>
                    ) : isGenerating && isLastAssistant ? (
                      <div className="flex items-center gap-2 py-2 text-sm text-ink-muted">
                        <span>{streamStatus}</span>
                        <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent animate-bounce" />
                      </div>
                    ) : null}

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
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs text-ink hover:border-accent-line hover:text-accent-text transition max-w-[240px]"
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
                      <div className="flex items-center gap-1 pt-0.5">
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

      {/* Bottom Composer */}
      <footer className="composer-scrim shrink-0 px-3 sm:px-6 pt-2 pb-safe">
        <form
          onSubmit={handleSubmit}
          className="mx-auto max-w-3xl rounded-2xl border border-line bg-surface shadow-sm focus-within:border-accent transition-colors"
        >
          {/* Attachment Previews */}
          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2 px-3.5 pt-3">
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
                      className="h-10 w-10 rounded-lg object-cover"
                    />
                  ) : (
                    <FileText className="w-4 h-4 ml-1 text-accent-text shrink-0" />
                  )}
                  <span className="max-w-[140px] truncate text-xs text-ink">
                    {att.name}
                  </span>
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
            </div>
          )}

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
                ? `Message ${activePersona.name}...`
                : "Offline — reconnect to send new prompts"
            }
            aria-label="Message input"
            className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-[15px] text-ink-strong placeholder:text-ink-muted focus:outline-none max-h-[180px]"
          />

          <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
            <div className="flex items-center gap-1 flex-wrap">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,.txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.html,.css"
                onChange={(e) => {
                  handleFiles(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach image or code file"
                aria-label="Attach image or file"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onToggleSearch}
                title="Toggle 100% Free Live Real-Time Web Data Access"
                className={`min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  useSearch
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 font-semibold"
                    : "text-ink-muted hover:bg-surface-hover hover:text-ink-strong"
                }`}
              >
                <Globe className="w-3.5 h-3.5 shrink-0" />
                <span>Live Web</span>
              </button>

              <button
                type="button"
                onClick={handleComposerPDF}
                title="Create a PDF document or download current chat as PDF"
                className="min-h-[38px] flex items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-accent-text shrink-0" />
                <span>PDF</span>
              </button>

              <div
                role="group"
                aria-label="Model speed and depth"
                className="flex items-center rounded-xl bg-surface-raised p-0.5"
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
