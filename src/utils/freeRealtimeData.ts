import {
  extractEntityFromSocialQuery,
  isSocialOrGlobalEntityQuery,
  runGlobalSocialLookup,
} from "./globalSocialLookup.ts";
import {
  resolveInstantAnswer,
  type InstantAnswerCard,
} from "./instantAnswers.ts";
import {
  fetchBooksResults,
  fetchDuckDuckGoWebResults,
  fetchPlacesResults,
  fetchScholarResults,
  fetchYouTubeVideoResults,
} from "./webSearchEngine.ts";

export interface RealtimeSource {
  title: string;
  url: string;
}

export interface RealtimeDataResult {
  hasData: boolean;
  contextText: string;
  sources: RealtimeSource[];
  fallbackMarkdown?: string;
}

function cleanHtml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Primary real organic web search via DuckDuckGo HTML, falling back to Bing RSS if empty.
 */
async function fetchWebResults(
  query: string
): Promise<{
  lines: string[];
  sources: RealtimeSource[];
  items: Array<{ title: string; url: string; snippet: string }>;
}> {
  try {
    const ddg = await fetchDuckDuckGoWebResults(query, 1);
    if (ddg.length > 0) {
      const top = ddg.slice(0, 8);
      return {
        lines: top.map((r) => `• ${r.title}: ${r.snippet} (${r.url})`),
        sources: top.map((r) => ({ title: r.title, url: r.url })),
        items: top.map((r) => ({ title: r.title, url: r.url, snippet: r.snippet })),
      };
    }
  } catch {
    // fall back to Bing RSS
  }

  const lines: string[] = [];
  const sources: RealtimeSource[] = [];
  const items: Array<{ title: string; url: string; snippet: string }> = [];

  try {
    const searchUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=8`;
    const res = await fetch(searchUrl, {
      signal: AbortSignal.timeout(3200),
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
    });
    if (!res.ok) return { lines, sources, items };

    const xml = await res.text();
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    const seen = new Set<string>();

    for (const match of xml.matchAll(itemRegex)) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const descMatch = block.match(/<description>([\s\S]*?)<\/description>/);

      const title = titleMatch ? cleanHtml(titleMatch[1]) : "";
      const url = linkMatch ? cleanHtml(linkMatch[1]) : "";
      const snippet = descMatch ? cleanHtml(descMatch[1]) : "";

      if (
        !title ||
        !url ||
        !url.startsWith("http") ||
        seen.has(url) ||
        /translate\.google\.|bing\.com\/search/i.test(url)
      ) {
        continue;
      }
      seen.add(url);

      lines.push(`• ${title}: ${snippet || title} (${url})`);
      sources.push({ title, url });
      items.push({ title, url, snippet });
      if (items.length >= 6) break;
    }
  } catch {
    // ignore
  }

  return { lines, sources, items };
}

function formatInstantAnswerContext(card: InstantAnswerCard): {
  text: string;
  markdown: string;
  source?: RealtimeSource;
} {
  switch (card.kind) {
    case "calculator":
      return {
        text: `[Instant Calculator Result]: ${card.expression} = ${card.result}`,
        markdown: `### Calculation Result\n**${card.expression}** = **${card.result}**`,
      };
    case "unit":
      return {
        text: `[Instant Unit Conversion]: ${card.inputLabel} = ${card.outputLabel}`,
        markdown: `### Unit Conversion\n**${card.inputLabel}** = **${card.outputLabel}**`,
      };
    case "dictionary": {
      const lines = card.meanings.map(
        (m) => `• (${m.partOfSpeech}) ${m.definition}${m.example ? ` — Example: "${m.example}"` : ""}`
      );
      return {
        text: `[Dictionary Definition: ${card.word}${card.phonetic ? ` ${card.phonetic}` : ""}]:\n${lines.join("\n")}`,
        markdown: `### Dictionary: ${card.word}${card.phonetic ? ` (${card.phonetic})` : ""}\n${lines.map((l) => l.replace(/^• /, "- ")).join("\n")}`,
        source: card.sourceUrl ? { title: `Dictionary: ${card.word}`, url: card.sourceUrl } : undefined,
      };
    }
    case "weather": {
      const details = [
        `Temp: ${card.tempC}°C (${card.tempF}°F)`,
        `Condition: ${card.condition}`,
        card.feelsLikeC !== undefined ? `Feels Like: ${card.feelsLikeC}°C` : "",
        card.humidity !== undefined ? `Humidity: ${card.humidity}%` : "",
        card.windKmh !== undefined ? `Wind: ${card.windKmh} km/h` : "",
      ]
        .filter(Boolean)
        .join(", ");
      return {
        text: `[Live Weather for ${card.location}]: ${details}.`,
        markdown: `### Live Weather: ${card.location}\n${details}`,
        source: { title: `Live Weather: ${card.location}`, url: card.sourceUrl },
      };
    }
    case "currency": {
      const rates = card.topRates.map((r) => `1 ${card.from} = ${r.value} ${r.code}`).join(", ");
      return {
        text: `[Live Currency Exchange (${card.updatedDate})]: ${card.amount} ${card.from} = ${card.converted.toFixed(4)} ${card.to} (Rate: ${card.rate.toFixed(4)}). Other rates: ${rates}.`,
        markdown: `### Live Exchange Rate\n**${card.amount} ${card.from} = ${card.converted.toFixed(2)} ${card.to}**\n\nRate: 1 ${card.from} = ${card.rate.toFixed(4)} ${card.to}`,
        source: { title: "Live Exchange Rates (ExchangeRate-API)", url: card.sourceUrl },
      };
    }
    case "crypto": {
      const lines = card.items.map(
        (c) =>
          `• ${c.name} (${c.symbol}): $${c.usd.toLocaleString()}${c.inr ? ` (₹${c.inr.toLocaleString()})` : ""}${typeof c.change24h === "number" ? ` [24h: ${c.change24h.toFixed(2)}%]` : ""}`
      );
      return {
        text: `[Real-Time Cryptocurrency Market Data]:\n${lines.join("\n")}`,
        markdown: `### Live Crypto Markets\n${lines.map((l) => l.replace(/^• /, "- ")).join("\n")}`,
        source: { title: "Live Crypto Markets (CoinGecko)", url: card.sourceUrl },
      };
    }
  }
}

/**
 * Fetch live breaking news and current events from Google News RSS feed
 */
async function fetchGoogleNews(query: string): Promise<{ lines: string[]; sources: RealtimeSource[] }> {
  const lines: string[] = [];
  const sources: RealtimeSource[] = [];

  try {
    const searchUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(searchUrl, {
      signal: AbortSignal.timeout(3500),
      headers: { "User-Agent": "RkAi-LiveSearch/1.0" },
    });
    if (!res.ok) return { lines, sources };

    const text = await res.text();
    const itemRegex =
      /<item>[\s\S]*?<title>(.*?)<\/title>[\s\S]*?<link>(.*?)<\/link>[\s\S]*?<pubDate>(.*?)<\/pubDate>(?:[\s\S]*?<source[^>]*url="([^"]*)"[^>]*>(.*?)<\/source>)?[\s\S]*?<\/item>/g;

    const matches = [...text.matchAll(itemRegex)].slice(0, 5);
    for (const m of matches) {
      const rawTitle = m[1];
      const link = m[2];
      const pubDate = m[3];
      const publisher = m[5] ? cleanHtml(m[5]) : "News Source";
      const cleanTitleText = cleanHtml(rawTitle);

      lines.push(`• [${publisher}] ${cleanTitleText} (Published: ${pubDate})`);
      sources.push({
        title: `${publisher}: ${cleanTitleText}`,
        url: link,
      });
    }
  } catch {
    // ignore
  }

  return { lines, sources };
}

/**
 * Fetch encyclopedia context from Wikipedia Search API
 */
async function fetchWikipediaKnowledge(query: string): Promise<{ lines: string[]; sources: RealtimeSource[] }> {
  const lines: string[] = [];
  const sources: RealtimeSource[] = [];

  try {
    const wikiUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&utf8=1`;
    const res = await fetch(wikiUrl, {
      signal: AbortSignal.timeout(3000),
      headers: { "User-Agent": "RkAiGlobalLookup/1.0 (https://rk-ai.app; support@rk-ai.app)" },
    });
    if (!res.ok) return { lines, sources };

    const data = (await res.json()) as {
      query?: {
        search?: Array<{
          title: string;
          snippet: string;
        }>;
      };
    };

    const results = (data.query?.search || []).slice(0, 2);
    for (const item of results) {
      const snippet = cleanHtml(item.snippet);
      lines.push(`• Wikipedia (${item.title}): ${snippet}`);
      sources.push({
        title: `Wikipedia: ${item.title}`,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/\s+/g, "_"))}`,
      });
    }
  } catch {
    // ignore
  }

  return { lines, sources };
}

/**
 * Main Orchestrator: Gathers Google-grade live web, instant answers, news, videos,
 * places, books, scholar papers, encyclopedia, and global social network data free of charge.
 */
export async function getFreeRealtimeData(query: string): Promise<RealtimeDataResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { hasData: false, contextText: "", sources: [] };
  }

  const normalized = trimmed.toLowerCase();
  const contextParts: string[] = [];
  const allSources: RealtimeSource[] = [];
  const fallbackSections: string[] = [];

  const tasks: Promise<void>[] = [];

  const runSocial = isSocialOrGlobalEntityQuery(trimmed);

  // Clean query for web/news/wiki retrieval
  const rawCleanedQuery =
    trimmed
      .replace(/^(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:search\s+(?:the\s+web\s+|google\s+)?(?:for\s+|about\s+)?|google\s+|look\s+up\s+|find\s+out\s+about\s+)/i, "")
      .trim() || trimmed;
  const cleanedSearchQuery = runSocial
    ? extractEntityFromSocialQuery(trimmed) || rawCleanedQuery
    : rawCleanedQuery;

  const webSources: RealtimeSource[] = [];
  const newsSources: RealtimeSource[] = [];
  const wikiSources: RealtimeSource[] = [];
  const socialSources: RealtimeSource[] = [];
  const verticalSources: RealtimeSource[] = [];

  // 1. Instant Answer Cards (Calculator, Unit Converter, Dictionary, Open-Meteo Weather, Live Forex, CoinGecko Crypto)
  tasks.push(
    resolveInstantAnswer(trimmed).then((card) => {
      if (!card) return;
      const formatted = formatInstantAnswerContext(card);
      contextParts.unshift(formatted.text);
      fallbackSections.unshift(formatted.markdown);
      if (formatted.source) allSources.push(formatted.source);
    })
  );

  // 2. Primary Real Organic Web Search (DuckDuckGo HTML + Bing RSS backup)
  tasks.push(
    fetchWebResults(cleanedSearchQuery).then(({ lines, sources, items }) => {
      if (lines.length > 0) {
        contextParts.push(`[Live Web Search Results]:\n${lines.join("\n")}`);
        const mdList = items
          .slice(0, 6)
          .map((it) => `- **[${it.title}](${it.url})**${it.snippet ? ` — ${it.snippet}` : ""}`)
          .join("\n");
        fallbackSections.push(`### Web Results\n${mdList}`);
      }
      if (sources.length > 0) webSources.push(...sources);
    })
  );

  // 3. Google News RSS for current events, headlines, sports, finance
  tasks.push(
    fetchGoogleNews(cleanedSearchQuery).then(({ lines, sources }) => {
      if (lines.length > 0) {
        contextParts.push(`[Live Real-Time News Results]:\n${lines.join("\n")}`);
        fallbackSections.push(`### Recent News\n${lines.slice(0, 4).map((l) => l.replace(/^• /, "- ")).join("\n")}`);
      }
      if (sources.length > 0) newsSources.push(...sources);
    })
  );

  // 4. Wikipedia encyclopedia knowledge
  const isEntityOrConcept =
    cleanedSearchQuery.length >= 3 &&
    !normalized.includes("weather") &&
    !normalized.includes("horoscope") &&
    !normalized.includes("today's price");

  if (isEntityOrConcept) {
    tasks.push(
      fetchWikipediaKnowledge(cleanedSearchQuery).then(({ lines, sources }) => {
        if (lines.length > 0) {
          contextParts.push(`[Encyclopedia Knowledge]:\n${lines.join("\n")}`);
          fallbackSections.push(`### Reference Summary\n${lines.map((l) => l.replace(/^• /, "- ")).join("\n")}`);
        }
        if (sources.length > 0) wikiSources.push(...sources);
      })
    );
  }

  // 5. Targeted Verticals (Places/Maps, Books, Research Papers, Videos)
  if (/\b(where\s+is|location|address|map|restaurant|hotel|hospital|airport|near\s+me|directions?|place|city|country|landmark)\b/i.test(normalized)) {
    tasks.push(
      fetchPlacesResults(cleanedSearchQuery).then((places) => {
        if (places.length === 0) return;
        const lines = places
          .slice(0, 4)
          .map((p) => `• ${p.name}: ${p.displayName} (Lat: ${p.lat}, Lon: ${p.lon}) — ${p.mapsUrl}`);
        contextParts.push(`[Maps & Places Results]:\n${lines.join("\n")}`);
        fallbackSections.push(`### Places & Maps\n${lines.map((l) => l.replace(/^• /, "- ")).join("\n")}`);
        verticalSources.push(...places.slice(0, 3).map((p) => ({ title: `Map: ${p.name}`, url: p.mapsUrl })));
      })
    );
  }

  if (/\b(book|novel|author|isbn|read|audiobook|literature|textbook)\b/i.test(normalized)) {
    tasks.push(
      fetchBooksResults(cleanedSearchQuery).then((books) => {
        if (books.length === 0) return;
        const lines = books
          .slice(0, 4)
          .map((b) => `• ${b.title} by ${b.author}${b.year ? ` (${b.year})` : ""} — ${b.url}`);
        contextParts.push(`[Books Results]:\n${lines.join("\n")}`);
        fallbackSections.push(`### Books\n${lines.map((l) => l.replace(/^• /, "- ")).join("\n")}`);
        verticalSources.push(...books.slice(0, 3).map((b) => ({ title: `Book: ${b.title}`, url: b.url })));
      })
    );
  }

  if (/\b(paper|research|study|journal|doi|citation|scholar|thesis|algorithm|scientific|arxiv)\b/i.test(normalized)) {
    tasks.push(
      fetchScholarResults(cleanedSearchQuery).then((papers) => {
        if (papers.length === 0) return;
        const lines = papers
          .slice(0, 4)
          .map((p) => `• ${p.title} — ${p.authors} (${p.venue}${p.year ? `, ${p.year}` : ""}) — ${p.url}`);
        contextParts.push(`[Scholar & Research Papers]:\n${lines.join("\n")}`);
        fallbackSections.push(`### Research Papers\n${lines.map((l) => l.replace(/^• /, "- ")).join("\n")}`);
        verticalSources.push(...papers.slice(0, 3).map((p) => ({ title: `Paper: ${p.title}`, url: p.url })));
      })
    );
  }

  if (/\b(video|youtube|tutorial|trailer|review|watch|lecture|course)\b/i.test(normalized)) {
    tasks.push(
      fetchYouTubeVideoResults(cleanedSearchQuery).then((vids) => {
        if (vids.length === 0) return;
        const lines = vids
          .slice(0, 4)
          .map((v) => `• ${v.title} (${v.channel}${v.duration ? `, ${v.duration}` : ""}${v.views ? `, ${v.views}` : ""}) — ${v.url}`);
        contextParts.push(`[YouTube Video Results]:\n${lines.join("\n")}`);
        verticalSources.push(...vids.slice(0, 3).map((v) => ({ title: `YouTube: ${v.title}`, url: v.url })));
      })
    );
  }

  // 6. Global Social Networks & Cross-Platform Profile Lookup
  tasks.push(
    runGlobalSocialLookup(trimmed, { comprehensive: runSocial }).then((social) => {
      if (social.contextLines.length > 0) {
        contextParts.push(...social.contextLines);
      }
      if (social.profiles.length > 0) {
        const mdProfiles = social.profiles
          .slice(0, 8)
          .map(
            (p) =>
              `- **${p.platform}**${p.handle ? ` (${p.handle})` : ""}: **[${p.title}](${p.url})** — ${p.snippet}`
          )
          .join("\n");
        fallbackSections.push(`### Global Social & Web Profiles\n${mdProfiles}`);
      } else if (social.instantFact) {
        fallbackSections.push(`### Overview\n${social.instantFact}`);
      }
      if (social.sources.length > 0) socialSources.push(...social.sources);
    })
  );

  await Promise.allSettled(tasks);

  const orderedSources = runSocial
    ? [...allSources, ...socialSources, ...webSources, ...verticalSources, ...wikiSources, ...newsSources]
    : [...allSources, ...webSources, ...verticalSources, ...newsSources, ...wikiSources, ...socialSources];

  const uniqueSources: RealtimeSource[] = [];
  const seenUrls = new Set<string>();
  for (const s of orderedSources) {
    if (!seenUrls.has(s.url)) {
      seenUrls.add(s.url);
      try {
        uniqueSources.push(s.title ? s : { ...s, title: new URL(s.url).hostname });
      } catch {
        // skip invalid url
      }
    }
  }

  if (contextParts.length === 0) {
    return { hasData: false, contextText: "", sources: [] };
  }

  const nowIso = new Date().toISOString();
  const contextText = [
    `=== VERIFIED FREE REAL-TIME WEB, VERTICAL & GLOBAL SOCIAL DATA (Live Snapshot: ${nowIso}) ===`,
    ...contextParts,
    "Use the verified live web search results, instant answers (calculator, unit conversion, dictionary, weather, currency, crypto), news, encyclopedia, places/maps, books, research papers, YouTube videos, and social profiles above to directly and accurately answer the user's question without apologizing or refusing.",
    "==================================================================",
  ].join("\n\n");

  const fallbackMarkdown =
    fallbackSections.length > 0
      ? `Here are the latest details I fetched across the global web for **${cleanedSearchQuery}**:\n\n${fallbackSections.join("\n\n")}`
      : uniqueSources.length > 0
        ? `Here are the top web sources and reference links found for **${cleanedSearchQuery}**:\n\n${uniqueSources
            .slice(0, 6)
            .map((s) => `- **[${s.title}](${s.url})**`)
            .join("\n")}`
        : undefined;

  return {
    hasData: true,
    contextText,
    sources: uniqueSources.slice(0, 14),
    fallbackMarkdown,
  };
}
