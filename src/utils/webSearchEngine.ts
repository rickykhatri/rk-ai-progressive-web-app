import {
  runGlobalSocialLookup,
  type SocialPlatformResult,
} from "./globalSocialLookup.ts";
import {
  resolveInstantAnswer,
  type InstantAnswerCard,
} from "./instantAnswers.ts";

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
  sourceHost?: string;
  width?: number;
  height?: number;
}

export interface VideoSearchResult {
  youtubeId: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumbUrl: string;
  url: string;
}

export interface PlaceSearchResult {
  name: string;
  displayName: string;
  category: string;
  lat: string;
  lon: string;
  mapsUrl: string;
  osmUrl: string;
}

export interface BookSearchResult {
  title: string;
  author: string;
  year?: number;
  coverUrl?: string;
  url: string;
  editionCount?: number;
}

export interface ScholarSearchResult {
  title: string;
  authors: string;
  venue: string;
  year?: number;
  url: string;
  citedBy?: number;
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
  page: number;
  hasMoreWeb: boolean;
  webResults: WebSearchResult[];
  videoResults: VideoSearchResult[];
  imageResults: ImageSearchResult[];
  newsResults: NewsSearchResult[];
  socialResults: SocialPlatformResult[];
  placeResults: PlaceSearchResult[];
  bookResults: BookSearchResult[];
  scholarResults: ScholarSearchResult[];
  knowledgeCard: KnowledgeCard | null;
  instantAnswer: InstantAnswerCard | null;
  liveAnswerBox: string | null;
  peopleAlsoAsk: string[];
  relatedQueries: string[];
}

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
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

/**
 * Primary organic web search engine via DuckDuckGo HTML (real titles, exact URLs, full snippets).
 * Supports pagination via `page` (1-indexed).
 */
export async function fetchDuckDuckGoWebResults(
  query: string,
  page: number = 1
): Promise<WebSearchResult[]> {
  try {
    const offset = page > 1 ? (page - 1) * 20 : 0;
    const url =
      offset > 0
        ? `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&s=${offset}&dc=${offset + 1}`
        : `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;

    const res = await fetch(url, {
      signal: AbortSignal.timeout(5000),
      headers: {
        "User-Agent": BROWSER_UA,
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const blocks = html.split(/class="result results_links/g).slice(1);
    const results: WebSearchResult[] = [];
    const seen = new Set<string>();

    for (const block of blocks) {
      if (block.includes("result--ad")) continue;
      const titleMatch = block.match(/class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
      if (!titleMatch) continue;

      let rawHref = decodeXmlEntities(titleMatch[1]);
      if (rawHref.startsWith("//")) rawHref = `https:${rawHref}`;
      let targetUrl = rawHref;
      try {
        const parsed = new URL(rawHref);
        const uddg = parsed.searchParams.get("uddg");
        if (uddg) targetUrl = uddg;
      } catch {
        // leave as is
      }

      if (
        !targetUrl.startsWith("http") ||
        /duckduckgo\.com\/y\.js|translate\.google\./i.test(targetUrl) ||
        seen.has(targetUrl)
      ) {
        continue;
      }
      seen.add(targetUrl);

      const title = decodeXmlEntities(titleMatch[2]);
      const snipMatch = block.match(/class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|div)>/);
      const snippet = snipMatch ? decodeXmlEntities(snipMatch[1]) : "";
      const { hostname, displayUrl } = formatDisplayUrl(targetUrl);

      results.push({
        title,
        url: targetUrl,
        displayUrl,
        hostname,
        snippet: snippet || `Explore ${title} at ${hostname}.`,
        faviconUrl: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=32`,
      });
      if (results.length >= 15) break;
    }

    return results;
  } catch {
    return [];
  }
}

async function fetchBingWebResults(query: string, page: number = 1): Promise<WebSearchResult[]> {
  try {
    const first = page > 1 ? (page - 1) * 10 + 1 : 1;
    const res = await fetch(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}&first=${first}&format=rss&count=12`,
      {
        signal: AbortSignal.timeout(4000),
        headers: { "User-Agent": BROWSER_UA },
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

      if (
        !title ||
        !url ||
        !url.startsWith("http") ||
        /translate\.google\.|bing\.com\/search/i.test(url) ||
        seen.has(url)
      ) {
        continue;
      }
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
      if (results.length >= 10) break;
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
      if (results.length >= 12) break;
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
      {
        signal: AbortSignal.timeout(3000),
        headers: { "User-Agent": "RkAiGlobalLookup/1.0 (https://rk-ai.app; support@rk-ai.app)" },
      }
    );
    if (!searchRes.ok) return null;
    const searchData = (await searchRes.json()) as {
      query?: { search?: Array<{ title: string }> };
    };
    const topTitle = searchData.query?.search?.[0]?.title;
    if (!topTitle) return null;

    const summaryRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topTitle.replace(/\s+/g, "_"))}`,
      {
        signal: AbortSignal.timeout(3000),
        headers: { "User-Agent": "RkAiGlobalLookup/1.0 (https://rk-ai.app; support@rk-ai.app)" },
      }
    );
    if (!summaryRes.ok) return null;
    const summary = (await summaryRes.json()) as {
      title?: string;
      extract?: string;
      type?: string;
      thumbnail?: { source?: string };
      content_urls?: { desktop?: { page?: string } };
    };

    if (!summary.title || !summary.extract || summary.type === "disambiguation") return null;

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

/**
 * Full-web high-resolution Image Search via DuckDuckGo i.js (free, no key).
 */
async function fetchDuckDuckGoImages(query: string): Promise<ImageSearchResult[]> {
  try {
    const landingRes = await fetch(
      `https://duckduckgo.com/?q=${encodeURIComponent(query)}&iax=images&ia=images`,
      {
        signal: AbortSignal.timeout(3500),
        headers: { "User-Agent": BROWSER_UA },
      }
    );
    if (!landingRes.ok) return [];
    const html = await landingRes.text();
    const vqdMatch = html.match(/vqd=["']?([0-9-]+)["']?/);
    const vqd = vqdMatch?.[1];
    if (!vqd) return [];

    const imgRes = await fetch(
      `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${encodeURIComponent(vqd)}&f=,,,&p=1`,
      {
        signal: AbortSignal.timeout(4000),
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://duckduckgo.com/",
          Accept: "application/json",
        },
      }
    );
    if (!imgRes.ok) return [];
    const data = (await imgRes.json()) as {
      results?: Array<{
        title?: string;
        image?: string;
        thumbnail?: string;
        url?: string;
        width?: number;
        height?: number;
      }>;
    };

    const images: ImageSearchResult[] = [];
    for (const r of data.results || []) {
      if (!r.image || !r.thumbnail || !r.image.startsWith("http")) continue;
      let sourceHost: string | undefined;
      try {
        sourceHost = new URL(r.url || r.image).hostname.replace(/^www\./, "");
      } catch {
        // ignore
      }
      images.push({
        title: r.title || query,
        thumbUrl: r.thumbnail,
        fullUrl: r.image,
        sourceUrl: r.url || r.image,
        sourceHost,
        width: r.width,
        height: r.height,
      });
      if (images.length >= 20) break;
    }
    return images;
  } catch {
    return [];
  }
}

async function fetchWikimediaImages(query: string): Promise<ImageSearchResult[]> {
  try {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
      query
    )}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=480&format=json`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(3500),
      headers: { "User-Agent": "RkAiGlobalLookup/1.0 (https://rk-ai.app; support@rk-ai.app)" },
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
              width?: number;
              height?: number;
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
        sourceHost: "commons.wikimedia.org",
        width: info.width,
        height: info.height,
      });
    }
    return images.slice(0, 16);
  } catch {
    return [];
  }
}

export async function fetchYouTubeVideoResults(query: string): Promise<VideoSearchResult[]> {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: {
        "User-Agent": BROWSER_UA,
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return [];
    const html = await res.text();
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return [];

    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: Array<{
                itemSectionRenderer?: {
                  contents?: Array<{
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                      shortViewCountText?: { simpleText?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const sections =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents ?? [];
    const videos: VideoSearchResult[] = [];
    const seen = new Set<string>();

    for (const sec of sections) {
      for (const row of sec.itemSectionRenderer?.contents ?? []) {
        const v = row.videoRenderer;
        if (!v?.videoId || !/^[a-zA-Z0-9_-]{8,15}$/.test(v.videoId) || seen.has(v.videoId)) {
          continue;
        }
        const title = v.title?.runs?.map((r) => r.text ?? "").join("").trim() || "";
        if (!title) continue;
        seen.add(v.videoId);
        videos.push({
          youtubeId: v.videoId,
          title,
          channel: v.ownerText?.runs?.[0]?.text?.trim() || "YouTube",
          duration: v.lengthText?.simpleText?.trim() || "",
          views: v.shortViewCountText?.simpleText?.trim() || "",
          thumbUrl: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
          url: `https://www.youtube.com/watch?v=${v.videoId}`,
        });
        if (videos.length >= 12) return videos;
      }
    }
    return videos;
  } catch {
    return [];
  }
}

export async function fetchPlacesResults(query: string): Promise<PlaceSearchResult[]> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=8`,
      {
        signal: AbortSignal.timeout(3500),
        headers: { "User-Agent": "RkAiSearch/1.0 (https://rk-ai.app)" },
      }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as Array<{
      name?: string;
      display_name?: string;
      type?: string;
      class?: string;
      lat?: string;
      lon?: string;
      osm_type?: string;
      osm_id?: number;
    }>;

    return (data || [])
      .filter((p) => p.display_name && p.lat && p.lon)
      .map((p) => ({
        name: p.name || p.display_name!.split(",")[0] || query,
        displayName: p.display_name!,
        category: [p.class, p.type]
          .filter(Boolean)
          .map((s) => s!.replace(/_/g, " "))
          .join(" · "),
        lat: p.lat!,
        lon: p.lon!,
        mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.lat},${p.lon}`)}`,
        osmUrl: `https://www.openstreetmap.org/?mlat=${encodeURIComponent(p.lat!)}&mlon=${encodeURIComponent(p.lon!)}#map=15/${encodeURIComponent(p.lat!)}/${encodeURIComponent(p.lon!)}`,
      }));
  } catch {
    return [];
  }
}

export async function fetchBooksResults(query: string): Promise<BookSearchResult[]> {
  try {
    const res = await fetch(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=8&fields=title,author_name,first_publish_year,cover_i,key,edition_count`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      docs?: Array<{
        title?: string;
        author_name?: string[];
        first_publish_year?: number;
        cover_i?: number;
        key?: string;
        edition_count?: number;
      }>;
    };

    return (data.docs || [])
      .filter((b) => b.title && b.key)
      .map((b) => ({
        title: b.title!,
        author: b.author_name?.slice(0, 2).join(", ") || "Unknown author",
        year: b.first_publish_year,
        coverUrl: b.cover_i
          ? `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg`
          : undefined,
        url: `https://openlibrary.org${b.key}`,
        editionCount: b.edition_count,
      }));
  } catch {
    return [];
  }
}

async function fetchArxivScholarResults(query: string): Promise<ScholarSearchResult[]> {
  try {
    const res = await fetch(
      `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&max_results=8&sortBy=relevance`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return [];
    const xml = await res.text();
    const entries = xml.split("<entry>").slice(1);
    const papers: ScholarSearchResult[] = [];
    for (const entry of entries) {
      const title = decodeXmlEntities(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "");
      const url = decodeXmlEntities(entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "");
      const published = entry.match(/<published>(\d{4})/)?.[1];
      const authors = Array.from(
        entry.matchAll(/<name>([\s\S]*?)<\/name>/g),
        (m) => decodeXmlEntities(m[1])
      )
        .slice(0, 3)
        .join(", ");
      const cat = entry.match(/term="([^"]+)"/)?.[1] || "arXiv";
      if (!title || !url) continue;
      papers.push({
        title,
        authors: authors || "Authors",
        venue: `arXiv (${cat})`,
        year: published ? Number(published) : undefined,
        url,
      });
    }
    return papers;
  } catch {
    return [];
  }
}

export async function fetchScholarResults(query: string): Promise<ScholarSearchResult[]> {
  const [crossref, arxiv] = await Promise.all([
    (async (): Promise<ScholarSearchResult[]> => {
      try {
        const res = await fetch(
          `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=6&select=title,author,container-title,published-print,published-online,URL,is-referenced-by-count`,
          {
            signal: AbortSignal.timeout(5500),
            headers: { "User-Agent": "RkAiSearch/1.0 (mailto:support@rk-ai.app)" },
          }
        );
        if (!res.ok) return [];
        const data = (await res.json()) as {
          message?: {
            items?: Array<{
              title?: string[];
              author?: Array<{ given?: string; family?: string }>;
              "container-title"?: string[];
              "published-print"?: { "date-parts"?: number[][] };
              "published-online"?: { "date-parts"?: number[][] };
              URL?: string;
              "is-referenced-by-count"?: number;
            }>;
          };
        };

        return (data.message?.items || [])
          .filter((it) => it.title?.[0] && it.URL)
          .map((it) => ({
            title: it.title![0],
            authors:
              (it.author || [])
                .slice(0, 3)
                .map((a) => [a.given, a.family].filter(Boolean).join(" "))
                .filter(Boolean)
                .join(", ") || "Authors",
            venue: it["container-title"]?.[0] || "Academic publication",
            year:
              it["published-print"]?.["date-parts"]?.[0]?.[0] ||
              it["published-online"]?.["date-parts"]?.[0]?.[0],
            url: it.URL!,
            citedBy: it["is-referenced-by-count"],
          }));
      } catch {
        return [];
      }
    })(),
    fetchArxivScholarResults(query),
  ]);

  const seen = new Set<string>();
  const combined: ScholarSearchResult[] = [];
  for (const p of [...arxiv, ...crossref]) {
    const key = p.title.toLowerCase().slice(0, 60);
    if (seen.has(key)) continue;
    seen.add(key);
    combined.push(p);
    if (combined.length >= 10) break;
  }
  return combined;
}

async function fetchPeopleAlsoAsk(query: string): Promise<string[]> {
  try {
    const prefixes = [`what is ${query}`, `how ${query}`];
    const results = await Promise.all(prefixes.map((p) => fetchGoogleSuggestions(p)));
    const merged = results
      .flat()
      .filter((q) => q.toLowerCase() !== query.toLowerCase() && q.length > 8);
    return Array.from(new Set(merged)).slice(0, 5);
  } catch {
    return [];
  }
}

export async function runBrowserStyleSearch(
  query: string,
  page: number = 1
): Promise<BrowserSearchResponse> {
  const trimmed = query.trim();
  const safePage = Math.max(1, Math.min(5, Math.floor(page || 1)));
  if (!trimmed) {
    return {
      query: "",
      page: safePage,
      hasMoreWeb: false,
      webResults: [],
      videoResults: [],
      imageResults: [],
      newsResults: [],
      socialResults: [],
      placeResults: [],
      bookResults: [],
      scholarResults: [],
      knowledgeCard: null,
      instantAnswer: null,
      liveAnswerBox: null,
      peopleAlsoAsk: [],
      relatedQueries: [],
    };
  }

  // Fast pagination path: fetch page > 1 from Bing RSS offset (genuinely new results) + DDG fallback
  if (safePage > 1) {
    const moreWeb = await fetchBingWebResults(trimmed, safePage);
    return {
      query: trimmed,
      page: safePage,
      hasMoreWeb: moreWeb.length >= 6,
      webResults: moreWeb,
      videoResults: [],
      imageResults: [],
      newsResults: [],
      socialResults: [],
      placeResults: [],
      bookResults: [],
      scholarResults: [],
      knowledgeCard: null,
      instantAnswer: null,
      liveAnswerBox: null,
      peopleAlsoAsk: [],
      relatedQueries: [],
    };
  }

  const [
    ddgWeb,
    ddgImages,
    videoResults,
    newsResults,
    socialLookup,
    placeResults,
    bookResults,
    scholarResults,
    knowledgeCard,
    instantAnswer,
    relatedQueries,
    peopleAlsoAsk,
  ] = await Promise.all([
    fetchDuckDuckGoWebResults(trimmed, 1),
    fetchDuckDuckGoImages(trimmed),
    fetchYouTubeVideoResults(trimmed),
    fetchGoogleNewsResults(trimmed),
    runGlobalSocialLookup(trimmed, { comprehensive: true }),
    fetchPlacesResults(trimmed),
    fetchBooksResults(trimmed),
    fetchScholarResults(trimmed),
    fetchWikipediaSummaryCard(trimmed),
    resolveInstantAnswer(trimmed),
    fetchGoogleSuggestions(trimmed),
    fetchPeopleAlsoAsk(trimmed),
  ]);

  // Fall back to Bing RSS / Wikimedia Commons / Wikipedia pageimages only if DuckDuckGo returned empty
  const [webResults, fallbackImages] = await Promise.all([
    ddgWeb.length > 0 ? Promise.resolve(ddgWeb) : fetchBingWebResults(trimmed, 1),
    ddgImages.length > 0 ? Promise.resolve(ddgImages) : fetchWikimediaImages(trimmed),
  ]);

  let imageResults = fallbackImages;
  if (imageResults.length === 0) {
    try {
      const wpImgRes = await fetch(
        `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(
          trimmed
        )}&gsrlimit=12&prop=pageimages|info&piprop=thumbnail|original&pithumbsize=480&inprop=url&format=json`,
        {
          signal: AbortSignal.timeout(3500),
          headers: { "User-Agent": "RkAiGlobalLookup/1.0 (https://rk-ai.app; support@rk-ai.app)" },
        }
      );
      if (wpImgRes.ok) {
        const wpData = (await wpImgRes.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                fullurl?: string;
                thumbnail?: { source?: string; width?: number; height?: number };
                original?: { source?: string; width?: number; height?: number };
              }
            >;
          };
        };
        imageResults = Object.values(wpData.query?.pages || {})
          .filter((p) => p.thumbnail?.source)
          .map((p) => ({
            title: p.title || trimmed,
            thumbUrl: p.thumbnail!.source!,
            fullUrl: p.original?.source || p.thumbnail!.source!,
            sourceUrl: p.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent((p.title || trimmed).replace(/\s+/g, "_"))}`,
            sourceHost: "en.wikipedia.org",
            width: p.original?.width || p.thumbnail?.width,
            height: p.original?.height || p.thumbnail?.height,
          }));
      }
    } catch {
      // ignore
    }
    if (imageResults.length === 0 && knowledgeCard?.imageUrl) {
      imageResults = [
        {
          title: knowledgeCard.title,
          thumbUrl: knowledgeCard.imageUrl,
          fullUrl: knowledgeCard.imageUrl,
          sourceUrl: knowledgeCard.url,
          sourceHost: "en.wikipedia.org",
        },
      ];
    }
  }

  // Format plain-text fallback liveAnswerBox for backward compatibility
  let liveAnswerBox: string | null = null;
  if (instantAnswer) {
    if (instantAnswer.kind === "calculator") {
      liveAnswerBox = `${instantAnswer.expression} = ${instantAnswer.result}`;
    } else if (instantAnswer.kind === "unit") {
      liveAnswerBox = `${instantAnswer.inputLabel} = ${instantAnswer.outputLabel}`;
    } else if (instantAnswer.kind === "weather") {
      liveAnswerBox = `${instantAnswer.location}: ${instantAnswer.tempC}°C (${instantAnswer.tempF}°F), ${instantAnswer.condition}`;
    } else if (instantAnswer.kind === "currency") {
      liveAnswerBox = `${instantAnswer.amount} ${instantAnswer.from} = ${instantAnswer.converted.toFixed(2)} ${instantAnswer.to}`;
    }
  }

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
    page: 1,
    hasMoreWeb: ddgWeb.length >= 8,
    webResults: mergedWeb,
    videoResults,
    imageResults,
    newsResults,
    socialResults: socialLookup.profiles,
    placeResults,
    bookResults,
    scholarResults,
    knowledgeCard,
    instantAnswer,
    liveAnswerBox,
    peopleAlsoAsk,
    relatedQueries: relatedQueries.filter((q) => q.toLowerCase() !== trimmed.toLowerCase()).slice(0, 6),
  };
}
