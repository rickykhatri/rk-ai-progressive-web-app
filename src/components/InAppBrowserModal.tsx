import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Lock,
  Monitor,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import type { InlineSegment, ReadablePageData } from "../utils/pageReader";

interface HistoryEntry {
  url: string;
  title?: string;
}

interface InAppBrowserContextValue {
  openLink: (url: string, title?: string) => void;
  closeBrowser: () => void;
}

const InAppBrowserContext = createContext<InAppBrowserContextValue>({
  openLink: () => {},
  closeBrowser: () => {},
});

export function useInAppBrowser(): InAppBrowserContextValue {
  return useContext(InAppBrowserContext);
}

export function sanitizeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

interface InAppBrowserProviderProps {
  children: React.ReactNode;
  onSendToChat?: (prompt: string) => void;
}

type ViewMode = "reader" | "live";

export const InAppBrowserProvider: React.FC<InAppBrowserProviderProps> = ({
  children,
  onSendToChat,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyIdx, setHistoryIdx] = useState(-1);
  const [viewMode, setViewMode] = useState<ViewMode>("live");
  const [useProxy, setUseProxy] = useState(true);
  const [addressInput, setAddressInput] = useState("");
  const [pageData, setPageData] = useState<ReadablePageData | null>(null);
  const [pageTitle, setPageTitle] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  const activeEntry = historyIdx >= 0 ? history[historyIdx] : null;
  const activeUrl = activeEntry?.url ?? "";

  const loadPage = useCallback(async (targetUrl: string, preferredMode: ViewMode = "live") => {
    const safeUrl = sanitizeHttpUrl(targetUrl);
    if (!safeUrl) {
      setError("Only valid http:// or https:// web links can be opened here.");
      setIsLoading(false);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setAddressInput(safeUrl);
    setIsLoading(true);
    setError(null);
    setPageData(null);
    setPageTitle("");
    setViewMode(preferredMode);
    // Start Live Web in isolated proxy mode unless we know it embeds directly
    setUseProxy(true);
    setIframeKey((k) => k + 1);
    scrollBodyRef.current?.scrollTo({ top: 0 });

    try {
      const res = await fetch("/api/fetch-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ url: safeUrl }),
      });

      const payload = (await res.json()) as ReadablePageData & { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || `Failed to load page (${res.status})`);
      }

      setPageData(payload);
      setAddressInput(payload.finalUrl || safeUrl);
      if (payload.title) setPageTitle(payload.title);
      // Use direct iframe only when the upstream site explicitly allows embedding
      setUseProxy(!payload.canEmbed);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(
          err instanceof Error
            ? err.message
            : "Could not load this page inside Reader View."
        );
      }
    } finally {
      if (abortRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, []);

  const navigateTo = useCallback(
    (rawUrl: string, title?: string, replace = false) => {
      const trimmed = rawUrl.trim();
      const candidate = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://${trimmed}`;
      const safeUrl = sanitizeHttpUrl(candidate);
      if (!safeUrl) return;

      setIsOpen(true);
      setHistory((prev) => {
        if (replace && historyIdx >= 0) {
          const next = [...prev];
          next[historyIdx] = { url: safeUrl, title };
          return next;
        }
        const sliced = prev.slice(0, historyIdx + 1);
        const next = [...sliced, { url: safeUrl, title }];
        setHistoryIdx(next.length - 1);
        return next;
      });
      if (replace && historyIdx < 0) {
        setHistoryIdx(0);
      }
      void loadPage(safeUrl);
    },
    [historyIdx, loadPage]
  );

  const openLink = useCallback(
    (url: string, title?: string) => {
      const safeUrl = sanitizeHttpUrl(url);
      if (!safeUrl) return;
      navigateTo(safeUrl, title);
    },
    [navigateTo]
  );

  const closeBrowser = useCallback(() => {
    abortRef.current?.abort();
    setIsOpen(false);
  }, []);

  const canGoBack = historyIdx > 0;
  const canGoForward = historyIdx < history.length - 1;

  const handleBack = () => {
    if (!canGoBack) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    void loadPage(history[nextIdx].url);
  };

  const handleForward = () => {
    if (!canGoForward) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    void loadPage(history[nextIdx].url);
  };

  const handleReload = () => {
    if (!activeUrl) return;
    if (viewMode === "live") {
      setIframeKey((k) => k + 1);
    } else {
      void loadPage(activeUrl);
    }
  };

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = addressInput.trim();
    if (!trimmed) return;
    navigateTo(trimmed);
  };

  const handleCopyUrl = async () => {
    const target = pageData?.finalUrl || activeUrl;
    if (!target) return;
    try {
      await navigator.clipboard.writeText(target);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSummarizeInChat = () => {
    if (!onSendToChat || !activeUrl) return;
    const targetUrl = pageData?.finalUrl || activeUrl;
    const pageTitle = pageData?.title || activeEntry?.title || targetUrl;
    const excerpt = pageData?.plainTextExcerpt?.slice(0, 3500);
    const prompt = excerpt
      ? `Summarize the key points from "${pageTitle}" (${targetUrl}):\n\n${excerpt}`
      : `Please search and summarize this webpage: ${targetUrl}`;
    onSendToChat(prompt);
    closeBrowser();
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeBrowser();
      }
    };
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; url?: string; title?: string } | null;
      if (!data || typeof data !== "object") return;
      if (data.type === "RK_AI_NAV" && typeof data.url === "string") {
        const safe = sanitizeHttpUrl(data.url);
        if (safe && safe !== activeUrl) {
          navigateTo(safe, data.title || undefined);
        }
      } else if (data.type === "RK_AI_TITLE" && typeof data.title === "string" && data.title.trim()) {
        setPageTitle(data.title.trim());
      } else if (data.type === "RK_AI_SUMMARIZE") {
        handleSummarizeInChat();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("message", onMessage);
    };
  }, [isOpen, closeBrowser, activeUrl, navigateTo]);

  const renderSegments = (segments: InlineSegment[]) =>
    segments.map((seg, i) => {
      const safeHref = sanitizeHttpUrl(seg.href);
      if (safeHref) {
        return (
          <button
            key={i}
            type="button"
            onClick={() => openLink(safeHref, seg.text)}
            className="text-accent-text underline underline-offset-2 hover:opacity-80 cursor-pointer inline text-left"
          >
            {seg.text}
          </button>
        );
      }
      return <React.Fragment key={i}>{seg.text}</React.Fragment>;
    });

  const displayHost = (() => {
    try {
      return new URL(pageData?.finalUrl || activeUrl).hostname.replace(/^www\./i, "");
    } catch {
      return activeUrl;
    }
  })();

  const isHttps = (pageData?.finalUrl || activeUrl).startsWith("https://");

  return (
    <InAppBrowserContext.Provider value={{ openLink, closeBrowser }}>
      {children}

      {isOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) closeBrowser();
          }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 backdrop-blur-sm p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="In-App Web Window"
        >
          <div className="flex flex-col w-full max-w-5xl h-[94vh] sm:h-[90vh] rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
            {/* Browser Top Toolbar */}
            <div className="border-b border-line bg-surface-raised px-2.5 sm:px-4 py-2.5 flex flex-col gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2">
                {/* Back / Forward / Reload */}
                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={!canGoBack}
                    onClick={handleBack}
                    title="Back"
                    aria-label="Go back"
                    className="h-9 w-9 flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={!canGoForward}
                    onClick={handleForward}
                    title="Forward"
                    aria-label="Go forward"
                    className="h-9 w-9 flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleReload}
                    title="Reload"
                    aria-label="Reload page"
                    className="h-9 w-9 flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
                  </button>
                </div>

                {/* Address Bar */}
                <form onSubmit={handleAddressSubmit} className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 h-9 rounded-full border border-line bg-surface px-3 focus-within:border-accent">
                    {pageData?.faviconUrl ? (
                      <img
                        src={pageData.faviconUrl}
                        alt=""
                        className="w-3.5 h-3.5 rounded-sm shrink-0"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : isHttps ? (
                      <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                    )}
                    <input
                      type="text"
                      value={addressInput}
                      onChange={(e) => setAddressInput(e.target.value)}
                      aria-label="Page URL"
                      className="w-full min-w-0 bg-transparent text-xs text-ink-strong focus:outline-none truncate"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl()}
                      title="Copy URL"
                      aria-label="Copy link"
                      className="text-ink-muted hover:text-ink-strong shrink-0 cursor-pointer"
                    >
                      {copiedUrl ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </form>

                {/* Close */}
                <button
                  type="button"
                  onClick={closeBrowser}
                  aria-label="Close web viewer"
                  className="h-9 w-9 flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong transition cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Second row: Live Web / Reader View Toggle + Proxy Switch + External Fallback */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1 rounded-xl bg-surface p-0.5 border border-line">
                  <button
                    type="button"
                    onClick={() => setViewMode("live")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                      viewMode === "live"
                        ? "bg-accent text-white shadow-xs"
                        : "text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>Live Web</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("reader")}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                      viewMode === "reader"
                        ? "bg-accent text-white shadow-xs"
                        : "text-ink-muted hover:text-ink-strong"
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Reader View</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 min-w-0">
                  {viewMode === "live" && (
                    <button
                      type="button"
                      onClick={() => {
                        setUseProxy((p) => !p);
                        setIframeKey((k) => k + 1);
                      }}
                      title="Toggle between In-App Proxy (works for most blocked sites) and Direct Frame"
                      className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink-strong hover:bg-surface-hover transition whitespace-nowrap cursor-pointer"
                    >
                      {useProxy ? "Mode: Proxy" : "Mode: Direct"}
                    </button>
                  )}
                  <span className="hidden sm:inline text-[11px] text-ink-muted truncate max-w-[180px]">
                    {pageTitle ? `${pageTitle} · ${displayHost}` : displayHost}
                    {pageData?.readTimeMinutes && viewMode === "reader" && !pageData.isImage
                      ? ` · ${pageData.readTimeMinutes} min read`
                      : ""}
                  </span>
                  {sanitizeHttpUrl(pageData?.finalUrl || activeUrl) && (
                    <a
                      href={sanitizeHttpUrl(pageData?.finalUrl || activeUrl) ?? "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open in device browser"
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:text-ink-strong hover:bg-surface-hover transition whitespace-nowrap"
                    >
                      <span className="hidden sm:inline">External</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Viewport Content */}
            {viewMode === "live" ? (
              <div className="flex-1 flex flex-col min-h-0 bg-canvas">
                {(() => {
                  const frameUrl = sanitizeHttpUrl(pageData?.finalUrl || activeUrl);
                  if (!frameUrl) return null;
                  const iframeSrc = useProxy
                    ? `/api/web-proxy?url=${encodeURIComponent(frameUrl)}`
                    : frameUrl;
                  // CRITICAL: Never grant allow-same-origin to proxied third-party HTML so it stays isolated from Rk Ai storage/cookies/API.
                  const sandboxValue = useProxy
                    ? "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
                    : "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin";

                  return (
                    <>
                      <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 bg-surface-raised/80 border-b border-line text-[11px] text-ink-muted">
                        <span className="truncate">
                          {useProxy
                            ? "Viewing through Rk Ai in-app browser. Sites with strict security automatically show a live readable digest."
                            : pageData && !pageData.canEmbed
                              ? "This site blocks direct embedding (refused to connect). Switch back to Proxy mode or Reader View."
                              : "Direct interactive view. If this site appears blank, switch to Proxy mode or Reader View."}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {useProxy && pageData?.canEmbed && (
                            <button
                              type="button"
                              onClick={() => {
                                setUseProxy(false);
                                setIframeKey((k) => k + 1);
                              }}
                              className="underline font-medium text-ink hover:text-accent-text cursor-pointer"
                            >
                              Direct
                            </button>
                          )}
                          {!useProxy && (
                            <button
                              type="button"
                              onClick={() => {
                                setUseProxy(true);
                                setIframeKey((k) => k + 1);
                              }}
                              className="underline font-medium text-ink hover:text-accent-text cursor-pointer"
                            >
                              Proxy
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setViewMode("reader")}
                            className="underline font-medium text-accent-text cursor-pointer"
                          >
                            Reader
                          </button>
                        </div>
                      </div>
                      <iframe
                        key={`${iframeKey}-${useProxy ? "p" : "d"}-${frameUrl}`}
                        src={iframeSrc}
                        title={pageTitle || pageData?.title || activeEntry?.title || "In-App Web Page"}
                        sandbox={sandboxValue}
                        referrerPolicy="no-referrer"
                        className="flex-1 w-full bg-white border-0"
                      />
                    </>
                  );
                })()}
              </div>
            ) : (
              <div
                ref={scrollBodyRef}
                className="flex-1 overflow-y-auto overscroll-contain bg-canvas/35 px-4 sm:px-8 py-6"
              >
                {isLoading && (
                  <div className="max-w-3xl mx-auto space-y-4 py-8">
                    <div className="flex items-center gap-2.5 text-sm text-ink-muted">
                      <Loader2 className="w-4 h-4 animate-spin text-accent-text" />
                      <span>Loading page inside Rk Ai...</span>
                    </div>
                    <div className="h-7 w-3/4 rounded-lg bg-surface-hover animate-pulse" />
                    <div className="h-4 w-1/2 rounded-lg bg-surface-hover animate-pulse" />
                    <div className="h-48 w-full rounded-2xl bg-surface-hover animate-pulse" />
                    <div className="space-y-2.5 pt-2">
                      {[1, 2, 3, 4].map((n) => (
                        <div
                          key={n}
                          className="h-4 w-full rounded bg-surface-hover animate-pulse"
                        />
                      ))}
                    </div>
                  </div>
                )}

                {!isLoading && error && (
                  <div className="max-w-lg mx-auto mt-10 rounded-2xl border border-line bg-surface p-6 text-center space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
                      <AlertTriangle className="w-6 h-6" />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold text-ink-strong">
                        Could not open in Reader View
                      </h3>
                      <p className="text-xs text-ink-muted mt-1.5 leading-relaxed">{error}</p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setViewMode("live")}
                        className="min-h-[38px] px-4 rounded-xl bg-accent text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                      >
                        Try Live Site View
                      </button>
                      <button
                        type="button"
                        onClick={() => void loadPage(activeUrl)}
                        className="min-h-[38px] px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  </div>
                )}

                {!isLoading && !error && pageData && (
                  <article className="max-w-3xl mx-auto space-y-5 pb-8">
                    {/* Header Metadata */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs text-ink-muted">
                        <img
                          src={pageData.faviconUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-4 h-4 rounded-sm shrink-0"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                        />
                        <span className="font-semibold text-ink-strong">
                          {pageData.siteName}
                        </span>
                        {pageData.byline && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{pageData.byline}</span>
                          </>
                        )}
                      </div>
                      <h1 className="font-display text-xl sm:text-3xl font-bold text-ink-strong leading-tight">
                        {pageData.title}
                      </h1>
                      {pageData.description && pageData.description !== pageData.title && (
                        <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
                          {pageData.description}
                        </p>
                      )}
                    </div>

                    {pageData.warning && (
                      <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
                        <span>{pageData.warning}</span>
                        <button
                          type="button"
                          onClick={() => setViewMode("live")}
                          className="font-semibold underline cursor-pointer"
                        >
                          Switch to Live Site
                        </button>
                      </div>
                    )}

                    {/* Hero Image */}
                    {pageData.imageUrl && sanitizeHttpUrl(pageData.imageUrl) && !pageData.isImage && (
                      <img
                        src={pageData.imageUrl}
                        alt={pageData.title}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-96 object-cover rounded-2xl border border-line bg-surface-raised"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    )}

                    {/* Safe Structured Article Blocks */}
                    <div className="space-y-4 text-[15px] leading-relaxed text-ink">
                      {pageData.blocks.map((block, idx) => {
                        if (block.type === "h1") {
                          return (
                            <h2
                              key={idx}
                              className="pt-3 text-xl font-bold text-ink-strong"
                            >
                              {block.text}
                            </h2>
                          );
                        }
                        if (block.type === "h2") {
                          return (
                            <h3
                              key={idx}
                              className="pt-2 text-lg font-semibold text-ink-strong"
                            >
                              {block.text}
                            </h3>
                          );
                        }
                        if (block.type === "h3") {
                          return (
                            <h4
                              key={idx}
                              className="pt-1 text-base font-semibold text-ink-strong"
                            >
                              {block.text}
                            </h4>
                          );
                        }
                        if (block.type === "p") {
                          return (
                            <p key={idx} className="leading-7 text-ink">
                              {renderSegments(block.segments)}
                            </p>
                          );
                        }
                        if (block.type === "li") {
                          return (
                            <div key={idx} className="flex gap-2.5 pl-2 leading-6 text-ink">
                              <span className="text-accent-text font-bold select-none">•</span>
                              <span>{renderSegments(block.segments)}</span>
                            </div>
                          );
                        }
                        if (block.type === "quote") {
                          return (
                            <blockquote
                              key={idx}
                              className="rounded-xl border border-line bg-surface-raised/70 px-4 py-3 text-sm italic text-ink"
                            >
                              {block.text}
                            </blockquote>
                          );
                        }
                        if (block.type === "code") {
                          return (
                            <pre
                              key={idx}
                              className="overflow-x-auto rounded-xl border border-line bg-code-bg p-3.5 text-xs font-mono text-slate-100"
                            >
                              <code>{block.text}</code>
                            </pre>
                          );
                        }
                        if (block.type === "image") {
                          const safeSrc = sanitizeHttpUrl(block.src);
                          if (!safeSrc) return null;
                          return (
                            <img
                              key={idx}
                              src={safeSrc}
                              alt={block.alt}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full max-h-[65vh] object-contain rounded-2xl border border-line bg-surface-raised mx-auto"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = "none";
                              }}
                            />
                          );
                        }
                        return null;
                      })}
                    </div>

                    {/* Links Found on Page (Stay inside the app!) */}
                    {pageData.relatedLinks.length > 0 && (
                      <div className="pt-6 mt-6 border-t border-line space-y-3">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink-muted">
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Links on this page</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {pageData.relatedLinks.map((lnk, idx) => (
                            <button
                              key={`${lnk.url}-${idx}`}
                              type="button"
                              onClick={() => openLink(lnk.url, lnk.title)}
                              className="text-left rounded-xl border border-line bg-surface px-3.5 py-2.5 hover:border-accent-line hover:bg-surface-hover transition cursor-pointer"
                            >
                              <div className="text-xs font-medium text-accent-text truncate">
                                {lnk.title}
                              </div>
                              <div className="text-[11px] text-ink-muted truncate mt-0.5">
                                {lnk.hostname}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </article>
                )}
              </div>
            )}

            {/* Footer Action Bar */}
            <div className="border-t border-line bg-surface-raised px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="text-ink-muted truncate">
                Viewing inside <strong className="text-ink-strong">Rk Ai</strong>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onSendToChat && activeUrl && (
                  <button
                    type="button"
                    onClick={handleSummarizeInChat}
                    className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Summarize in Chat</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeBrowser}
                  className="min-h-[34px] px-3.5 rounded-xl border border-line bg-surface font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </InAppBrowserContext.Provider>
  );
};
