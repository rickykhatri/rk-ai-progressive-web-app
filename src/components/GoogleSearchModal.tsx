import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronUp,
  CloudSun,
  ExternalLink,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Newspaper,
  Play,
  Search,
  Sparkles,
  TrendingUp,
  Users,
  Video,
  Volume2,
  X,
} from "lucide-react";
import { useSpeechInput } from "../hooks/useSpeechInput";
import { useInAppBrowser } from "./InAppBrowserModal";
import type { InstantAnswerCard } from "../utils/instantAnswers";
import type {
  BrowserSearchResponse,
  ImageSearchResult,
  VideoSearchResult,
} from "../utils/webSearchEngine";

interface GoogleSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendToChat?: (query: string) => void;
  initialQuery?: string;
}

type SearchTab =
  | "all"
  | "videos"
  | "images"
  | "news"
  | "social"
  | "places"
  | "books"
  | "scholar"
  | "ai";

const InstantAnswerWidget: React.FC<{
  card: InstantAnswerCard;
  onOpenLink: (url: string, title?: string) => void;
}> = ({ card, onOpenLink }) => {
  const playWordAudio = (url: string) => {
    try {
      const audio = new Audio(url);
      void audio.play();
    } catch {
      // ignore playback error
    }
  };

  if (card.kind === "calculator") {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-accent-text mb-2">
          <Calculator className="w-3.5 h-3.5" />
          <span>{card.title}</span>
        </div>
        <div className="text-xs text-ink-muted font-mono">{card.expression} =</div>
        <div className="text-2xl sm:text-3xl font-bold text-ink-strong mt-1 font-mono tracking-tight">
          {card.result}
        </div>
      </div>
    );
  }

  if (card.kind === "unit") {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-2xs">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-accent-text mb-2">
          <ArrowLeftRight className="w-3.5 h-3.5" />
          <span>{card.title}</span>
        </div>
        <div className="flex flex-wrap items-baseline gap-2.5">
          <span className="text-lg font-medium text-ink-muted">{card.inputLabel}</span>
          <span className="text-sm text-ink-muted">=</span>
          <span className="text-2xl sm:text-3xl font-bold text-ink-strong">{card.outputLabel}</span>
        </div>
      </div>
    );
  }

  if (card.kind === "dictionary") {
    return (
      <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-2xl font-bold text-ink-strong capitalize">{card.word}</h3>
            {card.phonetic && <span className="text-sm text-ink-muted">{card.phonetic}</span>}
            {card.audioUrl && (
              <button
                type="button"
                onClick={() => playWordAudio(card.audioUrl!)}
                aria-label={`Pronounce ${card.word}`}
                className="p-1.5 rounded-full border border-line bg-surface-raised hover:bg-surface-hover text-accent-text cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            )}
          </div>
          <span className="text-xs font-medium text-ink-muted">Dictionary</span>
        </div>
        <div className="space-y-2">
          {card.meanings.map((m, idx) => (
            <div key={`${m.partOfSpeech}-${idx}`} className="text-sm">
              <span className="italic text-accent-text font-medium mr-2">{m.partOfSpeech}</span>
              <span className="text-ink-strong">{m.definition}</span>
              {m.example && (
                <p className="text-xs text-ink-muted mt-0.5 italic">&ldquo;{m.example}&rdquo;</p>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (card.kind === "weather") {
    return (
      <div className="rounded-2xl border border-sky-500/30 bg-sky-500/5 p-4 sm:p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-500">
            <CloudSun className="w-7 h-7" />
          </div>
          <div>
            <div className="text-3xl font-bold text-ink-strong leading-none">
              {card.tempC}°C{" "}
              <span className="text-base font-medium text-ink-muted">({card.tempF}°F)</span>
            </div>
            <div className="text-sm font-medium text-ink mt-1">{card.condition}</div>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <div className="text-sm font-semibold text-ink-strong">{card.location}</div>
          <div className="text-xs text-ink-muted mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 sm:justify-end">
            {card.feelsLikeC !== undefined && <span>Feels {card.feelsLikeC}°C</span>}
            {card.humidity !== undefined && <span>Humidity {card.humidity}%</span>}
            {card.windKmh !== undefined && <span>Wind {card.windKmh} km/h</span>}
          </div>
        </div>
      </div>
    );
  }

  if (card.kind === "currency") {
    return (
      <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 sm:p-5 shadow-2xs space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
            Live Currency Exchange
          </span>
          <span>{card.updatedDate}</span>
        </div>
        <div>
          <div className="text-sm text-ink-muted">
            {card.amount.toLocaleString()} {card.from} equals
          </div>
          <div className="text-2xl sm:text-3xl font-bold text-ink-strong mt-0.5">
            {card.converted.toLocaleString(undefined, { maximumFractionDigits: 2 })} {card.to}
          </div>
          <div className="text-xs text-ink-muted mt-1">
            1 {card.from} = {card.rate.toFixed(4)} {card.to}
          </div>
        </div>
        {card.topRates.length > 0 && (
          <div className="flex flex-wrap gap-x-4 gap-y-1 pt-2 border-t border-emerald-500/15 text-xs text-ink">
            {card.topRates.map((r) => (
              <span key={r.code}>
                <span className="text-ink-muted">{r.code}:</span>{" "}
                <strong className="text-ink-strong">{r.value}</strong>
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-2xs space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <TrendingUp className="w-3.5 h-3.5" />
          <span>{card.title}</span>
        </div>
        <a
          href={card.sourceUrl}
          onClick={(e) => {
            e.preventDefault();
            onOpenLink(card.sourceUrl, "CoinGecko Crypto Markets");
          }}
          className="text-xs text-accent-text hover:underline cursor-pointer"
        >
          CoinGecko ↗
        </a>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {card.items.map((c) => {
          const isUp = (c.change24h ?? 0) >= 0;
          return (
            <div key={c.symbol} className="rounded-xl border border-line bg-surface-raised p-2.5">
              <div className="flex items-center justify-between gap-1 text-xs">
                <span className="font-semibold text-ink-strong">{c.symbol}</span>
                {typeof c.change24h === "number" && (
                  <span
                    className={`font-medium ${
                      isUp ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"
                    }`}
                  >
                    {isUp ? "+" : ""}
                    {c.change24h.toFixed(2)}%
                  </span>
                )}
              </div>
              <div className="text-sm font-bold text-ink-strong mt-1">
                ${c.usd.toLocaleString()}
              </div>
              {typeof c.inr === "number" && (
                <div className="text-[11px] text-ink-muted">₹{c.inr.toLocaleString()}</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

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
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchData, setSearchData] = useState<BrowserSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [aiOverview, setAiOverview] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [showAiOverview, setShowAiOverview] = useState(true);
  const [selectedImage, setSelectedImage] = useState<ImageSearchResult | null>(null);
  const [activeVideo, setActiveVideo] = useState<VideoSearchResult | null>(null);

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

    // Refine question queries for precise search outcomes
    const refinedQuery = trimmed
      .replace(/^(?:can you|please|tell me|show me|find out|search for|what is|how do i|who is)\s+/i, "")
      .trim() || trimmed;

    setQuery(trimmed);
    setShowSuggestions(false);
    setActiveSuggestionIdx(-1);
    setIsSearching(true);
    setError(null);
    setSelectedImage(null);
    setActiveVideo(null);
    setAiOverview("");

    aiAbortRef.current?.abort();
    const aiController = new AbortController();
    aiAbortRef.current = aiController;

    const serpPromise = fetch("/api/google-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: refinedQuery, page: 1 }),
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

    // Non-blocking AI Overview stream in parallel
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
                text: `Provide a highly precise, authoritative Google-style AI Overview with direct answers and bullet points for: "${trimmed}"`,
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

  const loadMoreWebResults = async () => {
    if (!searchData || !searchData.hasMoreWeb || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const nextPage = searchData.page + 1;
      const res = await fetch("/api/google-search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchData.query, page: nextPage }),
      });
      if (!res.ok) return;
      const more = (await res.json()) as BrowserSearchResponse;
      setSearchData((prev) => {
        if (!prev) return prev;
        const existing = new Set(prev.webResults.map((w) => w.url));
        const uniqueNew = more.webResults.filter((w) => !existing.has(w.url));
        return {
          ...prev,
          page: nextPage,
          hasMoreWeb: more.hasMoreWeb && uniqueNew.length > 0,
          webResults: [...prev.webResults, ...uniqueNew],
        };
      });
    } catch {
      // ignore pagination failure
    } finally {
      setIsLoadingMore(false);
    }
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
      setActiveVideo(null);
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

  const tabs: Array<{ id: SearchTab; label: string; icon: React.ReactNode }> = [
    { id: "all", label: "All", icon: <Search className="w-3.5 h-3.5" /> },
    {
      id: "videos",
      label: `Videos${searchData?.videoResults?.length ? ` (${searchData.videoResults.length})` : ""}`,
      icon: <Video className="w-3.5 h-3.5" />,
    },
    {
      id: "images",
      label: `Images${searchData?.imageResults?.length ? ` (${searchData.imageResults.length})` : ""}`,
      icon: <ImageIcon className="w-3.5 h-3.5" />,
    },
    {
      id: "news",
      label: `News${searchData?.newsResults?.length ? ` (${searchData.newsResults.length})` : ""}`,
      icon: <Newspaper className="w-3.5 h-3.5" />,
    },
    {
      id: "social",
      label: `Social${searchData?.socialResults?.length ? ` (${searchData.socialResults.length})` : ""}`,
      icon: <Users className="w-3.5 h-3.5" />,
    },
    {
      id: "places",
      label: `Places${searchData?.placeResults?.length ? ` (${searchData.placeResults.length})` : ""}`,
      icon: <MapPin className="w-3.5 h-3.5" />,
    },
    {
      id: "books",
      label: `Books${searchData?.bookResults?.length ? ` (${searchData.bookResults.length})` : ""}`,
      icon: <BookOpen className="w-3.5 h-3.5" />,
    },
    {
      id: "scholar",
      label: `Scholar${searchData?.scholarResults?.length ? ` (${searchData.scholarResults.length})` : ""}`,
      icon: <GraduationCap className="w-3.5 h-3.5" />,
    },
    { id: "ai", label: "AI Overview", icon: <Sparkles className="w-3.5 h-3.5" /> },
  ];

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
      <div className="flex flex-col w-full max-w-5xl h-[92vh] sm:h-[88vh] rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Header */}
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
                Global Web Search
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
                aria-label="Close Web Search"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover hover:text-ink-strong cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Search Input */}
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
                    : "Search web, videos, images, places, books, math, weather, social..."
                }
                aria-label="Search the web"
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
                  {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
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

          {/* Vertical Search Tabs */}
          <div className="flex items-center gap-1 mt-3 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-2.5 text-xs font-medium border-b-2 transition cursor-pointer whitespace-nowrap ${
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

        {/* Body */}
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
                <span>Searching web, videos, images, news, social, places &amp; more...</span>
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

          {/* ALL TAB */}
          {activeTab === "all" && searchData && (
            <div className="space-y-5">
              {/* Zero-Click Instant Answer Card */}
              {searchData.instantAnswer && (
                <InstantAnswerWidget card={searchData.instantAnswer} onOpenLink={openLink} />
              )}

              {/* AI Overview */}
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
                            <span className="font-medium text-ink truncate">{item.hostname}</span>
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
                          openLink(googleExternalUrl, `Google: ${searchData.query}`);
                        }}
                        className="text-accent-text underline cursor-pointer"
                      >
                        Google.com
                      </a>{" "}
                      page.
                    </div>
                  )}

                  {/* Quick Video Strip inside All Tab */}
                  {searchData.videoResults.length > 0 && (
                    <div className="pt-2 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                          <Video className="w-3.5 h-3.5" />
                          Videos
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveTab("videos")}
                          className="text-xs font-medium text-accent-text hover:underline cursor-pointer"
                        >
                          See all videos &rarr;
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {searchData.videoResults.slice(0, 3).map((vid) => (
                          <button
                            key={vid.youtubeId}
                            type="button"
                            onClick={() => {
                              setActiveVideo(vid);
                              setActiveTab("videos");
                            }}
                            className="group rounded-xl border border-line bg-surface overflow-hidden text-left hover:border-accent-line transition cursor-pointer"
                          >
                            <div className="relative aspect-video bg-black">
                              <img
                                src={vid.thumbUrl}
                                alt={vid.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover group-hover:opacity-90 transition"
                              />
                              <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-black/75 text-white">
                                  <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                                </span>
                              </div>
                              {vid.duration && (
                                <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
                                  {vid.duration}
                                </span>
                              )}
                            </div>
                            <div className="p-2">
                              <div className="text-xs font-medium text-ink-strong line-clamp-2 leading-snug">
                                {vid.title}
                              </div>
                              <div className="text-[11px] text-ink-muted truncate mt-0.5">
                                {vid.channel}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Load More Web Results */}
                  {searchData.hasMoreWeb && (
                    <div className="pt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() => void loadMoreWebResults()}
                        disabled={isLoadingMore}
                        className="min-h-[40px] px-6 rounded-full border border-line bg-surface text-xs font-semibold text-ink-strong hover:border-accent-line hover:bg-surface-hover transition disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
                      >
                        {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>{isLoadingMore ? "Loading more..." : "More web results"}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Right Sidebar: Knowledge Panel + Quick Images Preview */}
                <div className="space-y-4">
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

                  {searchData.imageResults.length > 0 && (
                    <div className="rounded-2xl border border-line bg-surface p-3.5 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink-muted">Images</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab("images")}
                          className="text-accent-text hover:underline cursor-pointer"
                        >
                          View all
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {searchData.imageResults.slice(0, 4).map((img, i) => (
                          <button
                            key={`${img.thumbUrl}-${i}`}
                            type="button"
                            onClick={() => {
                              setSelectedImage(img);
                              setActiveTab("images");
                            }}
                            className="aspect-square overflow-hidden rounded-lg bg-surface-raised border border-line cursor-pointer"
                          >
                            <img
                              src={img.thumbUrl}
                              alt={img.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover hover:scale-105 transition-transform"
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* People Also Ask */}
              {searchData.peopleAlsoAsk.length > 0 && (
                <div className="rounded-2xl border border-line bg-surface p-4 space-y-2">
                  <div className="text-xs font-semibold text-ink-muted">People also ask</div>
                  <div className="divide-y divide-line">
                    {searchData.peopleAlsoAsk.map((pq) => (
                      <button
                        key={pq}
                        type="button"
                        onClick={() => void runSearch(pq)}
                        className="w-full flex items-center justify-between gap-2 py-2.5 text-left text-sm text-ink-strong hover:text-accent-text transition cursor-pointer"
                      >
                        <span className="capitalize">{pq}</span>
                        <Search className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Related Searches */}
              {searchData.relatedQueries.length > 0 && (
                <div className="pt-1">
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

          {/* VIDEOS TAB */}
          {activeTab === "videos" && searchData && (
            <div className="space-y-4">
              {activeVideo && (
                <div className="rounded-2xl border border-line bg-surface overflow-hidden">
                  <div className="aspect-video w-full bg-black">
                    <iframe
                      src={`https://www.youtube.com/embed/${activeVideo.youtubeId}?autoplay=1&rel=0`}
                      title={activeVideo.title}
                      className="w-full h-full border-0"
                      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                  </div>
                  <div className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-ink-strong truncate">
                        {activeVideo.title}
                      </h3>
                      <p className="text-xs text-ink-muted">
                        {[activeVideo.channel, activeVideo.views, activeVideo.duration]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={activeVideo.url}
                        onClick={(e) => {
                          e.preventDefault();
                          openLink(activeVideo.url, activeVideo.title);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                      >
                        <span>YouTube</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setActiveVideo(null)}
                        className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                      >
                        Close Player
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {searchData.videoResults.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {searchData.videoResults.map((vid) => (
                    <article
                      key={vid.youtubeId}
                      className="group rounded-xl border border-line bg-surface overflow-hidden hover:border-accent-line transition"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveVideo(vid)}
                        className="block w-full text-left cursor-pointer"
                      >
                        <div className="relative aspect-video bg-black">
                          <img
                            src={vid.thumbUrl}
                            alt={vid.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:opacity-90 transition"
                          />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/15 transition">
                            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/75 text-white">
                              <Play className="w-4 h-4 fill-white ml-0.5" />
                            </span>
                          </div>
                          {vid.duration && (
                            <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-[11px] font-medium text-white">
                              {vid.duration}
                            </span>
                          )}
                        </div>
                        <div className="p-3">
                          <h3 className="text-sm font-medium text-ink-strong line-clamp-2 group-hover:text-accent-text">
                            {vid.title}
                          </h3>
                          <div className="text-xs text-ink-muted mt-1 truncate">
                            {[vid.channel, vid.views].filter(Boolean).join(" · ")}
                          </div>
                        </div>
                      </button>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
                  No videos found for &ldquo;{searchData.query}&rdquo;.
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
                    className="max-h-72 rounded-xl object-contain bg-surface-raised"
                  />
                  <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
                    <div className="text-sm font-semibold text-ink-strong">
                      {selectedImage.title}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {[
                        selectedImage.sourceHost,
                        selectedImage.width && selectedImage.height
                          ? `${selectedImage.width} × ${selectedImage.height}`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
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
                        <span>Visit Source</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={selectedImage.fullUrl}
                        onClick={(e) => {
                          e.preventDefault();
                          openLink(selectedImage.fullUrl, selectedImage.title);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                      >
                        <span>Full Image</span>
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
                      <div className="p-2">
                        <div className="text-[11px] font-medium text-ink truncate">{img.title}</div>
                        {img.sourceHost && (
                          <div className="text-[10px] text-ink-muted truncate">
                            {img.sourceHost}
                          </div>
                        )}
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

          {/* SOCIAL TAB */}
          {activeTab === "social" && searchData && (
            <div className="space-y-3">
              {searchData.socialResults?.length > 0 ? (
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
                          <span className="font-semibold text-ink-strong">{item.platform}</span>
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
                  No public social profiles matched &ldquo;{searchData.query}&rdquo;. Try searching
                  a person, brand, company, or @handle.
                </div>
              )}
            </div>
          )}

          {/* PLACES TAB */}
          {activeTab === "places" && searchData && (
            <div className="space-y-3">
              {searchData.placeResults.length > 0 ? (
                searchData.placeResults.map((place, idx) => (
                  <article
                    key={`${place.lat}-${place.lon}-${idx}`}
                    className="rounded-xl border border-line bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-accent-line transition"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
                        <MapPin className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-[15px] font-semibold text-ink-strong">
                          {place.name}
                        </h3>
                        <p className="text-xs text-ink-muted line-clamp-2 mt-0.5">
                          {place.displayName}
                        </p>
                        <p className="text-[11px] text-ink-muted mt-1 capitalize">
                          {place.category} · {Number(place.lat).toFixed(4)},{" "}
                          {Number(place.lon).toFixed(4)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={place.mapsUrl}
                        onClick={(e) => {
                          e.preventDefault();
                          openLink(place.mapsUrl, `${place.name} — Google Maps`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover transition cursor-pointer"
                      >
                        <span>Google Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={place.osmUrl}
                        onClick={(e) => {
                          e.preventDefault();
                          openLink(place.osmUrl, `${place.name} — Map`);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                      >
                        <span>Map</span>
                      </a>
                    </div>
                  </article>
                ))
              ) : (
                <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
                  No places or locations matched &ldquo;{searchData.query}&rdquo;.
                </div>
              )}
            </div>
          )}

          {/* BOOKS TAB */}
          {activeTab === "books" && searchData && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {searchData.bookResults.length > 0 ? (
                searchData.bookResults.map((book, idx) => (
                  <a
                    key={`${book.url}-${idx}`}
                    href={book.url}
                    onClick={(e) => {
                      e.preventDefault();
                      openLink(book.url, book.title);
                    }}
                    className="group flex gap-3.5 rounded-xl border border-line bg-surface p-3.5 hover:border-accent-line transition cursor-pointer"
                  >
                    <div className="w-16 h-24 rounded-lg bg-surface-raised border border-line overflow-hidden shrink-0 flex items-center justify-center">
                      {book.coverUrl ? (
                        <img
                          src={book.coverUrl}
                          alt={book.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <BookOpen className="w-6 h-6 text-ink-muted opacity-40" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-semibold text-ink-strong group-hover:text-accent-text line-clamp-2">
                        {book.title}
                      </h3>
                      <p className="text-xs text-ink mt-1 truncate">{book.author}</p>
                      <p className="text-[11px] text-ink-muted mt-1">
                        {[
                          book.year ? `First published ${book.year}` : "",
                          book.editionCount ? `${book.editionCount} editions` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </a>
                ))
              ) : (
                <div className="sm:col-span-2 rounded-xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
                  No books found for &ldquo;{searchData.query}&rdquo;.
                </div>
              )}
            </div>
          )}

          {/* SCHOLAR TAB */}
          {activeTab === "scholar" && searchData && (
            <div className="space-y-3">
              {searchData.scholarResults.length > 0 ? (
                searchData.scholarResults.map((paper, idx) => (
                  <a
                    key={`${paper.url}-${idx}`}
                    href={paper.url}
                    onClick={(e) => {
                      e.preventDefault();
                      openLink(paper.url, paper.title);
                    }}
                    className="group block rounded-xl border border-line bg-surface p-4 hover:border-accent-line transition cursor-pointer"
                  >
                    <h3 className="text-sm sm:text-[15px] font-medium text-accent-text group-hover:underline leading-snug">
                      {paper.title}
                    </h3>
                    <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-1">
                      {paper.authors} · {paper.venue}
                      {paper.year ? ` (${paper.year})` : ""}
                    </p>
                    {typeof paper.citedBy === "number" && (
                      <p className="text-[11px] text-ink-muted mt-1">
                        Cited by {paper.citedBy.toLocaleString()}
                      </p>
                    )}
                  </a>
                ))
              ) : (
                <div className="rounded-xl border border-line bg-surface p-8 text-center text-sm text-ink-muted">
                  No research papers found for &ldquo;{searchData.query}&rdquo;.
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
                {aiOverview ||
                  (aiLoading
                    ? "Researching answer..."
                    : "Search any query to generate an AI Overview.")}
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
                Search everything across the global web inside Rk Ai
              </p>
              <p className="text-xs mt-1.5 max-w-lg">
                Web pages, Videos, Images, News, Social Profiles, Places &amp; Maps, Books, Research
                Papers, Calculator, Unit Conversions, Dictionary, Weather, Currency &amp; Crypto —
                all free.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {[
                  "India cricket schedule",
                  "weather in Mumbai",
                  "100 USD to INR",
                  "define serendipity",
                  "Satya Nadella",
                  "Eiffel Tower",
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => void runSearch(sample)}
                    className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs font-medium text-ink hover:border-accent-line hover:bg-surface-hover transition cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-line px-4 sm:px-5 py-3 bg-surface-raised flex items-center justify-between gap-3 text-xs text-ink-muted">
          <div className="flex items-center gap-3">
            <span>Free Multi-Source Web Search</span>
            {onSendToChat && (searchData?.query || query.trim()) && (
              <button
                type="button"
                onClick={() => {
                  onSendToChat(
                    `Search and summarize in detail: ${searchData?.query || query.trim()}`
                  );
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
