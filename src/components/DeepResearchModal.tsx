import React, { useState, useEffect } from "react";
import {
  BookOpen,
  Check,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Loader2,
  Search,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { runDeepResearchTask, type DeepResearchReport, type ResearchStep } from "../utils/deepResearchAgent";
import { buildCustomTextFile, exportWordDocument } from "../utils/fileGenerator";
import { buildCustomPDFFile } from "../utils/pdfGenerator";
import { useInAppBrowser } from "./InAppBrowserModal";
import type { SharePayload } from "../utils/shareHelper";

interface DeepResearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTopic?: string;
  onSendToChat?: (prompt: string) => void;
  onShare?: (payload: SharePayload) => void;
}

export const DeepResearchModal: React.FC<DeepResearchModalProps> = ({
  isOpen,
  onClose,
  initialTopic = "",
  onSendToChat,
  onShare,
}) => {
  const { openLink } = useInAppBrowser();
  const [topic, setTopic] = useState(initialTopic);
  const [isResearching, setIsResearching] = useState(false);
  const [steps, setSteps] = useState<ResearchStep[]>([]);
  const [report, setReport] = useState<DeepResearchReport | null>(null);
  const [activeTab, setActiveTab] = useState<"report" | "sources">("report");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (initialTopic.trim()) {
        setTopic(initialTopic.trim());
        void handleStartResearch(initialTopic.trim());
      }
    } else {
      setIsResearching(false);
      setReport(null);
      setSteps([]);
    }
  }, [isOpen, initialTopic]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleStartResearch = async (targetTopic: string) => {
    const clean = targetTopic.trim();
    if (!clean || isResearching) return;
    setIsResearching(true);
    setError(null);
    setReport(null);
    setSteps([
      { id: "step-1", query: clean, status: "searching", sourcesCount: 0 },
      { id: "step-2", query: `${clean} analysis`, status: "pending", sourcesCount: 0 },
      { id: "step-3", query: `${clean} papers`, status: "pending", sourcesCount: 0 },
      { id: "step-4", query: `${clean} outlook`, status: "pending", sourcesCount: 0 },
    ]);

    try {
      const res = await runDeepResearchTask(clean, (stepId, status, summary) => {
        setSteps((prev) =>
          prev.map((s) => (s.id === stepId ? { ...s, status, summary } : s))
        );
      });
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Deep research task failed.");
    } finally {
      setIsResearching(false);
    }
  };

  const handleDownloadMarkdown = () => {
    if (!report) return;
    const content = [
      `# Deep Research Report: ${report.topic}`,
      `_Generated with Rk Ai Deep Research Agent_`,
      "",
      `## Executive Summary`,
      report.executiveSummary,
      "",
      ...report.sections.map((sec) => `## ${sec.title}\n\n${sec.content}`),
      "",
      `## Citations & References`,
      ...report.citations.map((c, i) => `${i + 1}. [${c.title}](${c.url}) - ${c.hostname}`),
    ].join("\n");
    buildCustomTextFile(`${report.topic.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_")}_report.md`, content);
  };

  const handleDownloadWord = async () => {
    if (!report) return;
    const content = [
      report.executiveSummary,
      "",
      ...report.sections.map((sec) => `## ${sec.title}\n\n${sec.content}`),
    ].join("\n\n");
    await exportWordDocument({
      title: `Deep Research: ${report.topic}`,
      subtitle: "Synthesized by Rk Ai Deep Research Agent",
      content,
      filename: `${report.topic.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_")}_report`,
    });
  };

  const handleDownloadPDF = () => {
    if (!report) return;
    const content = [
      report.executiveSummary,
      "",
      ...report.sections.map((sec) => `## ${sec.title}\n\n${sec.content}`),
    ].join("\n\n");
    buildCustomPDFFile({
      title: `Deep Research: ${report.topic}`,
      subtitle: "Synthesized by Rk Ai Deep Research Agent",
      content,
    });
  };

  const handleShareReport = () => {
    if (!report || !onShare) return;
    const content = [
      `# Deep Research Report: ${report.topic}`,
      report.executiveSummary,
      "",
      ...report.sections.map((sec) => `## ${sec.title}\n\n${sec.content}`),
    ].join("\n");
    onShare({
      kind: "text",
      title: `Deep Research: ${report.topic}`,
      text: content,
      filename: `${report.topic.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "_")}_report.md`,
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deep-research-title"
    >
      <div className="flex flex-col w-full max-w-4xl h-[92vh] rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4 bg-surface-raised">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="deep-research-title"
                className="text-base sm:text-lg font-semibold text-ink-strong truncate"
              >
                Autonomous Deep Research Agent
              </h2>
              <p className="text-xs text-ink-muted truncate">
                Multi-step web &amp; academic synthesis with citations
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Deep Research"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Input Bar */}
        <div className="border-b border-line px-5 py-3.5 bg-surface-raised/40">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleStartResearch(topic);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" />
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Enter complex research topic or question..."
                className="w-full min-h-[42px] rounded-xl border border-line bg-surface pl-10 pr-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isResearching || !topic.trim()}
              className="min-h-[42px] px-5 rounded-xl bg-accent text-white font-medium text-sm hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shrink-0 inline-flex items-center gap-2"
            >
              {isResearching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Researching...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Start Deep Research</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-600 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Research Steps Progress */}
          {(isResearching || steps.length > 0) && (
            <div className="rounded-2xl border border-line bg-surface-raised/40 p-4 space-y-3">
              <div className="text-xs font-semibold text-ink-strong">
                {isResearching ? "Autonomous Research Progress" : "Research Execution Steps"}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {steps.map((st) => {
                  const done = st.status === "completed";
                  const active = st.status === "searching" || st.status === "synthesizing";
                  return (
                    <div
                      key={st.id}
                      className={`flex items-center gap-3 rounded-xl border p-3 transition ${
                        done
                          ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-900 dark:text-emerald-200"
                          : active
                            ? "border-accent-line bg-accent-soft/50 text-ink-strong"
                            : "border-line bg-surface text-ink-muted"
                      }`}
                    >
                      <div className="shrink-0">
                        {done ? (
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-500 text-white">
                            <Check className="w-4 h-4" />
                          </div>
                        ) : active ? (
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-white animate-spin">
                            <Loader2 className="w-4 h-4" />
                          </div>
                        ) : (
                          <div className="flex h-7 w-7 items-center justify-center rounded-full border border-line bg-surface-raised text-xs text-ink-muted">
                            ·
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold truncate">{st.query}</div>
                        <div className="text-[11px] opacity-80 truncate">
                          {st.summary || (active ? "Browsing sources & papers..." : "Queued")}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Completed Report */}
          {report && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab("report")}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      activeTab === "report"
                        ? "bg-accent text-white"
                        : "border border-line bg-surface text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    Comprehensive Report ({report.sections.length} Sections)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("sources")}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      activeTab === "sources"
                        ? "bg-accent text-white"
                        : "border border-line bg-surface text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    Citations &amp; Sources ({report.citations.length})
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {onShare && (
                    <button
                      type="button"
                      onClick={handleShareReport}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-accent-line bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-text hover:opacity-90 transition cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleDownloadMarkdown}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-strong hover:bg-surface-hover transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-accent-text" />
                    <span>Markdown</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadWord()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-strong hover:bg-surface-hover transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-accent-text" />
                    <span>Word (.docx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPDF}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-strong hover:bg-surface-hover transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-accent-text" />
                    <span>PDF</span>
                  </button>
                  {onSendToChat && (
                    <button
                      type="button"
                      onClick={() => {
                        onSendToChat(`Discuss deep research report on "${report.topic}":\n\n${report.executiveSummary}`);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Ask AI Chat</span>
                    </button>
                  )}
                </div>
              </div>

              {activeTab === "report" ? (
                <div className="space-y-6">
                  {/* Executive Summary Card */}
                  <div className="rounded-2xl border border-accent-line bg-accent-soft/30 p-5 space-y-2">
                    <div className="text-xs font-semibold text-accent-text uppercase tracking-wider">
                      Executive Summary
                    </div>
                    <p className="text-sm sm:text-base text-ink-strong leading-relaxed">
                      {report.executiveSummary}
                    </p>
                  </div>

                  {/* Sections */}
                  {report.sections.map((sec) => (
                    <section key={sec.title} className="rounded-2xl border border-line bg-surface p-5 space-y-2.5">
                      <h3 className="text-base sm:text-lg font-semibold text-ink-strong">
                        {sec.title}
                      </h3>
                      <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                        {sec.content}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-ink-muted">
                    Verified Citations ({report.citations.length} sources)
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {report.citations.map((c, idx) => (
                      <a
                        key={`${c.url}-${idx}`}
                        href={c.url}
                        onClick={(e) => {
                          e.preventDefault();
                          openLink(c.url, c.title);
                        }}
                        className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3.5 hover:border-accent-line hover:bg-surface-hover transition cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Globe className="w-4 h-4 text-accent-text shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-ink-strong truncate">
                              {c.title}
                            </div>
                            <div className="text-[11px] text-ink-muted truncate">
                              {c.hostname} · {c.url}
                            </div>
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-ink-muted shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
