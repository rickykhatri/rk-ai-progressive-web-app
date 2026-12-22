export interface RealtimeSource {
  title: string;
  url: string;
}

export interface RealtimeDataResult {
  hasData: boolean;
  contextText: string;
  sources: RealtimeSource[];
}

function cleanHtml(text: string): string {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .trim();
}

/**
 * Fetch live weather data from open wttr.in API
 */
async function fetchLiveWeather(city: string): Promise<{ text?: string; source?: RealtimeSource }> {
  try {
    const res = await fetch(`https://wttr.in/${encodeURIComponent(city)}?format=j1`, {
      signal: AbortSignal.timeout(3200),
      headers: { "User-Agent": "RkAi-SmartSearch/1.0" },
    });
    if (!res.ok) return {};
    const data = (await res.json()) as {
      current_condition?: Array<{
        temp_C?: string;
        temp_F?: string;
        weatherDesc?: Array<{ value?: string }>;
        humidity?: string;
        windspeedKmph?: string;
        FeelsLikeC?: string;
      }>;
      nearest_area?: Array<{
        areaName?: Array<{ value?: string }>;
        country?: Array<{ value?: string }>;
      }>;
    };

    const cur = data.current_condition?.[0];
    if (!cur) return {};

    const areaName = data.nearest_area?.[0]?.areaName?.[0]?.value || city;
    const country = data.nearest_area?.[0]?.country?.[0]?.value || "";
    const condition = cur.weatherDesc?.[0]?.value || "Clear";

    const text = `[Live Weather for ${areaName}, ${country}]: Current Temp: ${cur.temp_C}°C (${cur.temp_F}°F), Condition: ${condition}, Feels Like: ${cur.FeelsLikeC}°C, Humidity: ${cur.humidity}%, Wind: ${cur.windspeedKmph} km/h.`;
    const source: RealtimeSource = {
      title: `Live Weather Report: ${areaName}`,
      url: `https://wttr.in/${encodeURIComponent(city)}`,
    };
    return { text, source };
  } catch {
    return {};
  }
}

/**
 * Fetch real-time cryptocurrency prices from CoinGecko or Binance public APIs
 */
async function fetchLiveCrypto(): Promise<{ text?: string; sources: RealtimeSource[] }> {
  const sources: RealtimeSource[] = [];
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,binancecoin,ripple&vs_currencies=usd,inr&include_24hr_change=true",
      { signal: AbortSignal.timeout(3000) }
    );
    if (!res.ok) return { sources };
    const data = (await res.json()) as Record<
      string,
      { usd?: number; inr?: number; usd_24h_change?: number }
    >;

    const coins: string[] = [];
    if (data.bitcoin?.usd) {
      coins.push(
        `• Bitcoin (BTC): $${data.bitcoin.usd.toLocaleString()} (₹${data.bitcoin.inr?.toLocaleString() || "N/A"}) [24h change: ${data.bitcoin.usd_24h_change?.toFixed(2)}%]`
      );
    }
    if (data.ethereum?.usd) {
      coins.push(
        `• Ethereum (ETH): $${data.ethereum.usd.toLocaleString()} (₹${data.ethereum.inr?.toLocaleString() || "N/A"}) [24h change: ${data.ethereum.usd_24h_change?.toFixed(2)}%]`
      );
    }
    if (data.solana?.usd) {
      coins.push(
        `• Solana (SOL): $${data.solana.usd.toLocaleString()} [24h change: ${data.solana.usd_24h_change?.toFixed(2)}%]`
      );
    }

    if (coins.length > 0) {
      sources.push({
        title: "Live Crypto Markets (CoinGecko)",
        url: "https://www.coingecko.com",
      });
      return {
        text: `[Real-Time Cryptocurrency Market Data]:\n${coins.join("\n")}`,
        sources,
      };
    }
  } catch {
    // ignore
  }
  return { sources };
}

/**
 * Fetch real-time currency exchange rates from Frankfurter open API
 */
async function fetchLiveForex(base: string = "USD"): Promise<{ text?: string; source?: RealtimeSource }> {
  try {
    const res = await fetch(`https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}`, {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return {};
    const data = (await res.json()) as {
      date?: string;
      rates?: Record<string, number>;
    };

    if (data.rates) {
      const topCurrencies = ["EUR", "GBP", "INR", "JPY", "CAD", "AUD"]
        .filter((c) => data.rates?.[c] !== undefined)
        .map((c) => `1 ${base} = ${data.rates?.[c]} ${c}`)
        .join(", ");

      return {
        text: `[Real-Time Forex Exchange Rates (Date: ${data.date || "Today"})]: Base ${base}: ${topCurrencies}.`,
        source: {
          title: "European Central Bank / Frankfurter Forex Rates",
          url: "https://frankfurter.dev",
        },
      };
    }
  } catch {
    // ignore
  }
  return {};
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
      headers: { "User-Agent": "RkAi-SmartWiki/1.0" },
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
 * Main Orchestrator: Gathers live real-time web data for any query free of charge
 */
export async function getFreeRealtimeData(query: string): Promise<RealtimeDataResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { hasData: false, contextText: "", sources: [] };
  }

  const normalized = trimmed.toLowerCase();
  const contextParts: string[] = [];
  const allSources: RealtimeSource[] = [];

  const tasks: Promise<void>[] = [];

  // 1. Detect Weather query
  const weatherCityMatch =
    trimmed.match(/weather\s+(?:in|for|at|of)?\s*([a-zA-Z\s]{2,30})/i) ||
    trimmed.match(/temperature\s+(?:in|for|at|of)?\s*([a-zA-Z\s]{2,30})/i) ||
    trimmed.match(/([a-zA-Z\s]{2,30})\s+weather/i);

  if (weatherCityMatch && !normalized.includes("stock") && !normalized.includes("news")) {
    const city = weatherCityMatch[1].trim();
    tasks.push(
      fetchLiveWeather(city).then(({ text, source }) => {
        if (text) contextParts.push(text);
        if (source) allSources.push(source);
      })
    );
  }

  // 2. Detect Crypto query
  if (
    normalized.includes("bitcoin") ||
    normalized.includes("btc") ||
    normalized.includes("ethereum") ||
    normalized.includes("eth") ||
    normalized.includes("crypto") ||
    normalized.includes("solana")
  ) {
    tasks.push(
      fetchLiveCrypto().then(({ text, sources }) => {
        if (text) contextParts.push(text);
        if (sources.length > 0) allSources.push(...sources);
      })
    );
  }

  // 3. Detect Forex / Currency exchange
  if (
    normalized.includes("usd to") ||
    normalized.includes("eur to") ||
    normalized.includes("exchange rate") ||
    normalized.includes("inr to") ||
    normalized.includes("currency rate")
  ) {
    const baseMatch = normalized.match(/([a-z]{3})\s+to\s+([a-z]{3})/i);
    const base = baseMatch ? baseMatch[1].toUpperCase() : "USD";
    tasks.push(
      fetchLiveForex(base).then(({ text, source }) => {
        if (text) contextParts.push(text);
        if (source) allSources.push(source);
      })
    );
  }

  // 4. Always fetch Google News RSS for live events, headlines, current events, sports, etc.
  tasks.push(
    fetchGoogleNews(trimmed).then(({ lines, sources }) => {
      if (lines.length > 0) {
        contextParts.push(`[Live Real-Time News & Web Results]:\n${lines.join("\n")}`);
      }
      if (sources.length > 0) {
        allSources.push(...sources);
      }
    })
  );

  // 5. Fetch Wikipedia if query looks like knowledge / concept / entity query
  const isEntityOrConcept =
    trimmed.length > 8 &&
    !normalized.includes("weather") &&
    !normalized.includes("horoscope") &&
    !normalized.includes("today's price");

  if (isEntityOrConcept) {
    tasks.push(
      fetchWikipediaKnowledge(trimmed).then(({ lines, sources }) => {
        if (lines.length > 0) {
          contextParts.push(`[Encyclopedia Knowledge]:\n${lines.join("\n")}`);
        }
        if (sources.length > 0) {
          allSources.push(...sources);
        }
      })
    );
  }

  await Promise.allSettled(tasks);

  // Deduplicate sources by URL
  const uniqueSources: RealtimeSource[] = [];
  const seenUrls = new Set<string>();
  for (const s of allSources) {
    if (!seenUrls.has(s.url)) {
      seenUrls.add(s.url);
      uniqueSources.push(s.title ? s : { ...s, title: new URL(s.url).hostname });
    }
  }

  if (contextParts.length === 0) {
    return { hasData: false, contextText: "", sources: [] };
  }

  const nowIso = new Date().toISOString();
  const contextText = [
    `=== VERIFIED FREE REAL-TIME WEB DATA (Live Snapshot: ${nowIso}) ===`,
    ...contextParts,
    "Use the verified live data above to directly, accurately answer questions about current events, scores, weather, crypto, or news without apologizing or refusing.",
    "==================================================================",
  ].join("\n\n");

  return {
    hasData: true,
    contextText,
    sources: uniqueSources.slice(0, 6),
  };
}
