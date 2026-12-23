import React, { useEffect, useState } from "react";
import { ExternalLink, Globe, Loader2, Search, X } from "lucide-react";

interface SearchResultItem {
  title: string;
  snippet: string;
  url: string;
  publisher?: string;
}

interface GoogleSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSendToChat?: (query: string) => void;
  initialQuery?: string;
}

export const GoogleSearchModal: React.FC<GoogleSearchModalProps> = ({
  isOpen,
  onClose,
  onSendToChat,
  initialQuery = "",
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [aiSummary, setAiSummary] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && initialQuery.trim()) {
      setQuery(initialQuery.trim());
    }
  }, [isOpen, initialQuery]);

  if (!isOpen) return null;

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setIsSearching(true);
    setError(null);
    setResults([]);
    setAiSummary("");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "gemini-3.5-flash-lite",
          useSearch: true,
          messages: [
            {
              role: "user",
              text: `Search the web and provide a comprehensive, clear, structured summary of current information, facts, and latest updates for: "${trimmed}". Also highlight key links and sources.`,
            },
          ],
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to fetch live web search results.");
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response stream.");

      const decoder = new TextDecoder();
      let accumulatedText = "";
      const collectedSources: SearchResultItem[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6)) as {
                type?: string;
                text?: string;
                sources?: Array<{ url: string; title?: string }>;
                error?: string;
              };

              if (data.type === "delta" && data.text) {
                accumulatedText += data.text;
                setAiSummary(accumulatedText);
              } else if (data.type === "sources" && Array.isArray(data.sources)) {
                for (const s of data.sources) {
                  if (s.url && !collectedSources.some((item) => item.url === s.url)) {
                    const parsedUrl = new URL(s.url);
                    collectedSources.push({
                      title: s.title || parsedUrl.hostname,
                      snippet: `Source from ${parsedUrl.hostname}`,
                      url: s.url,
                      publisher: parsedUrl.hostname,
                    });
                  }
                }
                setResults([...collectedSources]);
              } else if (data.type === "error" && data.error) {
                setError(data.error);
              }
            } catch {
              // ignore parse errors
            }
          }
        }
      }

      if (collectedSources.length === 0) {
        collectedSources.push({
          title: `Google Search: ${trimmed}`,
          snippet: `Explore live web results and updates for "${trimmed}"`,
          url: `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`,
          publisher: "Google Search",
        });
        setResults(collectedSources);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fadeIn"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-search-title"
    >
      <div className="flex flex-col w-full max-w-2xl max-h-[85vh] rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4 bg-surface-raised">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="google-search-title"
                className="font-display text-base font-semibold text-ink-strong"
              >
                Search Anything on Google
              </h2>
              <p className="text-xs text-ink-muted">
                Live real-time web grounding, news, facts &amp; sources
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search Input Bar */}
        <div className="p-4 border-b border-line bg-surface">
          <form onSubmit={handleSearch} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search anything on the web (e.g. latest tech news, weather, stock prices)..."
                aria-label="Search query"
                autoFocus
                className="w-full min-h-[44px] rounded-xl border border-line bg-surface-raised pl-10 pr-4 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching || !query.trim()}
              className="min-h-[44px] px-5 rounded-xl bg-accent text-white font-medium text-sm hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer shrink-0"
            >
              {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : "Search"}
            </button>
          </form>
        </div>

        {/* Results Area */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-4 text-sm text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          {isSearching && !aiSummary && (
            <div className="flex flex-col items-center justify-center py-12 text-ink-muted space-y-3">
              <Loader2 className="w-8 h-8 animate-spin text-accent-text" />
              <p className="text-sm font-medium">Searching live web &amp; gathering sources...</p>
            </div>
          )}

          {aiSummary && (
            <div className="rounded-2xl border border-line bg-surface-raised p-4">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-accent-text mb-2">
                <Globe className="w-3.5 h-3.5" />
                <span>AI Live Summary</span>
              </div>
              <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                {aiSummary}
              </div>
              {onSendToChat && (
                <div className="mt-3 pt-3 border-t border-line flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onSendToChat(`Tell me more about: ${query}`);
                      onClose();
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-accent-soft text-xs font-semibold text-accent-text hover:bg-accent-soft/80 transition cursor-pointer"
                  >
                    Continue in Chat &rarr;
                  </button>
                </div>
              )}
            </div>
          )}

          {results.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-ink-muted tracking-wide uppercase px-0.5">
                Verified Sources &amp; Links
              </h3>
              <div className="grid gap-2">
                {results.map((item, idx) => (
                  <a
                    key={idx}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-start justify-between gap-3 rounded-xl border border-line bg-surface p-3.5 hover:border-accent-line hover:bg-surface-raised transition"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-accent-text truncate group-hover:underline">
                        {item.publisher || new URL(item.url).hostname}
                      </div>
                      <div className="text-sm font-medium text-ink-strong truncate mt-0.5">
                        {item.title}
                      </div>
                      <div className="text-xs text-ink-muted truncate mt-0.5">
                        {item.url}
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-ink-muted group-hover:text-ink-strong shrink-0 mt-1" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {!isSearching && !aiSummary && !error && (
            <div className="flex flex-col items-center justify-center py-12 text-center text-ink-muted">
              <Globe className="w-10 h-10 mb-2 opacity-40" />
              <p className="text-sm font-medium">Type any topic above to search live on Google.</p>
              <p className="text-xs mt-1">Get instant answers, live data, and direct reference links.</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-line px-5 py-3 bg-surface-raised flex items-center justify-between text-xs text-ink-muted">
          <span>Powered by Free Live Web Search</span>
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
  );
};
