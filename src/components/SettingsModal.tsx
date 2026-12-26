import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Compass,
  Download,
  Loader2,
  Moon,
  Plug,
  RefreshCw,
  Smartphone,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import type { ChatSettings, ModelId, ThemePreference, ThinkingLevel } from "../types/chat";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { useInAppBrowser } from "./InAppBrowserModal";
import { PWAInstallButton } from "./PWAInstallButton";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ChatSettings;
  onUpdateSettings: (next: Partial<ChatSettings>) => void;
  onExportAll: () => void;
  onClearAllChats: () => void;
  onOpenTour?: () => void;
  totalChats: number;
}

interface ThemeOption {
  id: ThemePreference;
  label: string;
  canvas: string;
  surface: string;
  accent: string;
  icon: React.ReactNode;
}

const THEME_OPTIONS: ThemeOption[] = [
  {
    id: "dark",
    label: "Dark",
    canvas: "#0B0F19",
    surface: "#111827",
    accent: "#2563EB",
    icon: <Moon className="w-3.5 h-3.5" />,
  },
  {
    id: "light",
    label: "Light",
    canvas: "#F8FAFC",
    surface: "#FFFFFF",
    accent: "#2563EB",
    icon: <Sun className="w-3.5 h-3.5" />,
  },
  {
    id: "obsidian",
    label: "Obsidian",
    canvas: "#000000",
    surface: "#121212",
    accent: "#3B82F6",
    icon: <Moon className="w-3.5 h-3.5" />,
  },
  {
    id: "sepia",
    label: "Sepia",
    canvas: "#FBF0D9",
    surface: "#FFFBF0",
    accent: "#B45309",
    icon: <Sun className="w-3.5 h-3.5" />,
  },
  {
    id: "nord",
    label: "Nord",
    canvas: "#2E3440",
    surface: "#3B4252",
    accent: "#88C0D0",
    icon: <Terminal className="w-3.5 h-3.5" />,
  },
  {
    id: "amethyst",
    label: "Amethyst",
    canvas: "#120E1C",
    surface: "#221A33",
    accent: "#A855F7",
    icon: <Sparkles className="w-3.5 h-3.5" />,
  },
  {
    id: "cyber",
    label: "Cyber",
    canvas: "#050A14",
    surface: "#0C1526",
    accent: "#06B6D4",
    icon: <Terminal className="w-3.5 h-3.5" />,
  },
  {
    id: "emerald",
    label: "Emerald",
    canvas: "#05130E",
    surface: "#0C241B",
    accent: "#10B981",
    icon: <Sparkles className="w-3.5 h-3.5" />,
  },
  {
    id: "sunset",
    label: "Sunset",
    canvas: "#160B10",
    surface: "#26131C",
    accent: "#E11D48",
    icon: <Sparkles className="w-3.5 h-3.5" />,
  },
];

interface McpToolInfo {
  name: string;
  description: string;
  inputSchema?: {
    required?: string[];
  };
}

interface McpStatusState {
  ok: boolean;
  url: string;
  serverInfo?: { name: string; version: string };
  tools: McpToolInfo[];
  error?: string;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onExportAll,
  onClearAllChats,
  onOpenTour,
  totalChats,
}) => {
  const { openLink } = useInAppBrowser();
  const [confirmClear, setConfirmClear] = useState(false);
  const [mcpStatus, setMcpStatus] = useState<McpStatusState | null>(null);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [testingTool, setTestingTool] = useState<string | null>(null);
  const [toolOutput, setToolOutput] = useState<{ name: string; ok: boolean; text: string } | null>(null);
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const isOnline = useOnlineStatus();

  const fetchMcpStatus = async (refresh = false) => {
    setMcpLoading(true);
    try {
      const res = await fetch(`/api/mcp/status${refresh ? "?refresh=1" : ""}`);
      const data = (await res.json()) as McpStatusState;
      setMcpStatus(data);
    } catch {
      setMcpStatus({
        ok: false,
        url: "https://rkchat-ai.duckdns.org/mcp",
        tools: [],
        error: "Unable to check MCP server status.",
      });
    } finally {
      setMcpLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void fetchMcpStatus(false);
    }
  }, [isOpen]);

  const handleTestTool = async (toolName: string) => {
    setTestingTool(toolName);
    setToolOutput(null);
    try {
      const res = await fetch("/api/mcp/call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: toolName, arguments: {} }),
      });
      const data = (await res.json()) as { ok?: boolean; text?: string; error?: string };
      setToolOutput({
        name: toolName,
        ok: Boolean(data.ok),
        text: data.ok ? data.text || "Completed successfully." : data.error || "Tool call failed.",
      });
    } catch {
      setToolOutput({ name: toolName, ok: false, text: "Network error calling MCP tool." });
    } finally {
      setTestingTool(null);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const models: Array<{ id: ModelId; label: string; detail: string }> = [
    { id: "gemini-3.5-flash-lite", label: "Rk Lite", detail: "Instant speed & highest free quota" },
    { id: "gemini-helium", label: "Rk Fast", detail: "Fast everyday Q&A and summaries" },
    { id: "gemini-4-hydrogen", label: "Rk Pro", detail: "Deeper reasoning & coding" },
  ];

  const depths: Array<{ id: ThinkingLevel; label: string }> = [
    { id: "low", label: "Quick" },
    { id: "medium", label: "Balanced" },
    { id: "high", label: "Deep" },
  ];

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-2xl border border-line bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2
            id="settings-modal-title"
            className="text-lg font-semibold text-ink-strong"
          >
            Settings &amp; App Info
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Theme */}
          <div>
            <div className="text-sm font-medium text-ink-strong mb-2.5">
              Appearance
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {THEME_OPTIONS.map((t) => {
                const active = settings.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: t.id })}
                    className={`relative flex flex-col items-center gap-2 rounded-xl border p-2.5 text-xs font-medium transition cursor-pointer ${
                      active
                        ? "border-accent bg-accent-soft text-ink-strong ring-1 ring-accent-line"
                        : "border-line bg-surface-raised/60 text-ink-muted hover:border-line-strong hover:text-ink-strong"
                    }`}
                  >
                    <div
                      className="relative flex h-9 w-full overflow-hidden rounded-lg border border-black/15"
                      style={{ backgroundColor: t.canvas }}
                    >
                      <div
                        className="h-full w-1/3"
                        style={{ backgroundColor: t.surface }}
                      />
                      <div
                        className="absolute bottom-1.5 right-1.5 h-3 w-3 rounded-full shadow-xs"
                        style={{ backgroundColor: t.accent }}
                      />
                      {active && (
                        <div className="absolute top-1 left-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-slate-900 shadow-xs">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <span className="flex items-center gap-1 whitespace-nowrap">
                      {t.icon}
                      <span>{t.label}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Model */}
          <div>
            <div className="text-sm font-medium text-ink-strong mb-2">
              Default Model
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {models.map((m) => {
                const active = settings.defaultModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onUpdateSettings({ defaultModel: m.id })}
                    className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                      active
                        ? "border-accent bg-accent-soft"
                        : "border-line hover:border-line-strong"
                    }`}
                  >
                    <div className="text-sm font-semibold text-ink-strong">
                      {m.label}
                    </div>
                    <div className="mt-0.5 text-xs text-ink-muted">
                      {m.detail}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Thinking Depth */}
          <div>
            <div className="text-sm font-medium text-ink-strong mb-2">
              Reasoning Depth
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-surface-raised p-1">
              {depths.map((d) => {
                const active = settings.thinkingLevel === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onUpdateSettings({ thinkingLevel: d.id })}
                    className={`min-h-[40px] rounded-lg text-xs font-medium transition cursor-pointer ${
                      active
                        ? "bg-surface text-ink-strong shadow-sm"
                        : "text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Web Search default */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-line p-3.5">
            <div>
              <div className="text-sm font-medium text-ink-strong">
                Web Search Grounding by Default
              </div>
              <div className="text-xs text-ink-muted">
                Include live search citations on new chats
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.useSearchByDefault}
              onClick={() =>
                onUpdateSettings({ useSearchByDefault: !settings.useSearchByDefault })
              }
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                settings.useSearchByDefault
                  ? "bg-accent"
                  : "bg-line-strong"
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                  settings.useSearchByDefault ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {/* MCP Server Integration */}
          <div className="rounded-xl border border-line p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Plug className="w-4 h-4 text-accent-text shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-ink-strong">
                    MCP Server Integration
                  </div>
                  <div className="text-[11px] text-ink-muted font-mono truncate">
                    {mcpStatus?.url || "https://rkchat-ai.duckdns.org/mcp"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void fetchMcpStatus(true)}
                  disabled={mcpLoading}
                  title="Refresh MCP server status"
                  aria-label="Refresh MCP server status"
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-line text-ink-muted hover:text-ink-strong hover:bg-surface-hover disabled:opacity-50 transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${mcpLoading ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.useMcpByDefault !== false}
                  aria-label="Enable MCP tools in chat"
                  onClick={() =>
                    onUpdateSettings({
                      useMcpByDefault: settings.useMcpByDefault === false,
                    })
                  }
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    settings.useMcpByDefault !== false ? "bg-accent" : "bg-line-strong"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      settings.useMcpByDefault !== false ? "translate-x-6" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>
            </div>

            {mcpLoading && !mcpStatus ? (
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Checking MCP server...</span>
              </div>
            ) : mcpStatus?.ok ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Connected to {mcpStatus.serverInfo?.name || "MCP Server"}
                    {mcpStatus.serverInfo?.version ? ` v${mcpStatus.serverInfo.version}` : ""}
                    {` · ${mcpStatus.tools.length} ${mcpStatus.tools.length === 1 ? "tool" : "tools"}`}
                  </span>
                </div>
                {mcpStatus.tools.length > 0 && (
                  <div className="space-y-1.5">
                    {mcpStatus.tools.map((tool) => {
                      const hasRequiredArgs = (tool.inputSchema?.required?.length ?? 0) > 0;
                      return (
                        <div
                          key={tool.name}
                          className="flex items-center justify-between gap-3 rounded-lg bg-surface-raised px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-mono font-semibold text-ink-strong truncate">
                              {tool.name}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {tool.description}
                            </div>
                          </div>
                          {!hasRequiredArgs && (
                            <button
                              type="button"
                              onClick={() => void handleTestTool(tool.name)}
                              disabled={testingTool === tool.name}
                              className="min-h-[30px] px-2.5 rounded-lg border border-line bg-surface text-[11px] font-medium text-ink-strong hover:bg-surface-hover disabled:opacity-50 transition cursor-pointer shrink-0"
                            >
                              {testingTool === tool.name ? "Running..." : "Test"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg bg-amber-500/10 border border-amber-500/25 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{mcpStatus?.error || "MCP server is currently unreachable."}</span>
              </div>
            )}

            {toolOutput && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs whitespace-pre-wrap max-h-40 overflow-y-auto ${
                  toolOutput.ok
                    ? "border-emerald-500/25 bg-emerald-500/5 text-ink"
                    : "border-rose-500/25 bg-rose-500/5 text-rose-600 dark:text-rose-400"
                }`}
              >
                <div className="font-mono font-semibold mb-1">{toolOutput.name}</div>
                {toolOutput.text}
              </div>
            )}
          </div>

          {/* PWA Install & Offline Status */}
          <div className="rounded-xl border border-line p-4 space-y-3">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-4 h-4 text-accent-text shrink-0" />
              <div className="text-sm font-semibold text-ink-strong">
                Progressive Web App
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <span>{isInstalled ? "Installed as standalone app" : "Browser mode"}</span>
              <span aria-hidden="true">·</span>
              <span>{isOnline ? "Online" : "Offline"}</span>
              <span aria-hidden="true">·</span>
              <span>Local offline storage active</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <PWAInstallButton />
              {onOpenTour && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTour();
                  }}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-xs font-semibold text-ink-strong hover:bg-surface-hover hover:border-accent-line transition cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-accent-text shrink-0" />
                  <span>Open App Tour</span>
                </button>
              )}
            </div>
            {!isInstalled && !isInstallable && !isIOS && (
              <p className="text-xs text-ink-muted">
                To install on desktop or Android, use your browser&apos;s address bar install icon or menu &rarr; Install Rk Ai.
              </p>
            )}
          </div>

          {/* Data Export & Clear */}
          <div className="space-y-2.5">
            <div className="text-sm font-medium text-ink-strong">
              Local Chat Data ({totalChats} {totalChats === 1 ? "chat" : "chats"})
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onExportAll}
                disabled={totalChats === 0}
                className="flex min-h-[42px] items-center gap-2 rounded-xl border border-line px-3.5 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-40 transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export JSON Backup</span>
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  disabled={totalChats === 0}
                  className="flex min-h-[42px] items-center gap-2 rounded-xl border border-rose-500/30 px-3.5 text-xs font-medium text-rose-500 hover:bg-rose-500/10 disabled:opacity-40 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Clear All History</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllChats();
                      setConfirmClear(false);
                    }}
                    className="min-h-[42px] rounded-xl bg-rose-600 px-3.5 text-xs font-medium text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Confirm Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[42px] rounded-xl border border-line px-3 text-xs font-medium text-ink-muted hover:text-ink-strong cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-line pt-4 text-center text-xs text-ink-muted">
            <div className="font-semibold text-ink-strong">Rk Ai</div>
            <div className="mt-0.5">
              Designed and Developed by{" "}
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
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
