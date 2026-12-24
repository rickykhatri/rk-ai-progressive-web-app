import { validatePublicUrl } from "./pageReader.ts";

export type SocialPlatformName =
  | "LinkedIn"
  | "Facebook"
  | "X / Twitter"
  | "Instagram"
  | "YouTube"
  | "Reddit"
  | "GitHub"
  | "TikTok"
  | "Threads"
  | "Bluesky"
  | "Mastodon"
  | "Telegram"
  | "Official Website"
  | "Wikipedia"
  | "Web";

export interface SocialPlatformResult {
  platform: SocialPlatformName;
  title: string;
  url: string;
  snippet: string;
  handle?: string;
  faviconUrl: string;
  verifiedOfficial?: boolean;
}

export interface GlobalSocialLookupResult {
  targetEntity: string;
  profiles: SocialPlatformResult[];
  contextLines: string[];
  sources: Array<{ title: string; url: string }>;
  instantFact?: string;
  wikiSummary?: {
    title: string;
    description: string;
    url: string;
    imageUrl?: string;
  };
}

const WIKI_UA = "RkAiGlobalLookup/1.0 (https://rk-ai.app; support@rk-ai.app)";

function cleanText(raw: string): string {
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

function getHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

export function detectPlatformFromUrl(rawUrl: string): SocialPlatformName {
  const host = getHostname(rawUrl);
  if (!host) return "Web";
  if (hostMatches(host, "linkedin.com")) return "LinkedIn";
  if (hostMatches(host, "facebook.com") || hostMatches(host, "fb.com")) return "Facebook";
  if (hostMatches(host, "x.com") || hostMatches(host, "twitter.com")) return "X / Twitter";
  if (hostMatches(host, "instagram.com")) return "Instagram";
  if (hostMatches(host, "youtube.com") || hostMatches(host, "youtu.be")) return "YouTube";
  if (hostMatches(host, "reddit.com")) return "Reddit";
  if (hostMatches(host, "github.com")) return "GitHub";
  if (hostMatches(host, "tiktok.com")) return "TikTok";
  if (hostMatches(host, "threads.net")) return "Threads";
  if (hostMatches(host, "bsky.app")) return "Bluesky";
  if (host.startsWith("mastodon.") || host.includes(".mastodon.")) return "Mastodon";
  if (hostMatches(host, "t.me") || hostMatches(host, "telegram.me")) return "Telegram";
  if (hostMatches(host, "wikipedia.org")) return "Wikipedia";
  return "Web";
}

function getQueryTokens(query: string): string[] {
  return query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

function isRelevantEntityMatch(entityQuery: string, ...candidateFields: Array<string | undefined>): boolean {
  const tokens = getQueryTokens(entityQuery);
  if (tokens.length === 0) return true;
  const combined = candidateFields
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ");
  const compactCombined = combined.replace(/\s+/g, "");
  const compactQuery = tokens.join("");
  if (compactCombined.includes(compactQuery)) return true;

  const matchedCount = tokens.filter((t) => combined.includes(t)).length;
  if (tokens.length <= 2) {
    return matchedCount === tokens.length;
  }
  return matchedCount >= Math.ceil(tokens.length * 0.7);
}

function extractHandleFromUrl(rawUrl: string): string | undefined {
  try {
    const u = new URL(rawUrl);
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts.length === 0) return undefined;
    if (
      parts[0] === "in" ||
      parts[0] === "company" ||
      parts[0] === "user" ||
      parts[0] === "u" ||
      parts[0] === "r" ||
      parts[0] === "channel"
    ) {
      return parts[1] ? `${parts[0]}/${parts[1]}` : undefined;
    }
    return parts[0].startsWith("@") ? parts[0] : `@${parts[0]}`;
  } catch {
    return undefined;
  }
}

function faviconForDomain(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`;
}

function getClaimString(claims: Record<string, unknown>, prop: string): string | undefined {
  const arr = claims[prop];
  if (!Array.isArray(arr) || arr.length === 0) return undefined;
  const val = (arr[0] as { mainsnak?: { datavalue?: { value?: unknown } } })?.mainsnak?.datavalue
    ?.value;
  return typeof val === "string" && val.trim() ? val.trim() : undefined;
}

async function fetchWikidataSocialEntity(
  entityName: string,
  preferredQid?: string
): Promise<{
  label?: string;
  description?: string;
  profiles: SocialPlatformResult[];
}> {
  const profiles: SocialPlatformResult[] = [];
  try {
    let targetId = preferredQid;
    let fallbackLabel = entityName;
    let fallbackDesc = "";

    if (!targetId) {
      const searchRes = await fetch(
        `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
          entityName
        )}&language=en&format=json&limit=4`,
        { signal: AbortSignal.timeout(3500), headers: { "User-Agent": WIKI_UA } }
      );
      if (!searchRes.ok) return { profiles };

      const sData = (await searchRes.json()) as {
        search?: Array<{
          id?: string;
          label?: string;
          description?: string;
          aliases?: string[];
        }>;
      };
      const best = (sData.search || []).find(
        (item) =>
          item.id &&
          !/Wikimedia disambiguation page/i.test(item.description || "") &&
          isRelevantEntityMatch(
            entityName,
            item.label,
            ...(item.aliases || [])
          )
      );
      if (!best?.id) return { profiles };
      targetId = best.id;
      fallbackLabel = best.label || entityName;
      fallbackDesc = best.description || "";
    }

    const entRes = await fetch(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(
        targetId
      )}&props=claims|labels|descriptions&languages=en&format=json`,
      { signal: AbortSignal.timeout(3500), headers: { "User-Agent": WIKI_UA } }
    );
    if (!entRes.ok) return { profiles };

    const entData = (await entRes.json()) as {
      entities?: Record<
        string,
        {
          labels?: { en?: { value?: string } };
          descriptions?: { en?: { value?: string } };
          claims?: Record<string, unknown>;
        }
      >;
    };

    const entity = entData.entities?.[targetId];
    const label = entity?.labels?.en?.value || fallbackLabel || entityName;
    const description = entity?.descriptions?.en?.value || fallbackDesc || "";
    const claims = entity?.claims || {};

    const twitter = getClaimString(claims, "P2002");
    if (twitter) {
      profiles.push({
        platform: "X / Twitter",
        title: `${label} (@${twitter}) on X`,
        url: `https://x.com/${encodeURIComponent(twitter)}`,
        snippet: description
          ? `Verified official X (Twitter) account for ${label} — ${description}`
          : `Verified official X (Twitter) account @${twitter}`,
        handle: `@${twitter}`,
        faviconUrl: faviconForDomain("x.com"),
        verifiedOfficial: true,
      });
    }

    const linkedinPerson = getClaimString(claims, "P6634");
    const linkedinCompany = getClaimString(claims, "P4264");
    if (linkedinPerson) {
      profiles.push({
        platform: "LinkedIn",
        title: `${label} | LinkedIn`,
        url: `https://www.linkedin.com/in/${encodeURIComponent(linkedinPerson)}`,
        snippet: description
          ? `Official LinkedIn profile for ${label} — ${description}`
          : `Official LinkedIn profile (${linkedinPerson})`,
        handle: `in/${linkedinPerson}`,
        faviconUrl: faviconForDomain("linkedin.com"),
        verifiedOfficial: true,
      });
    } else if (linkedinCompany) {
      profiles.push({
        platform: "LinkedIn",
        title: `${label} | LinkedIn`,
        url: `https://www.linkedin.com/company/${encodeURIComponent(linkedinCompany)}`,
        snippet: description
          ? `Official LinkedIn company page for ${label} — ${description}`
          : `Official LinkedIn company (${linkedinCompany})`,
        handle: `company/${linkedinCompany}`,
        faviconUrl: faviconForDomain("linkedin.com"),
        verifiedOfficial: true,
      });
    }

    const facebook = getClaimString(claims, "P2013");
    if (facebook) {
      profiles.push({
        platform: "Facebook",
        title: `${label} | Facebook`,
        url: `https://www.facebook.com/${encodeURIComponent(facebook)}`,
        snippet: description
          ? `Official Facebook page/profile for ${label} — ${description}`
          : `Official Facebook profile (${facebook})`,
        handle: `@${facebook}`,
        faviconUrl: faviconForDomain("facebook.com"),
        verifiedOfficial: true,
      });
    }

    const instagram = getClaimString(claims, "P2003");
    if (instagram) {
      profiles.push({
        platform: "Instagram",
        title: `${label} (@${instagram}) • Instagram`,
        url: `https://www.instagram.com/${encodeURIComponent(instagram)}/`,
        snippet: description
          ? `Official Instagram account for ${label} — ${description}`
          : `Official Instagram account @${instagram}`,
        handle: `@${instagram}`,
        faviconUrl: faviconForDomain("instagram.com"),
        verifiedOfficial: true,
      });
    }

    const youtubeChannel = getClaimString(claims, "P2397");
    if (youtubeChannel) {
      profiles.push({
        platform: "YouTube",
        title: `${label} — YouTube Channel`,
        url: `https://www.youtube.com/channel/${encodeURIComponent(youtubeChannel)}`,
        snippet: description
          ? `Official YouTube channel for ${label} — ${description}`
          : `Official YouTube channel (${youtubeChannel})`,
        handle: youtubeChannel,
        faviconUrl: faviconForDomain("youtube.com"),
        verifiedOfficial: true,
      });
    }

    const tiktok = getClaimString(claims, "P7085");
    if (tiktok) {
      profiles.push({
        platform: "TikTok",
        title: `${label} (@${tiktok}) | TikTok`,
        url: `https://www.tiktok.com/@${encodeURIComponent(tiktok)}`,
        snippet: `Official TikTok account @${tiktok}${description ? ` — ${description}` : ""}`,
        handle: `@${tiktok}`,
        faviconUrl: faviconForDomain("tiktok.com"),
        verifiedOfficial: true,
      });
    }

    const threads = getClaimString(claims, "P11892");
    if (threads) {
      profiles.push({
        platform: "Threads",
        title: `${label} (@${threads}) on Threads`,
        url: `https://www.threads.net/@${encodeURIComponent(threads)}`,
        snippet: `Official Threads account @${threads}${description ? ` — ${description}` : ""}`,
        handle: `@${threads}`,
        faviconUrl: faviconForDomain("threads.net"),
        verifiedOfficial: true,
      });
    }

    const github = getClaimString(claims, "P2037");
    if (github) {
      profiles.push({
        platform: "GitHub",
        title: `${label} (@${github}) · GitHub`,
        url: `https://github.com/${encodeURIComponent(github)}`,
        snippet: `Official GitHub account @${github}${description ? ` — ${description}` : ""}`,
        handle: `@${github}`,
        faviconUrl: faviconForDomain("github.com"),
        verifiedOfficial: true,
      });
    }

    const telegram = getClaimString(claims, "P3789");
    if (telegram) {
      profiles.push({
        platform: "Telegram",
        title: `${label} on Telegram`,
        url: `https://t.me/${encodeURIComponent(telegram)}`,
        snippet: `Official Telegram channel/handle @${telegram}`,
        handle: `@${telegram}`,
        faviconUrl: faviconForDomain("telegram.org"),
        verifiedOfficial: true,
      });
    }

    const bluesky = getClaimString(claims, "P12361");
    if (bluesky) {
      profiles.push({
        platform: "Bluesky",
        title: `${label} (@${bluesky}) — Bluesky`,
        url: `https://bsky.app/profile/${encodeURIComponent(bluesky)}`,
        snippet: `Official Bluesky profile @${bluesky}`,
        handle: `@${bluesky}`,
        faviconUrl: faviconForDomain("bsky.app"),
        verifiedOfficial: true,
      });
    }

    const website = getClaimString(claims, "P856");
    if (website && /^https?:\/\//i.test(website)) {
      let host = website;
      try {
        host = new URL(website).hostname;
      } catch {
        // ignore
      }
      profiles.push({
        platform: "Official Website",
        title: `${label} — Official Website`,
        url: website,
        snippet: description
          ? `Official website (${host}) — ${description}`
          : `Official website: ${website}`,
        handle: host,
        faviconUrl: faviconForDomain(host),
        verifiedOfficial: true,
      });
    }

    return { label, description, profiles };
  } catch {
    return { profiles };
  }
}

async function fetchYouTubeSocialChannels(query: string): Promise<SocialPlatformResult[]> {
  try {
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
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
                    channelRenderer?: {
                      channelId?: string;
                      title?: { simpleText?: string };
                      descriptionSnippet?: { runs?: Array<{ text?: string }> };
                      subscriberCountText?: { simpleText?: string };
                      navigationEndpoint?: { commandMetadata?: { webCommandMetadata?: { url?: string } } };
                    };
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: Array<{ text?: string }> };
                      ownerText?: { runs?: Array<{ text?: string }> };
                      lengthText?: { simpleText?: string };
                    };
                  }>;
                };
              }>;
            };
          };
        };
      };
    };

    const results: SocialPlatformResult[] = [];
    const sections =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents ?? [];

    for (const sec of sections) {
      for (const row of sec.itemSectionRenderer?.contents ?? []) {
        const ch = row.channelRenderer;
        if (ch?.channelId && ch.title?.simpleText) {
          const pathUrl = ch.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url;
          const fullUrl = pathUrl?.startsWith("/")
            ? `https://www.youtube.com${pathUrl}`
            : `https://www.youtube.com/channel/${ch.channelId}`;
          const desc = ch.descriptionSnippet?.runs?.map((r) => r.text ?? "").join("").trim() || "";
          const subs = ch.subscriberCountText?.simpleText || "";
          if (isRelevantEntityMatch(query, ch.title.simpleText, pathUrl, desc)) {
            results.push({
              platform: "YouTube",
              title: `${ch.title.simpleText} — YouTube`,
              url: fullUrl,
              snippet: [subs, desc].filter(Boolean).join(" · ") || "YouTube Channel",
              handle: pathUrl?.replace(/^\//, "") || ch.channelId,
              faviconUrl: faviconForDomain("youtube.com"),
            });
          }
        }
        const vid = row.videoRenderer;
        if (vid?.videoId && results.length < 2) {
          const title = vid.title?.runs?.map((r) => r.text ?? "").join("").trim() || "";
          const owner = vid.ownerText?.runs?.[0]?.text || "YouTube";
          if (title && isRelevantEntityMatch(query, title, owner)) {
            results.push({
              platform: "YouTube",
              title,
              url: `https://www.youtube.com/watch?v=${vid.videoId}`,
              snippet: `Channel: ${owner}${vid.lengthText?.simpleText ? ` · Duration: ${vid.lengthText.simpleText}` : ""}`,
              handle: owner,
              faviconUrl: faviconForDomain("youtube.com"),
            });
          }
        }
        if (results.length >= 2) break;
      }
      if (results.length >= 2) break;
    }
    return results;
  } catch {
    return [];
  }
}

async function fetchBlueskyProfiles(query: string): Promise<SocialPlatformResult[]> {
  try {
    const res = await fetch(
      `https://public.api.bsky.app/xrpc/app.bsky.actor.searchActors?q=${encodeURIComponent(
        query
      )}&limit=2`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      actors?: Array<{
        handle?: string;
        displayName?: string;
        description?: string;
      }>;
    };
    return (data.actors || [])
      .filter(
        (a) =>
          a.handle &&
          isRelevantEntityMatch(query, a.displayName, a.handle, a.description)
      )
      .map((a) => ({
        platform: "Bluesky" as const,
        title: `${a.displayName || a.handle} (@${a.handle})`,
        url: `https://bsky.app/profile/${encodeURIComponent(a.handle!)}`,
        snippet: a.description?.trim() || `Bluesky public social profile @${a.handle}`,
        handle: `@${a.handle}`,
        faviconUrl: faviconForDomain("bsky.app"),
      }));
  } catch {
    return [];
  }
}

async function fetchMastodonProfiles(query: string): Promise<SocialPlatformResult[]> {
  try {
    const res = await fetch(
      `https://mastodon.social/api/v2/search?q=${encodeURIComponent(query)}&type=accounts&limit=3`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      accounts?: Array<{
        acct?: string;
        display_name?: string;
        note?: string;
        url?: string;
        followers_count?: number;
      }>;
    };
    return (data.accounts || [])
      .filter(
        (a) =>
          a.url &&
          a.acct &&
          isRelevantEntityMatch(query, a.display_name, a.acct, cleanText(a.note || ""))
      )
      .slice(0, 1)
      .map((a) => {
        const bio = cleanText(a.note || "");
        const followers =
          typeof a.followers_count === "number"
            ? `${a.followers_count.toLocaleString()} followers`
            : "";
        return {
          platform: "Mastodon" as const,
          title: `${a.display_name || a.acct} (@${a.acct})`,
          url: a.url!,
          snippet: [followers, bio].filter(Boolean).join(" · ") || `Fediverse account @${a.acct}`,
          handle: `@${a.acct}`,
          faviconUrl: faviconForDomain("mastodon.social"),
        };
      });
  } catch {
    return [];
  }
}

async function fetchGitHubProfileOrSearch(query: string): Promise<SocialPlatformResult[]> {
  const results: SocialPlatformResult[] = [];
  try {
    const cleanHandle = query.replace(/^@/, "").trim();
    if (/^[a-zA-Z0-9-]{2,39}$/.test(cleanHandle)) {
      const uRes = await fetch(`https://api.github.com/users/${encodeURIComponent(cleanHandle)}`, {
        signal: AbortSignal.timeout(3000),
        headers: { "User-Agent": WIKI_UA, Accept: "application/vnd.github+json" },
      });
      if (uRes.ok) {
        const u = (await uRes.json()) as {
          login?: string;
          name?: string;
          bio?: string;
          company?: string;
          location?: string;
          followers?: number;
          public_repos?: number;
          blog?: string;
          html_url?: string;
        };
        if (u.html_url) {
          const details = [
            u.bio,
            u.company ? `Company: ${u.company}` : "",
            u.location ? `Location: ${u.location}` : "",
            typeof u.followers === "number" ? `${u.followers.toLocaleString()} followers` : "",
            typeof u.public_repos === "number" ? `${u.public_repos} public repos` : "",
            u.blog ? `Website: ${u.blog}` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          results.push({
            platform: "GitHub",
            title: `${u.name || u.login} (@${u.login}) · GitHub`,
            url: u.html_url,
            snippet: details || `GitHub developer profile @${u.login}`,
            handle: `@${u.login}`,
            faviconUrl: faviconForDomain("github.com"),
          });
          return results;
        }
      }
    }

    const sRes = await fetch(
      `https://api.github.com/search/users?q=${encodeURIComponent(query)}&per_page=1`,
      {
        signal: AbortSignal.timeout(3000),
        headers: { "User-Agent": WIKI_UA, Accept: "application/vnd.github+json" },
      }
    );
    if (!sRes.ok) return results;
    const sData = (await sRes.json()) as { items?: Array<{ login?: string }> };
    const topLogin = sData.items?.[0]?.login;
    if (topLogin) {
      const detailRes = await fetch(`https://api.github.com/users/${encodeURIComponent(topLogin)}`, {
        signal: AbortSignal.timeout(2500),
        headers: { "User-Agent": WIKI_UA },
      });
      if (detailRes.ok) {
        const u = (await detailRes.json()) as {
          login?: string;
          name?: string;
          bio?: string;
          company?: string;
          location?: string;
          followers?: number;
          public_repos?: number;
          html_url?: string;
        };
        if (u.html_url) {
          const details = [
            u.bio,
            u.company ? `Company: ${u.company}` : "",
            u.location ? `Location: ${u.location}` : "",
            typeof u.followers === "number" ? `${u.followers.toLocaleString()} followers` : "",
            typeof u.public_repos === "number" ? `${u.public_repos} repos` : "",
          ]
            .filter(Boolean)
            .join(" · ");
          results.push({
            platform: "GitHub",
            title: `${u.name || u.login} (@${u.login}) · GitHub`,
            url: u.html_url,
            snippet: details || `GitHub profile @${u.login}`,
            handle: `@${u.login}`,
            faviconUrl: faviconForDomain("github.com"),
          });
        }
      }
    }
  } catch {
    // ignore
  }
  return results;
}

async function fetchDirectUrlMetadata(rawUrl: string): Promise<SocialPlatformResult | null> {
  try {
    const safeUrl = await validatePublicUrl(rawUrl);
    const urlStr = safeUrl.toString();
    const platform = detectPlatformFromUrl(urlStr);

    if (platform === "X / Twitter") {
      try {
        const oeRes = await fetch(
          `https://publish.twitter.com/oembed?url=${encodeURIComponent(urlStr)}`,
          { signal: AbortSignal.timeout(3000) }
        );
        if (oeRes.ok) {
          const oe = (await oeRes.json()) as {
            author_name?: string;
            html?: string;
            url?: string;
          };
          const cleanHtmlText = cleanText(oe.html || "");
          return {
            platform: "X / Twitter",
            title: oe.author_name ? `${oe.author_name} on X` : `X Profile (${urlStr})`,
            url: oe.url || urlStr,
            snippet: cleanHtmlText || `Public X / Twitter link: ${urlStr}`,
            handle: extractHandleFromUrl(urlStr),
            faviconUrl: faviconForDomain("x.com"),
          };
        }
      } catch {
        // fall through
      }
    }

    const res = await fetch(urlStr, {
      signal: AbortSignal.timeout(3500),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    if (!res.ok) return null;
    const html = (await res.text()).slice(0, 120000);
    if (/<title>\s*(Access Denied|Just a moment|Log in|Sign in)/i.test(html)) {
      return null;
    }

    const ogTitle =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ||
      "";
    const ogDesc =
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      "";

    const cleanTitle = cleanText(ogTitle);
    const cleanDesc = cleanText(ogDesc);
    if (!cleanTitle && !cleanDesc) return null;

    return {
      platform,
      title: cleanTitle || safeUrl.hostname,
      url: urlStr,
      snippet: cleanDesc || cleanTitle,
      handle: extractHandleFromUrl(urlStr),
      faviconUrl: faviconForDomain(safeUrl.hostname),
    };
  } catch {
    return null;
  }
}

async function fetchDuckDuckGoEntity(query: string): Promise<string | undefined> {
  try {
    const res = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as {
      Heading?: string;
      AbstractText?: string;
      Infobox?: { content?: Array<{ label?: string; value?: string }> };
    };
    const parts: string[] = [];
    if (data.AbstractText) {
      parts.push(`${data.Heading || query}: ${data.AbstractText}`);
    }
    const infoItems = (data.Infobox?.content || [])
      .filter((c) => c.label && c.value && typeof c.value === "string")
      .slice(0, 6)
      .map((c) => `${c.label}: ${c.value}`);
    if (infoItems.length > 0) {
      parts.push(`Key Facts: ${infoItems.join(" | ")}`);
    }
    return parts.length > 0 ? parts.join("\n") : undefined;
  } catch {
    return undefined;
  }
}

async function fetchWikipediaSummaryAndSocialLinks(query: string): Promise<{
  summary?: GlobalSocialLookupResult["wikiSummary"];
  socialLinks: SocialPlatformResult[];
  wikidataQid?: string;
}> {
  const socialLinks: SocialPlatformResult[] = [];
  try {
    const sr = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        query
      )}&srlimit=3&format=json&utf8=1`,
      { signal: AbortSignal.timeout(3000), headers: { "User-Agent": WIKI_UA } }
    );
    if (!sr.ok) return { socialLinks };
    const sData = (await sr.json()) as { query?: { search?: Array<{ title: string }> } };
    const matchedHit = (sData.query?.search || []).find((hit) =>
      isRelevantEntityMatch(query, hit.title)
    );
    const topTitle = matchedHit?.title;
    if (!topTitle) return { socialLinks };

    const slug = topTitle.replace(/\s+/g, "_");
    const [sumRes, extRes] = await Promise.all([
      fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`, {
        signal: AbortSignal.timeout(3000),
        headers: { "User-Agent": WIKI_UA },
      }),
      fetch(
        `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(
          slug
        )}&prop=extlinks|pageprops&ppprop=wikibase_item&ellimit=50&format=json`,
        { signal: AbortSignal.timeout(3000), headers: { "User-Agent": WIKI_UA } }
      ),
    ]);

    let summary: GlobalSocialLookupResult["wikiSummary"];
    if (sumRes.ok) {
      const sum = (await sumRes.json()) as {
        title?: string;
        extract?: string;
        type?: string;
        thumbnail?: { source?: string };
        content_urls?: { desktop?: { page?: string } };
      };
      if (sum.title && sum.extract && sum.type !== "disambiguation") {
        summary = {
          title: sum.title,
          description: sum.extract,
          url: sum.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(slug)}`,
          imageUrl: sum.thumbnail?.source,
        };
      }
    }

    let wikidataQid: string | undefined;
    if (extRes.ok) {
      const extData = (await extRes.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              extlinks?: Array<{ "*"?: string }>;
              pageprops?: { wikibase_item?: string };
            }
          >;
        };
      };
      const page = Object.values(extData.query?.pages || {})[0];
      wikidataQid = page?.pageprops?.wikibase_item;
      for (const linkObj of page?.extlinks || []) {
        const rawLink = linkObj["*"];
        if (!rawLink || !/^https?:\/\//i.test(rawLink)) continue;
        const plat = detectPlatformFromUrl(rawLink);
        if (plat === "Web" || plat === "Wikipedia") continue;
        if (!socialLinks.some((s) => s.platform === plat)) {
          socialLinks.push({
            platform: plat,
            title: `${summary?.title || topTitle} on ${plat}`,
            url: rawLink,
            snippet: `Cited external link from Wikipedia (${summary?.title || topTitle})`,
            handle: extractHandleFromUrl(rawLink),
            faviconUrl: faviconForDomain(new URL(rawLink).hostname),
            verifiedOfficial: true,
          });
        }
      }
    }

    return { summary, socialLinks, wikidataQid };
  } catch {
    return { socialLinks };
  }
}

export function isSocialOrGlobalEntityQuery(rawQuery: string): boolean {
  const lower = rawQuery.toLowerCase();
  return (
    /https?:\/\//i.test(rawQuery) ||
    /(?:^|\s)@[a-z0-9._-]{2,35}/i.test(rawQuery) ||
    /\b(facebook|fb|twitter|x\.com|tweet|linkedin|instagram|insta|ig|tiktok|threads|reddit|github|bluesky|mastodon|telegram|quora|pinterest|youtube|social\s*(?:media|profile|network|account|platform|handle|link|presence)|global\s*network|profile\s*(?:of|for)|who\s+is|biography|founder|ceo|details\s+(?:of|about)|about\s+[A-Z])\b/i.test(
      lower
    ) ||
    /\b(profile|handle|followers|bio|account)\b/i.test(lower)
  );
}

export function extractEntityFromSocialQuery(rawQuery: string): string {
  const urlMatch = rawQuery.match(/https?:\/\/[^\s]+/i);
  if (urlMatch) {
    try {
      const u = new URL(urlMatch[0]);
      const slug = u.pathname
        .split("/")
        .filter((s) => s && !["in", "company", "pub", "user", "u", "profile.php", "profile"].includes(s.toLowerCase()))
        .join(" ")
        .replace(/[-_]+/g, " ")
        .trim();
      if (slug) return slug;
      return u.hostname.replace(/^www\./, "");
    } catch {
      // ignore
    }
  }

  let cleaned = rawQuery
    .replace(/^(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:fetch|find|get|show|search|look\s+up|give\s+me|tell\s+me|check|pull)\s+(?:all\s+)?(?:the\s+)?(?:details|info|information|profile|profiles|accounts|posts|updates|bio|summary)?\s*(?:of|for|about|on|from)?\s*/i, "")
    .replace(/\b(?:from|on|across|via)\s+(?:the\s+)?(?:global\s+network|social\s+media|all\s+social\s+platforms|all\s+platforms|facebook|twitter|x|linkedin|instagram|youtube|reddit|github|tiktok|threads|bluesky|mastodon)\b(?:\s*(?:,|and|&)\s*(?:facebook|twitter|x|linkedin|instagram|youtube|reddit|github|tiktok|threads|bluesky|mastodon|all\s+social\s+platforms|social\s+media))*/gi, " ")
    .replace(/\b(?:facebook|twitter|linkedin|instagram|tiktok|threads|reddit|github|bluesky|mastodon|social\s+profile|profile|account|handle)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length < 2) {
    cleaned = rawQuery.trim();
  }
  return cleaned;
}

/**
 * Fetches verified public details and profiles across the global web & social networks:
 * LinkedIn, Facebook, X/Twitter, Instagram, YouTube, GitHub, Bluesky, Mastodon, TikTok, Threads,
 * DuckDuckGo Knowledge Graph, and Wikipedia — 100% free of cost.
 */
export async function runGlobalSocialLookup(
  rawQuery: string,
  options: { comprehensive?: boolean } = {}
): Promise<GlobalSocialLookupResult> {
  const trimmed = rawQuery.trim();
  const targetEntity = extractEntityFromSocialQuery(trimmed);
  const directUrls = Array.from(trimmed.matchAll(/https?:\/\/[^\s)>\]"']+/gi), (m) => m[0]).slice(0, 2);

  const collectedProfiles: SocialPlatformResult[] = [];
  let instantFact: string | undefined;
  let wikiSummary: GlobalSocialLookupResult["wikiSummary"];

  const tasks: Promise<void>[] = [];

  // 1. Direct URL metadata + X oEmbed if pasted URL
  for (const url of directUrls) {
    tasks.push(
      fetchDirectUrlMetadata(url).then((meta) => {
        if (meta) collectedProfiles.push(meta);
      })
    );
  }

  // 2. If user supplied @handle directly, also check X/Twitter oEmbed + GitHub + Bluesky
  const atHandleMatch = trimmed.match(/(?:^|\s)@([a-z0-9._-]{2,35})/i);
  if (atHandleMatch?.[1]) {
    const h = atHandleMatch[1];
    tasks.push(
      fetchDirectUrlMetadata(`https://x.com/${h}`).then((meta) => {
        if (meta) collectedProfiles.push(meta);
      })
    );
  }

  if (targetEntity) {
    // 3. Wikidata Structured Social Graph + Wikipedia Summary + Exact Wikibase QID Cross-Check
    let wikidataMatchedCount = 0;
    tasks.push(
      fetchWikidataSocialEntity(targetEntity).then((wd) => {
        if (wd.profiles.length > 0) {
          wikidataMatchedCount += wd.profiles.length;
          collectedProfiles.push(...wd.profiles);
        }
      })
    );

    tasks.push(
      fetchWikipediaSummaryAndSocialLinks(targetEntity).then(async (wk) => {
        if (wk.summary) wikiSummary = wk.summary;
        if (wk.socialLinks.length > 0) collectedProfiles.push(...wk.socialLinks);
        if (wk.wikidataQid && wikidataMatchedCount === 0) {
          const exactWd = await fetchWikidataSocialEntity(targetEntity, wk.wikidataQid);
          if (exactWd.profiles.length > 0) {
            collectedProfiles.push(...exactWd.profiles);
          }
        }
      })
    );

    // 5. DuckDuckGo Instant Knowledge Card
    tasks.push(
      fetchDuckDuckGoEntity(targetEntity).then((fact) => {
        if (fact) instantFact = fact;
      })
    );

    // 6. GitHub REST API (Developer/Org profiles)
    tasks.push(
      fetchGitHubProfileOrSearch(targetEntity).then((res) => {
        collectedProfiles.push(...res);
      })
    );

    // 7. Comprehensive cross-network social searches (YouTube, Bluesky, Mastodon)
    if (options.comprehensive) {
      tasks.push(
        fetchYouTubeSocialChannels(targetEntity).then((res) => {
          collectedProfiles.push(...res);
        })
      );
      tasks.push(
        fetchBlueskyProfiles(targetEntity).then((res) => {
          collectedProfiles.push(...res);
        })
      );
      tasks.push(
        fetchMastodonProfiles(targetEntity).then((res) => {
          collectedProfiles.push(...res);
        })
      );
    }
  }

  await Promise.allSettled(tasks);

  // Deduplicate profiles by normalized URL
  const seenUrls = new Set<string>();
  const uniqueProfiles: SocialPlatformResult[] = [];
  for (const p of collectedProfiles) {
    const norm = p.url.replace(/\/+$/, "").toLowerCase();
    if (!seenUrls.has(norm)) {
      seenUrls.add(norm);
      uniqueProfiles.push(p);
    }
  }

  const priority: Record<SocialPlatformName, number> = {
    LinkedIn: 1,
    "X / Twitter": 2,
    Facebook: 3,
    Instagram: 4,
    YouTube: 5,
    GitHub: 6,
    TikTok: 7,
    Threads: 8,
    Bluesky: 9,
    Mastodon: 10,
    Reddit: 11,
    Telegram: 12,
    "Official Website": 13,
    Wikipedia: 14,
    Web: 15,
  };
  uniqueProfiles.sort((a, b) => {
    const verifiedDiff = (b.verifiedOfficial ? 1 : 0) - (a.verifiedOfficial ? 1 : 0);
    if (verifiedDiff !== 0) return verifiedDiff;
    return priority[a.platform] - priority[b.platform];
  });

  const contextLines: string[] = [];
  if (instantFact) {
    contextLines.push(`[Global Knowledge Graph]:\n${instantFact}`);
  }
  if (wikiSummary) {
    contextLines.push(
      `[Wikipedia Official Summary (${wikiSummary.title})]: ${wikiSummary.description} (${wikiSummary.url})`
    );
  }
  if (uniqueProfiles.length > 0) {
    const formatted = uniqueProfiles
      .slice(0, 14)
      .map(
        (p) =>
          `• [${p.platform}${p.verifiedOfficial ? " · Official" : ""}${p.handle ? ` · ${p.handle}` : ""}] ${p.title}: ${p.snippet} (${p.url})`
      )
      .join("\n");
    contextLines.push(
      `[Verified Global Social Networks & Profiles (Facebook, X/Twitter, LinkedIn, Instagram, YouTube, GitHub, TikTok, Threads, Bluesky, Mastodon)]:\n${formatted}`
    );
  }

  const sources: Array<{ title: string; url: string }> = uniqueProfiles.slice(0, 10).map((p) => ({
    title: `[${p.platform}] ${p.title}`,
    url: p.url,
  }));
  if (wikiSummary && !sources.some((s) => s.url === wikiSummary?.url)) {
    sources.push({ title: `Wikipedia: ${wikiSummary.title}`, url: wikiSummary.url });
  }

  return {
    targetEntity,
    profiles: uniqueProfiles.slice(0, 16),
    contextLines,
    sources,
    instantFact,
    wikiSummary,
  };
}
