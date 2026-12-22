import React, { useState } from "react";
import { Check, Download, Moon, Smartphone, Sparkles, Sun, Terminal, Trash2, X } from "lucide-react";
import type { ChatSettings, ModelId, ThemePreference, ThinkingLevel } from "../types/chat";
import { usePWAInstall } from "../hooks/usePWAInstall";
import { useOnlineStatus } from "../hooks/useOnlineStatus";
import { PWAInstallButton } from "./PWAInstallButton";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ChatSettings;
  onUpdateSettings: (next: Partial<ChatSettings>) => void;
  onExportAll: () => void;
  onClearAllChats: () => void;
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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onExportAll,
  onClearAllChats,
  totalChats,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const { isInstalled, isInstallable, isIOS } = usePWAInstall();
  const isOnline = useOnlineStatus();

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
            <PWAInstallButton />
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
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-accent-text hover:underline underline-offset-2"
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
