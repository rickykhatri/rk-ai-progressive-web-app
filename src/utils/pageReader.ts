import dns from "dns/promises";
import net from "net";

export interface InlineSegment {
  text: string;
  href?: string;
}

export type ReaderBlock =
  | { type: "h1" | "h2" | "h3"; text: string }
  | { type: "p"; segments: InlineSegment[] }
  | { type: "li"; segments: InlineSegment[] }
  | { type: "quote"; text: string }
  | { type: "code"; text: string }
  | { type: "image"; src: string; alt: string };

export interface PageLinkItem {
  title: string;
  url: string;
  hostname: string;
}

export interface ReadablePageData {
  url: string;
  finalUrl: string;
  hostname: string;
  faviconUrl: string;
  title: string;
  siteName: string;
  description: string;
  byline?: string;
  imageUrl?: string;
  contentType: string;
  canEmbed: boolean;
  isImage?: boolean;
  readTimeMinutes: number;
  blocks: ReaderBlock[];
  relatedLinks: PageLinkItem[];
  plainTextExcerpt: string;
  warning?: string;
}

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_REDIRECTS = 4;
const FETCH_TIMEOUT_MS = 10_000;

function isPrivateOrReservedIPv4(ip: string): boolean {
  const parts = ip.split(".").map((n) => Number(n));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // loopback 127.0.0.0/8
  if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 192 && b === 0) return true; // 192.0.0.0/24 & TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIP(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const ver = net.isIP(ip);
  if (ver === 4) {
    return isPrivateOrReservedIPv4(ip);
  }
  if (ver === 6) {
    if (ip === "::" || ip === "::1") return true;
    // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
    if (ip.startsWith("::ffff:")) {
      const mapped = ip.slice(7);
      if (net.isIP(mapped) === 4) return isPrivateOrReservedIPv4(mapped);
    }
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // unique local fc00::/7
    if (ip.startsWith("fe8") || ip.startsWith("fe9") || ip.startsWith("fea") || ip.startsWith("feb")) {
      return true; // link-local fe80::/10
    }
    if (ip.startsWith("ff")) return true; // multicast
    return false;
  }
  return true;
}

export async function validatePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL format.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https links can be opened.");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Local or internal network addresses cannot be opened.");
  }

  // Literal IP check
  if (net.isIP(host)) {
    if (isPrivateOrReservedIP(host)) {
      throw new Error("Private or loopback IP addresses cannot be opened.");
    }
    return parsed;
  }

  // DNS resolution check (guards against DNS rebinding / private A/AAAA records)
  let records: Array<{ address: string; family: number }> = [];
  try {
    records = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error(`Could not resolve host "${host}".`);
  }

  if (!records.length) {
    throw new Error(`Host "${host}" did not resolve to any address.`);
  }

  for (const rec of records) {
    if (isPrivateOrReservedIP(rec.address)) {
      throw new Error("Target host resolves to a restricted network address.");
    }
  }

  return parsed;
}

function resolveSafeHttpUrl(rawHref: string, baseUrl: string): string | undefined {
  if (!rawHref) return undefined;
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith("#") || /^(javascript|data|vbscript|mailto|tel):/i.test(trimmed)) {
    return undefined;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return undefined;
    }
    return resolved.toString();
  } catch {
    return undefined;
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;/gi, "–")
    .replace(/&mdash;/gi, "—")
    .replace(/&hellip;/gi, "…")
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function getAttr(tag: string, name: string): string | undefined {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>` + "`" + `]+))`, "i");
  const m = re.exec(tag);
  const val = m?.[1] ?? m?.[2] ?? m?.[3];
  return val ? decodeHtmlEntities(val.trim()) : undefined;
}

function getMetaContent(html: string, names: string[]): string | undefined {
  const metas = html.match(/<meta\b[^>]*>/gi) ?? [];
  const lowerTargets = new Set(names.map((n) => n.toLowerCase()));
  for (const tag of metas) {
    const key = (getAttr(tag, "property") ?? getAttr(tag, "name") ?? "").toLowerCase();
    if (lowerTargets.has(key)) {
      const content = getAttr(tag, "content");
      if (content) return content;
    }
  }
  return undefined;
}

function parseInlineSegments(fragment: string, baseUrl: string): InlineSegment[] {
  const segments: InlineSegment[] = [];
  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = anchorRe.exec(fragment)) !== null) {
    if (match.index > lastIndex) {
      const before = stripTags(fragment.slice(lastIndex, match.index));
      if (before) segments.push({ text: before });
    }
    const attrs = match[1] ?? "";
    const inner = stripTags(match[2] ?? "");
    const rawHref = getAttr(`<a ${attrs}>`, "href");
    const safeHref = rawHref ? resolveSafeHttpUrl(rawHref, baseUrl) : undefined;
    if (inner) {
      segments.push({ text: inner, href: safeHref });
    }
    lastIndex = anchorRe.lastIndex;
  }

  if (lastIndex < fragment.length) {
    const after = stripTags(fragment.slice(lastIndex));
    if (after) segments.push({ text: after });
  }

  return segments;
}

function normalizeSpacing(segments: InlineSegment[]): InlineSegment[] {
  return segments
    .map((s, idx) => {
      let text = s.text;
      if (idx > 0 && !text.startsWith(" ") && !/^[.,;:!?)\]]/.test(text)) {
        text = ` ${text}`;
      }
      return { ...s, text };
    })
    .filter((s) => s.text.length > 0);
}

function detectCanEmbed(headers: Headers): boolean {
  const xfo = (headers.get("x-frame-options") ?? "").toLowerCase();
  if (xfo.includes("deny") || xfo.includes("sameorigin") || xfo.includes("allow-from")) {
    return false;
  }
  const csp = (headers.get("content-security-policy") ?? "").toLowerCase();
  if (csp.includes("frame-ancestors")) {
    if (csp.includes("frame-ancestors 'none'") || csp.includes("frame-ancestors 'self'")) {
      return false;
    }
    // Any explicit frame-ancestors policy usually restricts third-party origins
    const m = /frame-ancestors\s+([^;]+)/i.exec(csp);
    if (m && !m[1].includes("*")) {
      return false;
    }
  }
  return true;
}

function extractMainHtml(rawHtml: string): string {
  // Remove noisy non-content elements first
  const cleaned = rawHtml
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<template\b[\s\S]*?<\/template>/gi, " ")
    .replace(/<form\b[\s\S]*?<\/form>/gi, " ")
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, " ");

  // Prefer <article>, then <main>, then <body>
  const articleMatch = /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(cleaned);
  if (articleMatch && stripTags(articleMatch[1]).length > 240) {
    return articleMatch[1];
  }
  const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(cleaned);
  if (mainMatch && stripTags(mainMatch[1]).length > 200) {
    return mainMatch[1];
  }
  const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(cleaned);
  return bodyMatch ? bodyMatch[1] : cleaned;
}

async function readBodyWithLimit(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    const text = await res.text();
    return text.slice(0, maxBytes);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        chunks.push(value.subarray(0, maxBytes - total));
        total = maxBytes;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

export async function fetchReadablePage(rawUrl: string): Promise<ReadablePageData> {
  let currentUrl = await validatePublicUrl(rawUrl);
  let response: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(currentUrl.toString(), {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,image/*;q=0.8,*/*;q=0.5",
        "Accept-Language": "en-US,en;q=0.9",
        "Upgrade-Insecure-Requests": "1",
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc || hop === MAX_REDIRECTS) {
        throw new Error("Too many redirects while loading this page.");
      }
      const nextRaw = new URL(loc, currentUrl.toString()).toString();
      currentUrl = await validatePublicUrl(nextRaw);
      continue;
    }

    response = res;
    break;
  }

  if (!response) {
    throw new Error("Could not fetch page.");
  }

  const finalUrl = currentUrl.toString();
  const hostname = currentUrl.hostname.replace(/^www\./i, "");
  const faviconUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`;
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  const canEmbed = detectCanEmbed(response.headers);

  if (contentType.startsWith("image/")) {
    return {
      url: rawUrl,
      finalUrl,
      hostname,
      faviconUrl,
      title: decodeURIComponent(currentUrl.pathname.split("/").pop() || hostname),
      siteName: hostname,
      description: "Image resource",
      imageUrl: finalUrl,
      contentType,
      canEmbed: true,
      isImage: true,
      readTimeMinutes: 1,
      blocks: [{ type: "image", src: finalUrl, alt: hostname }],
      relatedLinks: [],
      plainTextExcerpt: "",
    };
  }

  if (!response.ok) {
    return {
      url: rawUrl,
      finalUrl,
      hostname,
      faviconUrl,
      title: hostname,
      siteName: hostname,
      description: "",
      contentType,
      canEmbed,
      readTimeMinutes: 1,
      blocks: [],
      relatedLinks: [],
      plainTextExcerpt: "",
      warning: `This website responded with HTTP ${response.status}. You can try switching to Live Site view or opening it in your browser.`,
    };
  }

  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml") && !contentType.includes("text/plain")) {
    return {
      url: rawUrl,
      finalUrl,
      hostname,
      faviconUrl,
      title: decodeURIComponent(currentUrl.pathname.split("/").pop() || hostname),
      siteName: hostname,
      description: `File type: ${contentType || "unknown"}`,
      contentType,
      canEmbed,
      readTimeMinutes: 1,
      blocks: [],
      relatedLinks: [],
      plainTextExcerpt: "",
      warning: "This link points to a non-webpage resource (such as a PDF or download). Switch to Live Site view or open it directly.",
    };
  }

  const body = await readBodyWithLimit(response, MAX_BYTES);

  if (contentType.includes("text/plain")) {
    const paragraphs = body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean)
      .slice(0, 80);
    return {
      url: rawUrl,
      finalUrl,
      hostname,
      faviconUrl,
      title: decodeURIComponent(currentUrl.pathname.split("/").pop() || hostname),
      siteName: hostname,
      description: paragraphs[0]?.slice(0, 180) ?? "",
      contentType,
      canEmbed,
      readTimeMinutes: Math.max(1, Math.ceil(body.split(/\s+/).length / 220)),
      blocks: paragraphs.map((text) => ({ type: "p", segments: [{ text }] })),
      relatedLinks: [],
      plainTextExcerpt: body.slice(0, 4000),
    };
  }

  // Extract head metadata
  const titleTagMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(body);
  const title =
    getMetaContent(body, ["og:title", "twitter:title"]) ||
    (titleTagMatch ? stripTags(titleTagMatch[1]) : "") ||
    hostname;
  const siteName = getMetaContent(body, ["og:site_name", "application-name"]) || hostname;
  const description = getMetaContent(body, ["og:description", "description", "twitter:description"]) || "";
  const byline = getMetaContent(body, ["author", "article:author"]);
  const rawOgImg = getMetaContent(body, ["og:image", "twitter:image"]);
  const imageUrl = rawOgImg ? resolveSafeHttpUrl(rawOgImg, finalUrl) : undefined;

  const mainHtml = extractMainHtml(body);
  const blocks: ReaderBlock[] = [];
  const seenText = new Set<string>();
  const seenImages = new Set<string>();
  if (imageUrl) seenImages.add(imageUrl);

  const blockRe =
    /<(h1|h2|h3|p|li|blockquote|pre)\b[^>]*>([\s\S]*?)<\/\1>|<img\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  let wordCount = 0;

  while ((m = blockRe.exec(mainHtml)) !== null && blocks.length < 180) {
    if (m[1]) {
      const tag = m[1].toLowerCase();
      const inner = m[2] ?? "";

      if (tag === "pre") {
        const codeText = decodeHtmlEntities(inner.replace(/<[^>]+>/g, "")).trim();
        if (codeText.length > 0 && codeText.length < 4000) {
          blocks.push({ type: "code", text: codeText });
          wordCount += codeText.split(/\s+/).length;
        }
        continue;
      }

      if (tag === "blockquote") {
        const quoteText = stripTags(inner);
        if (quoteText.length >= 16 && !seenText.has(quoteText)) {
          seenText.add(quoteText);
          blocks.push({ type: "quote", text: quoteText });
          wordCount += quoteText.split(/\s+/).length;
        }
        continue;
      }

      if (tag === "h1" || tag === "h2" || tag === "h3") {
        const headingText = stripTags(inner);
        if (headingText.length >= 2 && headingText.length <= 240 && !seenText.has(headingText)) {
          seenText.add(headingText);
          blocks.push({ type: tag, text: headingText });
          wordCount += headingText.split(/\s+/).length;
        }
        continue;
      }

      if (tag === "p" || tag === "li") {
        const rawText = stripTags(inner);
        const minLen = tag === "li" ? 8 : 22;
        if (rawText.length < minLen || seenText.has(rawText)) continue;
        // Skip common cookie/nav boilerplate
        if (/^(cookie|accept all|manage preferences|sign in|log in|subscribe to our newsletter)/i.test(rawText) && rawText.length < 120) {
          continue;
        }
        seenText.add(rawText);
        const segments = normalizeSpacing(parseInlineSegments(inner, finalUrl));
        if (segments.length > 0) {
          blocks.push({ type: tag, segments });
          wordCount += rawText.split(/\s+/).length;
        }
      }
    } else if (m[3]) {
      const tagStr = `<img ${m[3]}>`;
      const rawSrc = getAttr(tagStr, "src") ?? getAttr(tagStr, "data-src");
      const src = rawSrc ? resolveSafeHttpUrl(rawSrc, finalUrl) : undefined;
      const alt = getAttr(tagStr, "alt") ?? "";
      if (src && !seenImages.has(src) && !/favicon|sprite|pixel|1x1|logo-small|avatar/i.test(src)) {
        seenImages.add(src);
        if (blocks.filter((b) => b.type === "image").length < 6) {
          blocks.push({ type: "image", src, alt });
        }
      }
    }
  }

  // Extract notable links for quick in-window navigation
  const relatedLinks: PageLinkItem[] = [];
  const seenLinkUrls = new Set<string>([finalUrl]);
  const linkRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let lm: RegExpExecArray | null;
  while ((lm = linkRe.exec(mainHtml)) !== null && relatedLinks.length < 12) {
    const attrs = lm[1] ?? "";
    const label = stripTags(lm[2] ?? "");
    const rawHref = getAttr(`<a ${attrs}>`, "href");
    const safeUrl = rawHref ? resolveSafeHttpUrl(rawHref, finalUrl) : undefined;
    if (!safeUrl || seenLinkUrls.has(safeUrl)) continue;
    if (label.length < 10 || label.length > 100) continue;
    try {
      const linkHost = new URL(safeUrl).hostname.replace(/^www\./i, "");
      seenLinkUrls.add(safeUrl);
      relatedLinks.push({ title: label, url: safeUrl, hostname: linkHost });
    } catch {
      // ignore invalid URL
    }
  }

  const plainTextExcerpt = blocks
    .filter((b) => b.type !== "image")
    .map((b) => {
      if (b.type === "p" || b.type === "li") return b.segments.map((s) => s.text).join("");
      return b.text;
    })
    .join("\n\n")
    .slice(0, 4500);

  return {
    url: rawUrl,
    finalUrl,
    hostname,
    faviconUrl,
    title,
    siteName,
    description,
    byline,
    imageUrl,
    contentType,
    canEmbed,
    readTimeMinutes: Math.max(1, Math.ceil(wordCount / 220)),
    blocks,
    relatedLinks,
    plainTextExcerpt,
    warning:
      blocks.length === 0
        ? "This page relies heavily on client-side JavaScript. Switch to Live Site view to interact with it directly."
        : undefined,
  };
}
