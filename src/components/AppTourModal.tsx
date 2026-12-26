import React, { useEffect, useState } from "react";
import {
  AlarmClock,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Compass,
  FileSpreadsheet,
  Globe,
  Mic,
  Search,
  Sparkles,
  Ticket,
  X,
} from "lucide-react";
import { RkLogo } from "./RkLogo";

interface AppTourModalProps {
  isOpen: boolean;
  onClose: () => void;
  launchedOnInstall?: boolean;
  onOpenGoogleSearch?: () => void;
  onOpenDeepResearch?: () => void;
  onOpenFiles?: () => void;
  onOpenStudio?: () => void;
  onOpenEventsAlarms?: () => void;
}

interface TourStep {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  description: string;
  tips: string[];
  accentBg: string;
  accentText: string;
  icon: React.ComponentType<{ className?: string }>;
  actionLabel?: string;
  actionKey?: "search" | "research" | "files" | "studio" | "alarms";
}

const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    badge: "Step 1 · Overview",
    title: "Welcome to Rk Ai",
    subtitle: "Your all-in-one Smart Assistant, Search Engine & Document Studio",
    description:
      "Ask everyday questions, run live web searches, create free Excel, Word & PDF files, or generate artwork—all from one fast, offline-ready app.",
    tips: [
      "Switch between Quick (fast answers), Balanced (everyday tasks), and Deep (complex reasoning) right inside the chat box.",
      "Pick an assistant style like Everyday Assistant, Coder, or Writer from the home screen or sidebar.",
      "Tap + Tools or type / in the chat box anytime to jump straight to any tool.",
    ],
    accentBg: "bg-accent-soft",
    accentText: "text-accent-text",
    icon: Sparkles,
  },
  {
    id: "search",
    badge: "Step 2 · AI Mode & Search",
    title: "Live Web Search & AI Mode",
    subtitle: "Real-time facts, news, weather, Wikipedia & books",
    description:
      "Turn ON the Web button in the chat box for live up-to-date answers with verified source links, or launch the Google Search Hub for multi-source browsing.",
    tips: [
      "Ask for live cricket scores, weather, currency rates, prices, or breaking news.",
      "Browse clean Web, News, Wikipedia, Books, and Video results in one place.",
      "Every search answer includes clickable source links so you can verify facts.",
    ],
    accentBg: "bg-emerald-500/15",
    accentText: "text-emerald-600 dark:text-emerald-400",
    icon: Globe,
    actionLabel: "Try Google Search Hub",
    actionKey: "search",
  },
  {
    id: "research",
    badge: "Step 3 · Deep Search",
    title: "Autonomous Deep Research",
    subtitle: "Multi-step web & academic reports with citations",
    description:
      "Need a thorough study? Deep Research breaks your topic into sub-questions, searches multiple web pages and research papers simultaneously, and writes a structured report.",
    tips: [
      "Great for school projects, business market analysis, health topics, or technical comparisons.",
      "Automatically cites real sources and lets you export the full report as PDF or Word.",
    ],
    accentBg: "bg-blue-500/15",
    accentText: "text-blue-600 dark:text-blue-400",
    icon: BookOpen,
    actionLabel: "Open Deep Research",
    actionKey: "research",
  },
  {
    id: "files",
    badge: "Step 4 · Documents & Files",
    title: "Free PDF, Word & Excel Studio",
    subtitle: "Create, read, summarize & download office files",
    description:
      "Tap the paperclip icon to attach PDFs, Excel sheets, Word documents, or images for instant reading—or open the Files Studio to build new files from scratch.",
    tips: [
      "Download any AI table or answer directly as Excel (.xlsx), CSV, Word (.docx), or PDF.",
      "Drag and drop files straight into the chat window on desktop or share files directly from your phone.",
    ],
    accentBg: "bg-amber-500/15",
    accentText: "text-amber-600 dark:text-amber-400",
    icon: FileSpreadsheet,
    actionLabel: "Open Files & Docs Studio",
    actionKey: "files",
  },
  {
    id: "studio",
    badge: "Step 5 · Creative Studio",
    title: "Create Images, Videos & Music",
    subtitle: "Turn simple prompts into visuals & audio",
    description:
      "Open the Creative Studio to generate custom AI images, design video scene storyboards, or compose ambient music directly inside Rk Ai.",
    tips: [
      "Just describe what you want in plain words—no special prompt syntax required.",
      "Listen to audio or preview generated artwork right inside your conversation.",
    ],
    accentBg: "bg-purple-500/15",
    accentText: "text-purple-600 dark:text-purple-400",
    icon: Search,
    actionLabel: "Open Creative Studio",
    actionKey: "studio",
  },
  {
    id: "voice_tools",
    badge: "Step 6 · Voice, Alarms & Booking",
    title: "Hands-Free Voice, Alarms & Travel",
    subtitle: "Smart voice auto-correct, reminders & ticket links",
    description:
      "Tap the microphone button to speak naturally—Rk Ai automatically fixes spelling and punctuation as you talk. Plus, set alarms or compare train, bus, flight & hotel bookings.",
    tips: [
      "Smart Voice Auto-Correct cleans up punctuation and technical words like PDF, Excel, API, and Rk Ai automatically.",
      "Set alarms with custom ringtones and system notifications—even when the app is minimized.",
      "Re-open this App Tour anytime from the top header, Sidebar, + Tools menu, or Settings.",
    ],
    accentBg: "bg-rose-500/15",
    accentText: "text-rose-600 dark:text-rose-400",
    icon: Mic,
    actionLabel: "Open Alarms & Reminders",
    actionKey: "alarms",
  },
];

export const AppTourModal: React.FC<AppTourModalProps> = ({
  isOpen,
  onClose,
  launchedOnInstall = false,
  onOpenGoogleSearch,
  onOpenDeepResearch,
  onOpenFiles,
  onOpenStudio,
  onOpenEventsAlarms,
}) => {
  const [stepIndex, setStepIndex] = useState(0);

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight") {
        setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1));
      } else if (e.key === "ArrowLeft") {
        setStepIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const current = TOUR_STEPS[stepIndex];
  const Icon = current.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const handleAction = () => {
    onClose();
    if (current.actionKey === "search") onOpenGoogleSearch?.();
    else if (current.actionKey === "research") onOpenDeepResearch?.();
    else if (current.actionKey === "files") onOpenFiles?.();
    else if (current.actionKey === "studio") onOpenStudio?.();
    else if (current.actionKey === "alarms") onOpenEventsAlarms?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-tour-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90dvh] flex flex-col rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 sm:px-6 py-3.5 bg-surface-raised/40 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Compass className="w-4 h-4 text-accent-text shrink-0" />
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted truncate">
              {launchedOnInstall ? "Installed! Welcome Tour" : "Rk Ai App Tour"}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink-strong hover:bg-surface-hover transition cursor-pointer"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close app tour"
              className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
          {/* Hero Icon & Badge */}
          <div className="flex items-start gap-4">
            {isFirst ? (
              <RkLogo size={52} className="shrink-0 rounded-2xl shadow-md" />
            ) : (
              <div
                className={`flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl ${current.accentBg} ${current.accentText}`}
              >
                <Icon className="w-6 h-6" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-accent-text">
                {current.badge}
              </div>
              <h2
                id="app-tour-title"
                className="mt-0.5 font-display text-lg sm:text-xl font-bold text-ink-strong leading-snug"
              >
                {current.title}
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm font-medium text-ink-muted">
                {current.subtitle}
              </p>
            </div>
          </div>

          {/* Description */}
          <p className="text-sm text-ink leading-relaxed">
            {current.description}
          </p>

          {/* Key Highlights Card */}
          <div className="rounded-2xl border border-line bg-surface-raised/50 p-3.5 sm:p-4 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              What you can do here
            </div>
            <ul className="space-y-2">
              {current.tips.map((tip, i) => (
                <li key={i} className="flex items-start gap-2.5 text-xs sm:text-[13px] text-ink-strong leading-relaxed">
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                  <span>{tip}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Quick Jump Strip on Step 1 or Optional Try Button on Feature Steps */}
          {isFirst ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                { label: "AI Mode Search", idx: 1, icon: Globe },
                { label: "Deep Research", idx: 2, icon: BookOpen },
                { label: "PDF & Excel", idx: 3, icon: FileSpreadsheet },
                { label: "Images & Video", idx: 4, icon: Sparkles },
                { label: "Voice & Alarms", idx: 5, icon: AlarmClock },
                { label: "Travel Booking", idx: 5, icon: Ticket },
              ].map((item) => {
                const ItemIcon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => setStepIndex(item.idx)}
                    className="flex items-center gap-2 rounded-xl border border-line bg-surface px-2.5 py-2 text-left text-xs font-medium text-ink-strong hover:border-accent-line hover:bg-surface-hover transition cursor-pointer"
                  >
                    <ItemIcon className="w-3.5 h-3.5 text-accent-text shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            current.actionLabel && (
              <div>
                <button
                  type="button"
                  onClick={handleAction}
                  className="inline-flex items-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-3.5 py-2 text-xs font-semibold text-accent-text hover:opacity-90 transition cursor-pointer"
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{current.actionLabel}</span>
                </button>
              </div>
            )
          )}
        </div>

        {/* Footer Navigation */}
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 sm:px-6 py-3.5 bg-surface-raised/30 shrink-0">
          {/* Progress Dots */}
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Tour steps">
            {TOUR_STEPS.map((step, i) => (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={i === stepIndex}
                aria-label={`Go to ${step.title}`}
                onClick={() => setStepIndex(i)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  i === stepIndex
                    ? "w-6 bg-accent"
                    : "w-2 bg-line hover:bg-ink-muted/60"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}

            {isLast ? (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-white hover:bg-accent-hover shadow-sm transition cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Get Started</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.min(TOUR_STEPS.length - 1, prev + 1))}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 text-xs font-semibold text-white hover:bg-accent-hover shadow-sm transition cursor-pointer"
              >
                <span>Next</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
