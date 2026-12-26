import React, { useState } from "react";
import {
  AlarmClock,
  Check,
  Compass,
  Download,
  FileSpreadsheet,
  FileText,
  Globe,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Share2,
  Sparkles,
  Ticket,
  Trash2,
  X,
} from "lucide-react";
import type { AssistantPersona, ChatThread } from "../types/chat";
import { useInAppBrowser } from "./InAppBrowserModal";
import { PWAInstallButton } from "./PWAInstallButton";
import { RkLogo } from "./RkLogo";
import { AdsenseBanner } from "./AdsenseBanner";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  threads: ChatThread[];
  activeThreadId: string | null;
  personas: AssistantPersona[];
  onSelectThread: (id: string) => void;
  onNewChat: () => void;
  onDeleteThread: (id: string) => void;
  onTogglePin: (id: string) => void;
  onRenameThread: (id: string, title: string) => void;
  onExportThread: (id: string) => void;
  onExportThreadPDF?: (id: string) => void;
  onShareThread?: (id: string) => void;
  onOpenAssistants: () => void;
  onOpenSettings: () => void;
  onOpenStudio?: (tab?: "image" | "video" | "pdf") => void;
  onOpenFiles?: (
    tab?: "create" | "read",
    format?: "xlsx" | "csv" | "docx" | "pdf" | "custom"
  ) => void;
  onOpenGoogleSearch?: () => void;
  onOpenEventsAlarms?: (tab?: "alarms" | "events") => void;
  onOpenBooking?: (tab?: "railways" | "bus" | "flights" | "hotels") => void;
  onOpenTour?: () => void;
  activeAlarmCount?: number;
}

function formatShortDate(ts: number): string {
  const diffMs = Date.now() - ts;
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  onClose,
  threads,
  activeThreadId,
  personas,
  onSelectThread,
  onNewChat,
  onDeleteThread,
  onTogglePin,
  onRenameThread,
  onExportThread,
  onExportThreadPDF,
  onShareThread,
  onOpenAssistants,
  onOpenSettings,
  onOpenStudio,
  onOpenFiles,
  onOpenGoogleSearch,
  onOpenEventsAlarms,
  onOpenBooking,
  onOpenTour,
  activeAlarmCount = 0,
}) => {
  const { openLink } = useInAppBrowser();
  const [query, setQuery] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = threads.filter((t) => {
    if (!normalizedQuery) return true;
    if (t.title.toLowerCase().includes(normalizedQuery)) return true;
    return t.messages.some((m) => m.text.toLowerCase().includes(normalizedQuery));
  });

  const pinnedThreads = filtered.filter((t) => t.pinned);
  const recentThreads = filtered.filter((t) => !t.pinned);

  const startRename = (thread: ChatThread) => {
    setEditingId(thread.id);
    setEditingTitle(thread.title);
  };

  const commitRename = (id: string) => {
    const trimmed = editingTitle.trim();
    if (trimmed) {
      onRenameThread(id, trimmed);
    }
    setEditingId(null);
  };

  const renderThreadRow = (thread: ChatThread) => {
    const isActive = thread.id === activeThreadId;
    const isEditing = editingId === thread.id;
    const persona = personas.find((p) => p.id === thread.personaId);

    return (
      <div
        key={thread.id}
        className={`group relative rounded-xl transition-colors ${
          isActive
            ? "bg-surface-hover text-ink-strong"
            : "text-ink hover:bg-surface-raised"
        }`}
      >
        {isEditing ? (
          <div className="flex items-center gap-1.5 px-2.5 py-2">
            <input
              type="text"
              value={editingTitle}
              onChange={(e) => setEditingTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename(thread.id);
                if (e.key === "Escape") setEditingId(null);
              }}
              autoFocus
              aria-label="Rename conversation"
              className="w-full rounded-lg border border-accent bg-surface px-2 py-1 text-xs text-ink-strong focus:outline-none"
            />
            <button
              type="button"
              onClick={() => commitRename(thread.id)}
              aria-label="Save title"
              className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-accent-text hover:bg-surface-hover cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1 px-2.5 py-2">
            <button
              type="button"
              onClick={() => {
                onSelectThread(thread.id);
                onClose();
              }}
              className="min-w-0 flex-1 text-left cursor-pointer py-0.5"
            >
              <div className="truncate text-[13.5px] font-medium leading-snug">
                {thread.title}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-muted tabular-nums truncate">
                <span>{persona?.name ?? "Smart General"}</span>
                <span aria-hidden="true">·</span>
                <span>{formatShortDate(thread.updatedAt)}</span>
              </div>
            </button>

            <div className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
              <button
                type="button"
                onClick={() => onTogglePin(thread.id)}
                title={thread.pinned ? "Unpin chat" : "Pin chat"}
                aria-label={thread.pinned ? "Unpin chat" : "Pin chat"}
                className={`min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg transition cursor-pointer ${
                  thread.pinned
                    ? "text-accent-text"
                    : "text-ink-muted hover:text-ink-strong hover:bg-surface-hover"
                }`}
              >
                <Pin className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => startRename(thread)}
                title="Rename chat"
                aria-label="Rename chat"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover transition cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              {onShareThread && (
                <button
                  type="button"
                  onClick={() => onShareThread(thread.id)}
                  title="Share chat to apps or as file"
                  aria-label="Share chat"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-accent-text hover:bg-surface-hover transition cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                </button>
              )}
              {onExportThreadPDF && (
                <button
                  type="button"
                  onClick={() => onExportThreadPDF(thread.id)}
                  title="Download chat as PDF"
                  aria-label="Download chat as PDF"
                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-accent-text hover:bg-surface-hover transition cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-accent-text" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onExportThread(thread.id)}
                title="Export Markdown"
                aria-label="Export Markdown"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteThread(thread.id)}
                title="Delete chat"
                aria-label="Delete chat"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Conversation history"
        className={`rk-sidebar-scroll fixed inset-y-0 left-0 z-50 flex w-[280px] shrink-0 flex-col border-r border-line bg-sidebar transition-transform duration-200 ease-out lg:static lg:translate-x-0 ${
          isOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Top Brand (sticky on scroll so mobile close button stays reachable) */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 bg-sidebar/95 backdrop-blur-sm px-4 pt-4 pb-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <RkLogo size={30} />
            <span className="font-display text-lg font-bold tracking-tight text-ink-strong whitespace-nowrap">
              Rk Ai
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover lg:hidden cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-3 pb-3 space-y-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-accent-hover active:scale-[0.99] transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Chat</span>
          </button>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search chats..."
              aria-label="Search chats"
              className="w-full min-h-[40px] rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>
        </div>

        {/* Thread Lists (flows naturally inside the full scrollable sidebar) */}
        <div className="grow shrink-0 px-2.5 py-1 space-y-4">
          {filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-ink-muted">
              {threads.length === 0
                ? "Your saved conversations will appear here."
                : "No conversations match your search."}
            </div>
          ) : (
            <>
              {pinnedThreads.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1.5 text-xs font-medium text-ink-muted">
                    Pinned
                  </div>
                  <div className="space-y-0.5">{pinnedThreads.map(renderThreadRow)}</div>
                </div>
              )}

              {recentThreads.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1.5 text-xs font-medium text-ink-muted">
                    Recent
                  </div>
                  <div className="space-y-0.5">{recentThreads.map(renderThreadRow)}</div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Controls + Install + Ads + Credit */}
        <div className="shrink-0 border-t border-line p-3 space-y-2 pb-safe">
          <PWAInstallButton />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenStudio?.();
                onClose();
              }}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-accent-line bg-accent-soft px-2.5 text-xs font-semibold text-accent-text hover:bg-accent-soft/80 active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Studio</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenFiles?.("create", "xlsx");
                onClose();
              }}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink-strong hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Files &amp; Docs</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onOpenBooking?.();
              onClose();
            }}
            className="flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink-strong hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
          >
            <Ticket className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span>Booking (Train, Bus, Flight, Hotel)</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenGoogleSearch?.();
                onClose();
              }}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink-strong hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-accent-text shrink-0" />
              <span>Google</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenEventsAlarms?.("alarms");
                onClose();
              }}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink-strong hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
            >
              <AlarmClock className="w-3.5 h-3.5 text-accent-text shrink-0" />
              <span>Alarms</span>
              {activeAlarmCount > 0 && (
                <span className="text-[11px] font-semibold text-accent-text tabular-nums">
                  · {activeAlarmCount}
                </span>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onOpenAssistants();
                onClose();
              }}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-accent-text shrink-0" />
              <span>Assistants</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onOpenSettings();
                onClose();
              }}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              <span>Settings</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onOpenTour?.();
              onClose();
            }}
            className="flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-xs font-semibold text-ink-strong hover:bg-surface-hover hover:border-accent-line active:scale-[0.98] transition cursor-pointer whitespace-nowrap"
          >
            <Compass className="w-3.5 h-3.5 text-accent-text shrink-0" />
            <span>App Tour &amp; Guide</span>
          </button>

          <AdsenseBanner placement="sidebar" />

          <p className="pt-1 text-center text-[11px] text-ink-muted">
            Designed and Developed by{" "}
            <a
              href="https://rickykhatri.github.io/ricky-khatri-cv/"
              onClick={(e) => {
                e.preventDefault();
                openLink("https://rickykhatri.github.io/ricky-khatri-cv/", "Ricky Khatri — CV");
              }}
              className="font-medium text-ink-strong hover:text-accent-text underline underline-offset-2 transition-colors cursor-pointer"
            >
              Ricky Khatri
            </a>
          </p>
        </div>
      </aside>
    </>
  );
};
