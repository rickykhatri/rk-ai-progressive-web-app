import { getFreeRealtimeData } from "./freeRealtimeData.ts";
import {
  runGlobalSocialLookup,
  type SocialPlatformResult,
} from "./globalSocialLookup.ts";

export interface WebSearchResult {
  title: string;
  url: string;
  displayUrl: string;
  hostname: string;
  snippet: string;
  faviconUrl: string;
}

export interface NewsSearchResult {
  title: string;
  url: string;
  publisher: string;
  pubDate: string;
  faviconUrl: string;
}

export interface ImageSearchResult {
  title: string;
  thumbUrl: string;
  fullUrl: string;
  sourceUrl: string;
}

export interface KnowledgeCard {
  title: string;
  description: string;
  url: string;
  sourceLabel: string;
  imageUrl?: string;
}

export interface BrowserSearchResponse {
  query: string;
  webResults: WebSearchResult[];
  socialResults: SocialPlatformResult[];
  newsResults: NewsSearchResult[];
  imageResults: ImageSearchResult[];
  knowledgeCard: KnowledgeCard | null;
  liveAnswerBox: string | null;
  relatedQueries: string[];
}

function decodeXmlEntities(raw: string): string {
  return raw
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

function formatDisplayUrl(rawUrl: string): { displayUrl: string; hostname: string } {
  try {
    const parsed = new URL(rawUrl);
    const segments = parsed.pathname.split("/").filter(Boolean).slice(0, 3);
    const trail = segments.length > 0 ? ` › ${segments.join(" › ")}` : "";
    return {
      hostname: parsed.hostname.replace(/^www\./, ""),
      displayUrl: `${parsed.origin}${trail}`,
    };
  } catch {
    return { hostname: rawUrl, displayUrl: rawUrl };
  }
}

export async function fetchGoogleSuggestions(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  try {
    const res = await fetch(
      `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(trimmed)}`,
      {
        signal: AbortSignal.timeout(2500),
        headers: { "User-Agent": "Mozilla/5.0" },
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as [string, unknown];
    if (Array.isArray(data?.[1])) {
      return data[1]
        .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
        .slice(0, 8);
    }
  } catch {
    // ignore suggestion error
  }
  return [];
}

async function fetchBingWebResults(query: string): Promise<WebSearchResult[]> {
  try {
    const res = await fetch(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=15`,
      {
        signal: AbortSignal.timeout(4000),
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    const results: WebSearchResult[] = [];
    const seen = new Set<string>();

    for (const match of xml.matchAll(itemRegex)) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const descMatch = block.match(/<description>([\s\S]*?)<\/description>/);

      const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
      const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
      const snippet = descMatch ? decodeXmlEntities(descMatch[1]) : "";

      if (!title || !url || !url.startsWith("http") || seen.has(url)) continue;
      seen.add(url);

      const { hostname, displayUrl } = formatDisplayUrl(url);
      results.push({
        title,
        url,
        displayUrl,
        hostname,
        snippet: snippet || `Explore ${title} at ${hostname}.`,
        faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=32`,
      });
      if (results.length >= 12) break;
    }

    return results;
  } catch {
    return [];
  }
}

async function fetchGoogleNewsResults(query: string): Promise<NewsSearchResult[]> {
  try {
    const res = await fetch(
      `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`,
      {
        signal: AbortSignal.timeout(4000),
        headers: { "User-Agent": "Mozilla/5.0" },
      }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    const results: NewsSearchResult[] = [];
    const seen = new Set<string>();

    for (const match of xml.matchAll(itemRegex)) {
      const block = match[1];
      const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/);
      const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/);
      const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/);
      const sourceMatch = block.match(/<source[^>]*url="([^"]*)"[^>]*>([\s\S]*?)<\/source>/);

      const rawTitle = titleMatch ? decodeXmlEntities(titleMatch[1]) : "";
      const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : "";
      const pubDate = dateMatch ? decodeXmlEntities(dateMatch[1]) : "";
      const sourceSite = sourceMatch?.[1] || url;
      const publisher = sourceMatch?.[2] ? decodeXmlEntities(sourceMatch[2]) : "News";

      if (!rawTitle || !url || seen.has(url)) continue;
      seen.add(url);

      let sourceHost = "news.google.com";
      try {
        sourceHost = new URL(sourceSite).hostname;
      } catch {
        // fallback
      }

      results.push({
        title: rawTitle,
        url,
        publisher,
        pubDate: pubDate.replace(/\s*\+\d{4}$/, "").replace(/\s*GMT$/, ""),
        faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(sourceHost)}&sz=32`,
      });
      if (results.length >= 10) break;
    }

    return results;
  } catch {
    return [];
  }
}

async function fetchWikipediaSummaryCard(query: string): Promise<KnowledgeCard | null> {
  try {
    const searchRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=1&format=json&utf8=1`,
      { signal: AbortSignal.timeout(3000), headers: { "User-Agent": "RkAi-Search/1.0" } }
    );
    if (!searchRes.ok) return null;
    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title: string }> };
    };
    const topTitle = searchData.query?.search?.[0]?.title;
    if (!topTitle) return null;

    const summaryRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle.replace(/\s+/g, "_"))}`,
      { signal: AbortSignal.timeout(3000), headers: { "User-Agent": "RkAi-Search/1.0" } }
    );
    if (!summaryRes.ok) return null;
    const summary = (await summaryRes.json()) as {
      title?: string;
      extract?: string;
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };

    if (!summary.title || !summary.extract) return null;

    return {
      title: summary.title,
      description: summary.extract,
      url:
        summary.content_urls?.desktop?.page ||
        `https://en.wikipedia.org/wiki/${encodeURIComponent(summary.title.replace(/\s+/g, "_"))}`,
      sourceLabel: "Wikipedia",
      imageUrl: summary.thumbnail?.source,
    };
  } catch {
    return null;
  }
}

async function fetchWikimediaImages(query: string): Promise<ImageSearchResult[]> {
  try {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|mime&iiurlwidth=480&format=json`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3500),
      headers: { "User-Agent": "RkAi-ImageSearch/1.0" },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              descriptionurl?: string;
              mime?: string;
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {});
    const images: ImageSearchResult[] = [];
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info?.thumburl || !info.mime?.startsWith("image/")) continue;
      if (info.mime === "image/tiff" || info.mime === "image/svg+xml") continue;
      images.push({
        title: (p.title || "Image").replace(/^File:/, "").replace(/\.[^.]+$/, ""),
        thumbUrl: info.thumburl,
        fullUrl: info.url || info.thumburl,
        sourceUrl: info.descriptionurl || info.url || info.thumburl,
      });
    }
    return images.slice(0, 12);
  } catch {
    return [];
  }
}

export async function runBrowserStyleSearch(query: string): Promise<BrowserSearchResponse> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      query: "",
      webResults: [],
      socialResults: [],
      newsResults: [],
      imageResults: [],
      knowledgeCard: null,
      liveAnswerBox: null,
      relatedQueries: [],
    };
  }

  const [webResults, socialLookup, newsResults, imageResults, knowledgeCard, relatedQueries, liveData] =
    await Promise.all([
      fetchBingWebResults(trimmed),
      runGlobalSocialLookup(trimmed, { comprehensive: true }),
      fetchGoogleNewsResults(trimmed),
      fetchWikimediaImages(trimmed),
      fetchWikipediaSummaryCard(trimmed),
      fetchGoogleSuggestions(trimmed),
      getFreeRealtimeData(trimmed),
    ]);

  // Extract a clean instant answer snippet for weather/crypto/forex if live data returned one
  let liveAnswerBox: string | null = null;
  if (liveData.hasData) {
    const liveLines = liveData.contextText
      .split("\n")
      .filter((l) => l.startsWith("[Live Weather") || l.startsWith("[Real-Time") || l.startsWith("[Global Knowledge") || l.startsWith("• Bitcoin") || l.startsWith("• Ethereum"));
    if (liveLines.length > 0) {
      liveAnswerBox = liveLines.slice(0, 4).join("\n");
    }
  }

  // Ensure webResults also includes top Wikipedia or news links if Bing returned sparse results
  const mergedWeb = [...webResults];
  if (knowledgeCard && !mergedWeb.some((r) => r.url === knowledgeCard.url)) {
    const { hostname, displayUrl } = formatDisplayUrl(knowledgeCard.url);
    mergedWeb.splice(Math.min(1, mergedWeb.length), 0, {
      title: `${knowledgeCard.title} - Wikipedia`,
      url: knowledgeCard.url,
      displayUrl,
      hostname,
      snippet: knowledgeCard.description.slice(0, 220),
      faviconUrl: `https://www.google.com/s2/favicons?domain=wikipedia.org&sz=32`,
    });
  }

  return {
    query: trimmed,
    webResults: mergedWeb,
    socialResults: socialLookup.profiles,
    newsResults,
    imageResults,
    knowledgeCard,
    liveAnswerBox,
    relatedQueries: relatedQueries.filter((q) => q.toLowerCase() !== trimmed.toLowerCase()).slice(0, 6),
  };
}
