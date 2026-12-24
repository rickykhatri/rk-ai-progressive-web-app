import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  Newspaper,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useSpeechInput } from "../hooks/useSpeechInput";
import { useInAppBrowser } from "./InAppBrowserModal";
import type { BrowserSearchResponse, ImageSearchResult } from "../utils/webSearchEngine";

interface GoogleSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendToChat?: (query: string) => void;
  initialQuery?: string;
}

type SearchTab = "all" | "social" | "news" | "images" | "ai";

export const GoogleSearchModal: React.FC<GoogleSearchModalProps> = ({
  isOpen,
  onClose,
  onSendToChat,
  initialQuery = "",
}) => {
  const { openLink } = useInAppBrowser();
  const [query, setQuery] = useState(initialQuery);
  const [activeTab, setActiveTab] = useState<SearchTab>("all");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(-1);

  const [isSearching, setIsSearching] = useState(false);
  const [searchData, setSearchData] = useState<BrowserSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [aiOverview, setAiOverview] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [showAiOverview, setShowAiOverview] = useState(true);
  const [selectedImage, setSelectedImage] = useState<ImageSearchResult | null>(null);

  const suggestAbortRef = useRef<AbortController | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const {
    isSupported: speechSupported,
    isListening,
    toggle: toggleSpeech,
    stop: stopSpeech,
  } = useSpeechInput((transcript) => {
    const cleaned = transcript.trim();
    if (!cleaned) return;
    setQuery(cleaned);
    setShowSuggestions(false);
    void runSearch(cleaned);
  });

  const runSearch = async (targetQuery: string) => {
    const trimmed = targetQuery.trim();
    if (!trimmed) return;

    setQuery(trimmed);
    setShowSuggestions(false);
    setActiveSuggestionIdx(-1);
    setIsSearching(true);
    setError(null);
    setSelectedImage(null);
    setAiOverview("");

    aiAbortRef.current?.abort();
    const aiController = new AbortController();
    aiAbortRef.current = aiController;

    // 1. Instant Browser-Style SERP results (Web, News, Images, Knowledge Panel, Related)
    const serpPromise = fetch("/api/google-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: trimmed }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || "Web search request failed.");
        }
        return (await res.json()) as BrowserSearchResponse;
      })
      .then((data) => {
        setSearchData(data);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to complete search.");
      })
      .finally(() => {
        setIsSearching(false);
      });

    // 2. Non-blocking AI Overview stream in parallel
    setAiLoading(true);
    void (async () => {
      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: aiController.signal,
          body: JSON.stringify({
            model: "gemini-3.5-flash-lite",
            useSearch: true,
            useMcp: false,
            messages: [
              {
                role: "user",
                text: `Provide a crisp, helpful Google-style AI Overview (2-3 short paragraphs or key bullet points) answering: "${trimmed}"`,
              },
            ],
          }),
        });
        if (!res.ok || !res.body) return;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let textAcc = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split("\n\n");
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            const line = block.split("\n").find((l) => l.startsWith("data: "));
            if (!line) continue;
            try {
              const evt = JSON.parse(line.slice(6)) as { type?: string; text?: string };
              if (evt.type === "delta" && evt.text) {
                textAcc += evt.text;
                setAiOverview(textAcc);
              }
            } catch {
              // ignore chunk parse error
            }
          }
        }
      } catch {
        // ignore abort / network error for optional AI Overview
      } finally {
        setAiLoading(false);
      }
    })();

    await serpPromise;
  };

  useEffect(() => {
    if (isOpen) {
      if (initialQuery.trim()) {
        setQuery(initialQuery.trim());
        void runSearch(initialQuery.trim());
      } else {
        setTimeout(() => inputRef.current?.focus(), 60);
      }
    } else {
      aiAbortRef.current?.abort();
      suggestAbortRef.current?.abort();
      stopSpeech();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !showSuggestions) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, showSuggestions, onClose]);

  // Live Google Autocomplete Suggestions
  useEffect(() => {
    if (!isOpen || !showSuggestions) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }

    const timer = setTimeout(() => {
      suggestAbortRef.current?.abort();
      const controller = new AbortController();
      suggestAbortRef.current = controller;

      fetch(`/api/google-suggest?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then((r) => r.json())
        .then((data: { suggestions?: string[] }) => {
          setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
          setActiveSuggestionIdx(-1);
        })
        .catch(() => {
          // ignore
        });
    }, 160);

    return () => clearTimeout(timer);
  }, [query, isOpen, showSuggestions]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const chosen =
      activeSuggestionIdx >= 0 && suggestions[activeSuggestionIdx]
        ? suggestions[activeSuggestionIdx]
        : query;
    void runSearch(chosen);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestionIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === "Escape") {
      setShowSuggestions(false);
    }
  };

  const googleExternalUrl = `https://www.google.com/search?q=${encodeURIComponent(
    searchData?.query || query.trim()
  )}`;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-search-title"
    >
      <div className="flex flex-col w-full max-w-4xl h-[92vh] sm:h-[88vh] rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Top Browser-Like Google Search Header */}
        <div className="border-b border-line bg-surface-raised px-4 sm:px-5 pt-3.5 pb-0">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
                <Globe className="w-4 h-4" />
              </div>
              <h2
                id="google-search-title"
                className="font-display text-sm sm:text-base font-semibold text-ink-strong truncate"
              >
                Google Web Search
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {(searchData?.query || query.trim()) && (
                <a
                  href={googleExternalUrl}
                  onClick={(e) => {
                    e.preventDefault();
                    openLink(googleExternalUrl, `Google: ${searchData?.query || query.trim()}`);
                  }}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink-strong hover:bg-surface-hover transition"
                >
                  <span>Open Google page</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Google Search"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Search Bar + Autocomplete Dropdown */}
          <form onSubmit={handleSubmit} className="relative flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  isListening
                    ? "Listening... speak your search"
                    : "Search Google or type a question..."
                }
                aria-label="Search Google"
                className="w-full min-h-[44px] rounded-full border border-line bg-surface pl-10 pr-20 text-sm text-ink-strong placeholder:text-ink-muted shadow-2xs focus:border-accent focus:outline-none"
              />
              <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                {query && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setSuggestions([]);
                      inputRef.current?.focus();
                    }}
                    aria-label="Clear search query"
                    className="p-1.5 rounded-full text-ink-muted hover:text-ink-strong cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!speechSupported) {
                      setError("Voice search is not supported in this browser.");
                      return;
                    }
                    setError(null);
                    toggleSpeech();
                  }}
                  title={
                    !speechSupported
                      ? "Voice search unavailable in this browser"
                      : isListening
                        ? "Stop voice search"
                        : "Search by voice"
                  }
                  aria-label={isListening ? "Stop voice search" : "Search by voice"}
                  className={`p-1.5 rounded-full transition cursor-pointer ${
                    isListening
                      ? "bg-rose-500 text-white animate-pulse"
                      : "text-ink-muted hover:bg-surface-hover hover:text-accent-text"
                  }`}
                >
                  {isListening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
              </div>

              {showSuggestions && suggestions.length > 0 && (
                <ul
                  role="listbox"
                  className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 rounded-2xl border border-line bg-surface shadow-xl overflow-hidden py-1.5"
                >
                  {suggestions.map((item, idx) => (
                    <li key={item}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          void runSearch(item);
                        }}
                        className={`w-full flex items-center gap-2.5 px-4 py-2 text-left text-sm transition cursor-pointer ${
                          idx === activeSuggestionIdx
                            ? "bg-surface-hover text-ink-strong"
                            : "text-ink hover:bg-surface-raised"
                        }`}
                      >
                        <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                        <span className="truncate">{item}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <button
              type="submit"
              disabled={isSearching || !query.trim()}
              className="min-h-[44px] px-5 rounded-full bg-accent text-white font-medium text-sm hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shrink-0"
            >
              {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Search"}
            </button>
          </form>

          {/* Google Search Tabs: All | Social | News | Images | AI Overview */}
          <div className="flex items-center gap-1 mt-3 overflow-x-auto no-scrollbar">
            {(
              [
                { id: "all", label: "All", icon: <Search className="w-3.5 h-3.5" /> },
                {
                  id: "social",
                  label: `Social${searchData?.socialResults?.length ? ` (${searchData.socialResults.length})` : ""}`,
                  icon: <Users className="w-3.5 h-3.5" />,
                },
                {
                  id: "news",
                  label: `News${searchData?.newsResults.length ? ` (${searchData.newsResults.length})` : ""}`,
                  icon: <Newspaper className="w-3.5 h-3.5" />,
                },
                {
                  id: "images",
                  label: `Images${searchData?.imageResults.length ? ` (${searchData.imageResults.length})` : ""}`,
                  icon: <ImageIcon className="w-3.5 h-3.5" />,
                },
                { id: "ai", label: "AI Overview", icon: <Sparkles className="w-3.5 h-3.5" /> },
              ] as Array<{ id: SearchTab; label: string; icon: React.ReactNode }>
            ).map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border-b-2 transition cursor-pointer whitespace-nowrap ${
                    selected
                      ? "border-accent text-accent-text font-semibold"
                      : "border-transparent text-ink-muted hover:text-ink-strong"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search Results Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5 bg-canvas/30">
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-4 text-sm text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          {isSearching && !searchData && (
            <div className="space-y-3 py-4">
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <Loader2 className="w-4 h-4 animate-spin text-accent-text" />
                <span>Searching live web results...</span>
              </div>
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="rounded-xl border border-line bg-surface p-4 space-y-2 animate-pulse"
                >
                  <div className="h-3 w-40 rounded bg-surface-hover" />
                  <div className="h-4 w-72 rounded bg-surface-hover" />
                  <div className="h-3 w-full rounded bg-surface-hover" />
                </div>
              ))}
            </div>
          )}

          {/* ALL TAB (Real Browser SERP Layout) */}
          {activeTab === "all" && searchData && (
            <div className="space-y-5">
              {/* Instant Live Weather/Crypto/Forex Box */}
              {searchData.liveAnswerBox && (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm text-ink-strong whitespace-pre-wrap">
                  <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mb-1">
                    Live answer
                  </div>
                  {searchData.liveAnswerBox}
                </div>
              )}

              {/* Compact AI Overview Card (mirrors Google Search AI Overview) */}
              {(aiLoading || aiOverview) && (
                <div className="rounded-2xl border border-accent-line bg-surface p-4 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-accent-text">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>AI Overview</span>
                      {aiLoading && <Loader2 className="w-3 h-3 animate-spin ml-1" />}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAiOverview((v) => !v)}
                      className="text-xs text-ink-muted hover:text-ink-strong flex items-center gap-1 cursor-pointer"
                    >
                      <span>{showAiOverview ? "Collapse" : "Expand"}</span>
                      {showAiOverview ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  {showAiOverview && (
                    <div className="mt-2.5 text-sm text-ink leading-relaxed whitespace-pre-wrap">
                      {aiOverview || "Generating quick overview..."}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
                {/* Main Organic Web Results Column */}
                <div className="lg:col-span-2 space-y-3.5">
                  {searchData.webResults.length > 0 ? (
                    searchData.webResults.map((item, idx) => (
                      <article
                        key={`${item.url}-${idx}`}
                        className="rounded-xl border border-line bg-surface p-4 hover:border-accent-line transition"
                      >
                        <a
                          href={item.url}
                          onClick={(e) => {
                            e.preventDefault();
                            openLink(item.url, item.title);
                          }}
                          className="group block cursor-pointer"
                        >
                          <div className="flex items-center gap-2 text-xs text-ink-muted mb-1">
                            <img
                              src={item.faviconUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-4 h-4 rounded-sm shrink-0 bg-surface-raised"
                              loading="lazy"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = "none";
                              }}
                            />
                            <span className="font-medium text-ink truncate">
                              {item.hostname}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate opacity-80">{item.displayUrl}</span>
                          </div>
                          <h3 className="text-[16px] font-medium text-accent-text group-hover:underline leading-snug">
                            {item.title}
                          </h3>
                        </a>
                        <p className="mt-1.5 text-xs sm:text-[13px] text-ink-muted leading-relaxed line-clamp-3">
                          {item.snippet}
                        </p>
                      </article>
                    ))
                  ) : (
                    <div className="rounded-xl border border-line bg-surface p-6 text-center text-sm text-ink-muted">
                      No direct web links returned for this query. Try checking the{" "}
                      <button
                        type="button"
                        onClick={() => setActiveTab("news")}
                        className="text-accent-text underline cursor-pointer"
                      >
                        News
                      </button>{" "}
                      or{" "}
                      <a
                        href={googleExternalUrl}
                        onClick={(e) => {
                          e.preventDefault();
                          openLink(googleExternalUrl, `Google: ${searchData?.query || query.trim()}`);
                        }}
                        className="text-accent-text underline cursor-pointer"
                      >
                        Google.com
                      </a>{" "}
                      tab.
                    </div>
                  )}
                </div>

                {/* Knowledge Panel Sidebar */}
                {searchData.knowledgeCard && (
                  <aside className="rounded-2xl border border-line bg-surface p-4 space-y-3">
                    {searchData.knowledgeCard.imageUrl && (
                      <img
                        src={searchData.knowledgeCard.imageUrl}
                        alt={searchData.knowledgeCard.title}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-44 object-cover rounded-xl border border-line"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    )}
                    <div>
                      <div className="text-xs font-medium text-ink-muted">
                        Knowledge panel · {searchData.knowledgeCard.sourceLabel}
                      </div>
                      <h3 className="text-base font-bold text-ink-strong mt-0.5">
                        {searchData.knowledgeCard.title}
                      </h3>
                      <p className="text-xs text-ink leading-relaxed mt-2 line-clamp-6">
                        {searchData.knowledgeCard.description}
                      </p>
                    </div>
                    <a
                      href={searchData.knowledgeCard.url}
                      onClick={(e) => {
                        e.preventDefault();
                        openLink(searchData.knowledgeCard!.url, searchData.knowledgeCard!.title);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-text hover:underline cursor-pointer"
                    >
                      <span>Read more on Wikipedia</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </aside>
                )}
              </div>

              {/* People Also Search For */}
              {searchData.relatedQueries.length > 0 && (
                <div className="pt-2">
                  <div className="text-xs font-semibold text-ink-muted mb-2">
                    People also search for
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {searchData.relatedQueries.map((rq) => (
                      <button
                        key={rq}
                        type="button"
                        onClick={() => void runSearch(rq)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:border-accent-line hover:bg-surface-hover transition cursor-pointer"
                      >
                        <Search className="w-3 h-3 text-ink-muted" />
                        <span>{rq}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* SOCIAL & GLOBAL NETWORK TAB */}
          {activeTab === "social" && searchData && (
            <div className="space-y-3">
              {searchData.socialResults && searchData.socialResults.length > 0 ? (
                searchData.socialResults.map((item, idx) => (
                  <article
                    key={`${item.url}-${idx}`}
                    className="rounded-xl border border-line bg-surface p-4 hover:border-accent-line transition"
                  >
                    <a
                      href={item.url}
                      onClick={(e) => {
                        e.preventDefault();
                        openLink(item.url, item.title);
                      }}
                      className="group block cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2 text-xs text-ink-muted min-w-0">
                          <img
                            src={item.faviconUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-4 h-4 rounded-sm shrink-0 bg-surface-raised"
                            loading="lazy"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = "none";
                            }}
                          />
                          <span className="font-semibold text-ink-strong">
                            {item.platform}
                          </span>
                          {item.handle && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate text-accent-text">{item.handle}</span>
                            </>
                          )}
                        </div>
                        <ExternalLink className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </div>
                      <h3 className="text-[15px] font-medium text-accent-text group-hover:underline leading-snug">
                        {item.title}
                      </h3>
                    </a>
                    <p className="mt-1.5 text-xs sm:text-[13px] text-ink-muted leading-relaxed line-clamp-3">
                      {item.snippet}
                    </p>
                  </article>
                ))
              ) : (
                <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
                  No public social profiles matched &ldquo;{searchData.query}&rdquo;. Try searching a person, brand, company, or @handle.
                </div>
              )}
            </div>
          )}

          {/* NEWS TAB */}
          {activeTab === "news" && searchData && (
            <div className="space-y-3">
              {searchData.newsResults.length > 0 ? (
                searchData.newsResults.map((news, idx) => (
                  <a
                    key={`${news.url}-${idx}`}
                    href={news.url}
                    onClick={(e) => {
                      e.preventDefault();
                      openLink(news.url, news.title);
                    }}
                    className="group flex items-start justify-between gap-3 rounded-xl border border-line bg-surface p-4 hover:border-accent-line transition cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-ink-muted mb-1">
                        <img
                          src={news.faviconUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-4 h-4 rounded-sm shrink-0"
                          loading="lazy"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = "none";
                          }}
                        />
                        <span className="font-semibold text-ink-strong">{news.publisher}</span>
                        {news.pubDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{news.pubDate}</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-sm sm:text-[15px] font-medium text-ink-strong group-hover:text-accent-text group-hover:underline">
                        {news.title}
                      </h3>
                    </div>
                    <ExternalLink className="w-4 h-4 text-ink-muted shrink-0 mt-1" />
                  </a>
                ))
              ) : (
                <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
                  No recent news articles found for &ldquo;{searchData.query}&rdquo;.
                </div>
              )}
            </div>
          )}

          {/* IMAGES TAB */}
          {activeTab === "images" && searchData && (
            <div className="space-y-4">
              {selectedImage && (
                <div className="rounded-2xl border border-line bg-surface p-4 flex flex-col sm:flex-row gap-4 items-center">
                  <img
                    src={selectedImage.fullUrl}
                    alt={selectedImage.title}
                    referrerPolicy="no-referrer"
                    className="max-h-64 rounded-xl object-contain bg-surface-raised"
                  />
                  <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                    <div className="text-sm font-semibold text-ink-strong">
                      {selectedImage.title}
                    </div>
                    <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                      <a
                        href={selectedImage.sourceUrl}
                        onClick={(e) => {
                          e.preventDefault();
                          openLink(selectedImage.sourceUrl, selectedImage.title);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover transition cursor-pointer"
                      >
                        <span>Open Source</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setSelectedImage(null)}
                        className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                      >
                        Close Preview
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {searchData.imageResults.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {searchData.imageResults.map((img, idx) => (
                    <button
                      key={`${img.thumbUrl}-${idx}`}
                      type="button"
                      onClick={() => setSelectedImage(img)}
                      className="group overflow-hidden rounded-xl border border-line bg-surface text-left hover:border-accent-line transition cursor-pointer"
                    >
                      <div className="aspect-4/3 w-full overflow-hidden bg-surface-raised">
                        <img
                          src={img.thumbUrl}
                          alt={img.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      </div>
                      <div className="p-2 text-[11px] font-medium text-ink truncate">
                        {img.title}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
                  No matching images found. Try broader keywords.
                </div>
              )}
            </div>
          )}

          {/* AI OVERVIEW TAB */}
          {activeTab === "ai" && (
            <div className="rounded-2xl border border-line bg-surface p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-accent-text">
                <Sparkles className="w-4 h-4" />
                <span>AI Search Overview</span>
                {aiLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              </div>
              <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                {aiOverview || (aiLoading ? "Researching answer..." : "Search any query to generate an AI Overview.")}
              </div>
              {onSendToChat && (searchData?.query || query.trim()) && (
                <div className="pt-3 border-t border-line flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onSendToChat(`Explain more about: ${searchData?.query || query.trim()}`);
                      onClose();
                    }}
                    className="min-h-[36px] px-3.5 rounded-xl bg-accent text-xs font-medium text-white hover:bg-accent-hover transition cursor-pointer"
                  >
                    Ask Follow-up in Chat &rarr;
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Empty State */}
          {!isSearching && !searchData && !error && (
            <div className="flex flex-col items-center justify-center py-14 text-center text-ink-muted">
              <Globe className="w-11 h-11 mb-3 opacity-35" />
              <p className="text-base font-semibold text-ink-strong">
                Search the global web &amp; social networks inside Rk Ai
              </p>
              <p className="text-xs mt-1.5 max-w-md">
                Fetch details across Facebook, X/Twitter, LinkedIn, Instagram, YouTube, GitHub, Reddit, news, images, and knowledge cards.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {[
                  "Satya Nadella LinkedIn & X",
                  "Latest AI news today",
                  "Cristiano Ronaldo Instagram & Facebook",
                  "Bitcoin price today",
                ].map(
                  (sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => void runSearch(sample)}
                      className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:border-accent-line hover:bg-surface-hover transition cursor-pointer"
                    >
                      {sample}
                    </button>
                  )
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-line px-4 sm:px-5 py-3 bg-surface-raised flex items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-3">
            <span>Free Real-Time Web Search</span>
            {onSendToChat && (searchData?.query || query.trim()) && (
              <button
                type="button"
                onClick={() => {
                  onSendToChat(`Search and summarize in detail: ${searchData?.query || query.trim()}`);
                  onClose();
                }}
                className="text-accent-text font-medium hover:underline cursor-pointer"
              >
                Continue in Chat &rarr;
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            {(searchData?.query || query.trim()) && (
              <a
                href={googleExternalUrl}
                onClick={(e) => {
                  e.preventDefault();
                  openLink(googleExternalUrl, `Google: ${searchData?.query || query.trim()}`);
                }}
                className="sm:hidden inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink cursor-pointer"
              >
                <span>Google.com</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-4 rounded-xl border border-line bg-surface font-medium text-ink hover:bg-surface-hover transition cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
