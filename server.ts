import "dotenv/config";
import express, { type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { getFreeRealtimeData, type RealtimeDataResult } from "./src/utils/freeRealtimeData.ts";
import { runGlobalSocialLookup } from "./src/utils/globalSocialLookup.ts";
import { parseUploadedFile } from "./src/utils/fileParser.ts";
import { callMcpTool, getMcpStatus, type McpToolDefinition } from "./src/utils/mcpClient.ts";
import { fetchGoogleSuggestions, runBrowserStyleSearch } from "./src/utils/webSearchEngine.ts";
import { fetchReadablePage, validatePublicUrl } from "./src/utils/pageReader.ts";
import { generateFreeAIImage } from "./src/utils/aiMediaEngine.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

const ALLOWED_MODELS = new Set(["gemini-3.5-flash-lite", "gemini-helium", "gemini-4-hydrogen"]);
const ALLOWED_THINKING_LEVELS = new Set(["low", "medium", "high"]);

interface AttachmentPayload {
  name: string;
  mimeType: string;
  data: string;
  rawBase64?: string;
  metaLabel?: string;
  kind: "image" | "text" | "document";
}

interface ChatMessagePayload {
  role: "user" | "assistant";
  text: string;
  attachments?: AttachmentPayload[];
}

interface GroundedSource {
  url: string;
  title?: string;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function formatContentForUserTurn(msg: ChatMessagePayload) {
  const blocks: Array<
    | { type: "text"; text: string }
    | { type: "image"; mime_type: string; data: string }
    | { type: "document"; mime_type: string; data: string }
  > = [];

  const textAttachments = (msg.attachments ?? []).filter(
    (a) => a.kind === "text" || a.kind === "document"
  );
  const imageAttachments = (msg.attachments ?? []).filter((a) => a.kind === "image");
  const documentBinaryAttachments = (msg.attachments ?? []).filter(
    (a) => a.kind === "document" && Boolean(a.rawBase64)
  );

  for (const img of imageAttachments) {
    if (img.data && img.mimeType.startsWith("image/")) {
      blocks.push({
        type: "image",
        mime_type: img.mimeType,
        data: img.data,
      });
    }
  }

  for (const doc of documentBinaryAttachments) {
    if (doc.rawBase64) {
      blocks.push({
        type: "document",
        mime_type: "application/pdf",
        data: doc.rawBase64,
      });
    }
  }

  const userPrompt = msg.text?.trim() ?? "";
  let combinedText = userPrompt;

  if (textAttachments.length > 0) {
    const fileContext = textAttachments
      .map((f) => {
        const meta = f.metaLabel ? ` (${f.metaLabel})` : "";
        return `[Attached file: ${f.name}${meta}]\n${f.data.slice(0, 48000)}`;
      })
      .join("\n\n");

    if (combinedText) {
      combinedText = `${combinedText}\n\n${fileContext}`;
    } else {
      combinedText = `Please read the attached file(s) thoroughly and explain all key details, structure, data, figures, and insights clearly:\n\n${fileContext}`;
    }
  }

  if (combinedText) {
    blocks.push({ type: "text", text: combinedText });
  } else if (blocks.length > 0) {
    blocks.push({
      type: "text",
      text: "Please examine the attached file(s)/image(s) thoroughly: read any visible text, numbers, tables, or visual details, and explain everything clearly.",
    });
  }

  return blocks;
}

function extractSources(steps: unknown): GroundedSource[] {
  if (!Array.isArray(steps)) return [];
  const seen = new Set<string>();
  const sources: GroundedSource[] = [];

  for (const step of steps) {
    if (step && typeof step === "object" && (step as { type?: string }).type === "model_output") {
      const content = (step as { content?: unknown }).content;
      if (!Array.isArray(content)) continue;
      for (const block of content) {
        if (block && typeof block === "object" && (block as { type?: string }).type === "text") {
          const annotations = (block as { annotations?: unknown }).annotations;
          if (!Array.isArray(annotations)) continue;
          for (const ann of annotations) {
            if (
              ann &&
              typeof ann === "object" &&
              (ann as { type?: string }).type === "url_citation" &&
              typeof (ann as { url?: unknown }).url === "string"
            ) {
              const url = (ann as { url: string }).url;
              if (!seen.has(url)) {
                seen.add(url);
                sources.push({
                  url,
                  title: typeof (ann as { title?: unknown }).title === "string"
                    ? (ann as { title: string }).title
                    : undefined,
                });
              }
            }
          }
        }
      }
    }
  }
  return sources;
}

function isRateLimitError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    raw.includes("resource_exhausted") ||
    raw.includes("429") ||
    raw.includes("quota") ||
    raw.includes("rate limit")
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      status: 403,
      message: "Gemini API key is invalid or missing. Please verify your API key in Settings > Secrets.",
    };
  }
  if (isRateLimitError(err)) {
    return {
      status: 429,
      message:
        "Upstream Gemini API quota/rate limit reached on the current free-tier key. Wait a few seconds, or select a billing-enabled API key in Settings > Secrets for higher quota.",
    };
  }
  return {
    status: 500,
    message: raw || "Unable to complete AI request.",
  };
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.use(express.json({ limit: "30mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      app: "Rk Ai",
      configured: Boolean(getAiClient()),
    });
  });

  app.all(["/share-target", "/share-target/"], (_req: Request, res: Response) => {
    res.redirect(303, "/?shared=1");
  });

  app.get("/api/mcp/status", async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === "1" || req.query.refresh === "true";
    const status = await getMcpStatus(forceRefresh);
    res.json(status);
  });

  app.post("/api/mcp/call", async (req: Request, res: Response) => {
    const { name, arguments: rawArgs } = (req.body ?? {}) as {
      name?: unknown;
      arguments?: unknown;
    };

    if (typeof name !== "string" || !name.trim()) {
      res.status(400).json({ ok: false, error: "Missing MCP tool name." });
      return;
    }

    const args =
      rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
        ? (rawArgs as Record<string, unknown>)
        : {};

    const result = await callMcpTool(name, args);
    res.status(result.ok ? 200 : 502).json(result);
  });

  app.get("/api/google-suggest", async (req: Request, res: Response) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 200) : "";
    if (!q.trim()) {
      res.json({ suggestions: [] });
      return;
    }
    const suggestions = await fetchGoogleSuggestions(q);
    res.json({ suggestions });
  });

  app.post("/api/google-search", async (req: Request, res: Response) => {
    const { query, page } = (req.body ?? {}) as { query?: unknown; page?: unknown };
    if (typeof query !== "string" || !query.trim()) {
      res.status(400).json({ error: "Missing search query." });
      return;
    }
    const pageNum = typeof page === "number" && Number.isFinite(page) ? page : 1;
    try {
      const results = await runBrowserStyleSearch(query.slice(0, 300), pageNum);
      res.json(results);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to complete web search.",
      });
    }
  });

  app.get("/api/social-search", async (req: Request, res: Response) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!q || q.length > 300) {
      res.status(400).json({ error: "A valid search query or URL is required.", profiles: [] });
      return;
    }
    try {
      const data = await runGlobalSocialLookup(q, { comprehensive: true });
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to search global social networks.",
        profiles: [],
      });
    }
  });

  app.post("/api/fetch-page", async (req: Request, res: Response) => {
    const { url } = (req.body ?? {}) as { url?: unknown };
    if (typeof url !== "string" || !url.trim() || url.length > 2048) {
      res.status(400).json({ error: "A valid web URL is required." });
      return;
    }
    try {
      const page = await fetchReadablePage(url.trim());
      res.json(page);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load web page.";
      const isValidation = /Invalid URL|Only http|Local or internal|Private or loopback|restricted network/i.test(
        msg
      );
      res.status(isValidation ? 400 : 502).json({ error: msg });
    }
  });

  app.get("/api/web-proxy", async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!rawUrl || rawUrl.length > 2048) {
      res.status(400).type("text/html").send("<h3>Invalid web URL.</h3>");
      return;
    }

    const escapeAttr = (s: string) =>
      s
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    try {
      let currentUrl = await validatePublicUrl(rawUrl);
      let upstream: globalThis.Response | null = null;

      for (let hop = 0; hop <= 4; hop++) {
        const resp = await fetch(currentUrl.toString(), {
          method: "GET",
          redirect: "manual",
          signal: AbortSignal.timeout(10000),
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
          },
        });
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get("location");
          if (!loc || hop === 4) {
            throw new Error("Too many redirects while loading this page.");
          }
          const nextRaw = new URL(loc, currentUrl.toString()).toString();
          currentUrl = await validatePublicUrl(nextRaw);
          continue;
        }
        upstream = resp;
        break;
      }

      if (!upstream) {
        throw new Error("Upstream page did not respond.");
      }

      const finalUrl = currentUrl.toString();
      const contentType = (upstream.headers.get("content-type") ?? "text/html").toLowerCase();

      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "no-store");

      // Image / media / text passthrough (capped at 4 MB)
      if (contentType.startsWith("image/") || contentType.startsWith("text/plain")) {
        const buf = Buffer.from(await upstream.arrayBuffer()).subarray(0, 4 * 1024 * 1024);
        res.status(upstream.status).setHeader("Content-Type", contentType).send(buf);
        return;
      }

      if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
        res
          .status(200)
          .setHeader("Content-Type", "text/html; charset=utf-8")
          .send(
            `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:2rem;background:#0f172a;color:#e2e8f0"><h3>Preview unavailable for this file type</h3><p style="opacity:.8">Content type: ${escapeAttr(contentType)}</p></body></html>`
          );
        return;
      }

      const rawText = await upstream.text();
      const html = rawText.slice(0, 2_000_000);
      const isBotBlocked =
        upstream.status === 401 ||
        upstream.status === 403 ||
        upstream.status === 429 ||
        upstream.status === 503 ||
        /<title>\s*(?:access denied|just a moment|attention required|robot or human|403 forbidden)\s*<\/title>/i.test(
          html.slice(0, 4000)
        ) ||
        /errors\.edgesuite\.net|cf-browser-verification|challenges\.cloudflare\.com/i.test(
          html.slice(0, 8000)
        );

      if (isBotBlocked) {
        const host = currentUrl.hostname.replace(/^www\./i, "");
        const slugQuery = currentUrl.pathname
          .split("/")
          .filter(Boolean)
          .join(" ")
          .replace(/[-_]+/g, " ")
          .replace(/\b(?:articleshow|cms|html|htm|php|aspx|\d{5,})\b/gi, " ")
          .replace(/\s+/g, " ")
          .trim();

        const searchTerms = slugQuery.length >= 4 ? `site:${host} ${slugQuery}` : `site:${host}`;
        const items: Array<{ title: string; url: string; snippet: string }> = [];
        const seen = new Set<string>();

        const decodeXml = (s: string) =>
          s
            .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
            .replace(/<[^>]+>/g, " ")
            .replace(/&amp;/g, "&")
            .replace(/&quot;/g, '"')
            .replace(/&#39;|&apos;/g, "'")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/\s+/g, " ")
            .trim();

        // Try direct site RSS (e.g., Economic Times RSS) & Google News/Bing RSS in parallel
        const tasks: Array<Promise<void>> = [];

        if (/economictimes\.indiatimes\.com$/i.test(host)) {
          tasks.push(
            fetch("https://economictimes.indiatimes.com/rssfeedstopstories.cms", {
              signal: AbortSignal.timeout(4000),
              headers: { "User-Agent": "Mozilla/5.0" },
            })
              .then(async (r) => {
                if (!r.ok) return;
                const xml = await r.text();
                for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
                  const b = m[1];
                  const t = decodeXml(b.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
                  const l = decodeXml(b.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
                  const d = decodeXml(b.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? "");
                  if (!t || !l || !l.startsWith("http") || seen.has(l)) continue;
                  seen.add(l);
                  items.push({ title: t, url: l, snippet: d.slice(0, 180) });
                  if (items.length >= 10) break;
                }
              })
              .catch(() => {})
          );
        }

        tasks.push(
          fetch(
            `https://news.google.com/rss/search?q=${encodeURIComponent(searchTerms)}&hl=en-IN&gl=IN&ceid=IN:en`,
            { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "Mozilla/5.0" } }
          )
            .then(async (r) => {
              if (!r.ok) return;
              const xml = await r.text();
              for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
                const b = m[1];
                const t = decodeXml(b.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
                const l = decodeXml(b.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
                const pub = decodeXml(b.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1] ?? "");
                if (!t || !l || !l.startsWith("http") || seen.has(l)) continue;
                seen.add(l);
                items.push({ title: t, url: l, snippet: pub.replace(/\s*GMT$/, "") });
                if (items.length >= 14) break;
              }
            })
            .catch(() => {})
        );

        tasks.push(
          fetch(
            `https://www.bing.com/search?q=${encodeURIComponent(searchTerms)}&format=rss&count=8`,
            { signal: AbortSignal.timeout(4000), headers: { "User-Agent": "Mozilla/5.0" } }
          )
            .then(async (r) => {
              if (!r.ok) return;
              const xml = await r.text();
              for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
                const b = m[1];
                const t = decodeXml(b.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "");
                const l = decodeXml(b.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? "");
                const d = decodeXml(b.match(/<description>([\s\S]*?)<\/description>/)?.[1] ?? "");
                if (!t || !l || !l.startsWith("http") || seen.has(l)) continue;
                seen.add(l);
                items.push({ title: t, url: l, snippet: d.slice(0, 180) });
                if (items.length >= 18) break;
              }
            })
            .catch(() => {})
        );

        await Promise.allSettled(tasks);

        const cardsHtml = items
          .slice(0, 10)
          .map(
            (it) =>
              `<a class="card" href="${escapeAttr(it.url)}" target="_blank" rel="noopener noreferrer">
                <div class="card-title">${escapeAttr(it.title)}</div>
                ${it.snippet ? `<div class="card-sub">${escapeAttr(it.snippet)}</div>` : ""}
              </a>`
          )
          .join("");

        const safeHost = escapeAttr(host);
        const safeUrl = escapeAttr(finalUrl);
        res
          .status(200)
          .setHeader("Content-Type", "text/html; charset=utf-8")
          .send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${safeHost} — Live Digest</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, sans-serif; background: #0f172a; color: #e2e8f0; line-height: 1.5; padding: 20px; }
  .wrap { max-width: 760px; margin: 0 auto; }
  .banner { background: #1e293b; border: 1px solid #334155; border-radius: 14px; padding: 16px 18px; margin-bottom: 18px; }
  .badge { display: inline-block; font-size: 11px; font-weight: 600; color: #fbbf24; background: rgba(251,191,36,.12); border: 1px solid rgba(251,191,36,.3); padding: 2px 8px; border-radius: 999px; margin-bottom: 8px; }
  h1 { font-size: 18px; margin: 0 0 6px; color: #f8fafc; }
  p { margin: 0 0 12px; font-size: 13px; color: #94a3b8; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 10px; font-size: 12px; font-weight: 600; text-decoration: none; cursor: pointer; border: 1px solid #475569; background: #0f172a; color: #f8fafc; }
  .btn-primary { background: #6366f1; border-color: #6366f1; color: #fff; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .04em; color: #94a3b8; margin: 18px 0 10px; }
  .card { display: block; text-decoration: none; color: inherit; background: #1e293b; border: 1px solid #334155; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; transition: border-color .15s; }
  .card:hover { border-color: #6366f1; }
  .card-title { font-size: 14px; font-weight: 600; color: #f8fafc; margin-bottom: 4px; }
  .card-sub { font-size: 12px; color: #94a3b8; }
</style>
<script>
  try { window.parent.postMessage({ type: "RK_AI_TITLE", title: ${JSON.stringify(host + " — Live Digest")} }, "*"); } catch (e) {}
  document.addEventListener("click", function(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest("[data-rk-ask]") : null;
    if (btn) {
      ev.preventDefault();
      window.parent.postMessage({ type: "RK_AI_SUMMARIZE" }, "*");
    }
  });
</script>
</head>
<body>
<div class="wrap">
  <div class="banner">
    <div class="badge">Site blocks embedded frames (${upstream.status})</div>
    <h1>${safeHost} restricts in-app embedding</h1>
    <p>This website uses anti-bot &amp; frame-blocking protection that refuses embedded browsers. Browse the live stories below, summarize it in chat, or open the full page directly in your device browser.</p>
    <div class="actions">
      <a class="btn btn-primary" href="${safeUrl}" target="_blank" rel="noopener noreferrer">Open ${safeHost} in Browser ↗</a>
      <button type="button" class="btn" data-rk-ask="1">Search &amp; Summarize in Chat</button>
    </div>
  </div>
  ${
    cardsHtml
      ? `<h2>Latest live stories &amp; results from ${safeHost}</h2>${cardsHtml}`
      : `<p>Tap <strong>Open ${safeHost} in Browser</strong> above to view this site directly, or tap <strong>Search &amp; Summarize in Chat</strong> to get the key details inside Rk Ai.</p>`
  }
</div>
</body>
</html>`);
        return;
      }

      // Remove frame-blocking meta tags only for isolated sandbox preview
      const cleanedHtml = html
        .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:content-security-policy|x-frame-options)["']?[^>]*>/gi, "")
        .replace(/<base\b[^>]*>/gi, "");

      const safeBase = escapeAttr(finalUrl);
      const bridgeScript = `<base href="${safeBase}"><script>(function(){
  try { window.parent.postMessage({ type: "RK_AI_TITLE", title: document.title || "", url: ${JSON.stringify(finalUrl)} }, "*"); } catch (e) {}
  document.addEventListener("DOMContentLoaded", function(){
    try { window.parent.postMessage({ type: "RK_AI_TITLE", title: document.title || "", url: ${JSON.stringify(finalUrl)} }, "*"); } catch (e) {}
  });
  function resolveSafe(href) {
    try {
      if (!href || href.startsWith("#") || /^(javascript|data|vbscript|mailto|tel):/i.test(href)) return null;
      var u = new URL(href, ${JSON.stringify(finalUrl)});
      if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
    } catch (e) {}
    return null;
  }
  document.addEventListener("click", function(ev) {
    var el = ev.target;
    while (el && el.tagName !== "A") el = el.parentElement;
    if (!el) return;
    var href = el.getAttribute("href");
    var abs = resolveSafe(href);
    if (!abs) return;
    ev.preventDefault();
    ev.stopPropagation();
    try { window.parent.postMessage({ type: "RK_AI_NAV", url: abs, title: (el.innerText || "").trim().slice(0, 80) }, "*"); } catch (e) {}
  }, true);
  document.addEventListener("submit", function(ev) {
    var form = ev.target;
    if (!form || form.tagName !== "FORM") return;
    var method = (form.getAttribute("method") || "get").toLowerCase();
    if (method !== "get") return;
    var action = resolveSafe(form.getAttribute("action") || ${JSON.stringify(finalUrl)});
    if (!action) return;
    try {
      var u = new URL(action);
      var fd = new FormData(form);
      fd.forEach(function(v, k) { if (typeof v === "string") u.searchParams.set(k, v); });
      ev.preventDefault();
      window.parent.postMessage({ type: "RK_AI_NAV", url: u.toString(), title: "" }, "*");
    } catch (e) {}
  }, true);
})();</script>`;

      const injected = /<head\b[^>]*>/i.test(cleanedHtml)
        ? cleanedHtml.replace(/<head\b[^>]*>/i, (match) => `${match}\n${bridgeScript}`)
        : `<head>${bridgeScript}</head>\n${cleanedHtml}`;

      res
        .status(200)
        .setHeader("Content-Type", "text/html; charset=utf-8")
        .send(injected);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not load this webpage.";
      const safeMsg = escapeAttr(msg);
      const isValidation = /Invalid URL|Only http|Local or internal|Private or loopback|restricted network/i.test(
        msg
      );
      res
        .status(isValidation ? 400 : 200)
        .setHeader("Content-Type", "text/html; charset=utf-8")
        .send(
          `<!doctype html><html><body style="font-family:system-ui,sans-serif;padding:2.5rem 1.5rem;background:#0f172a;color:#e2e8f0;text-align:center"><h3 style="margin-bottom:.5rem">Could not load this site inside the frame</h3><p style="font-size:13px;opacity:.75;max-width:440px;margin:0 auto">${safeMsg}</p><p style="font-size:12px;opacity:.6;margin-top:1rem">Try switching to <strong>Reader View</strong> or tapping the external browser button.</p></body></html>`
        );
    }
  });

  app.post("/api/generate-image", async (req: Request, res: Response) => {
    const { prompt, style, aspectRatio, seed } = (req.body ?? {}) as {
      prompt?: unknown;
      style?: unknown;
      aspectRatio?: unknown;
      seed?: unknown;
    };

    if (typeof prompt !== "string" || !prompt.trim()) {
      res.status(400).json({ ok: false, error: "A descriptive prompt is required." });
      return;
    }

    try {
      const result = await generateFreeAIImage({
        prompt: prompt.trim().slice(0, 1000),
        style: typeof style === "string" ? (style as any) : "photorealistic",
        aspectRatio: typeof aspectRatio === "string" ? (aspectRatio as any) : "1:1",
        seed: typeof seed === "number" ? seed : Math.floor(Math.random() * 1000000),
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to generate AI image.",
      });
    }
  });

  app.get("/api/proxy-image", async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) {
      res.status(400).json({ error: "Invalid URL." });
      return;
    }

    try {
      const response = await fetch(rawUrl, {
        signal: AbortSignal.timeout(12000),
        headers: { "User-Agent": "RkAi-MediaProxy/1.0" },
      });

      if (!response.ok) {
        res.status(response.status).json({ error: "Upstream media download failed." });
        return;
      }

      const contentType = response.headers.get("content-type") || "image/png";
      const buffer = Buffer.from(await response.arrayBuffer());

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.send(buffer);
    } catch (err) {
      res.status(502).json({ error: "Unable to retrieve remote media." });
    }
  });

  app.get("/api/music-search", async (req: Request, res: Response) => {
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!rawQ || rawQ.length > 120) {
      res.status(400).json({ error: "A valid song query is required.", tracks: [] });
      return;
    }

    const fetchItunesSongs = async (country: string) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
          rawQ
        )}&media=music&entity=song&country=${country}&limit=6`;
        const upstream = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!upstream.ok) return [];
        const data = (await upstream.json()) as {
          results?: Array<{
            trackId?: number;
            trackName?: string;
            artistName?: string;
            collectionName?: string;
            artworkUrl100?: string;
            previewUrl?: string;
            trackViewUrl?: string;
            trackTimeMillis?: number;
          }>;
        };
        return (data.results ?? [])
          .filter(
            (r) =>
              typeof r.previewUrl === "string" &&
              r.previewUrl.startsWith("https://") &&
              typeof r.trackName === "string"
          )
          .slice(0, 6)
          .map((r) => ({
            id: String(r.trackId ?? `${r.trackName}-${r.artistName}`),
            title: r.trackName || "Unknown Title",
            artist: r.artistName || "Unknown Artist",
            album: r.collectionName || "",
            artworkUrl:
              typeof r.artworkUrl100 === "string" && r.artworkUrl100.startsWith("https://")
                ? r.artworkUrl100.replace("100x100bb", "200x200bb")
                : "",
            previewUrl: r.previewUrl!,
            viewUrl:
              typeof r.trackViewUrl === "string" && r.trackViewUrl.startsWith("https://")
                ? r.trackViewUrl
                : "",
            durationMs: typeof r.trackTimeMillis === "number" ? r.trackTimeMillis : 0,
          }));
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let tracks = await fetchItunesSongs("US");
      if (tracks.length === 0) {
        tracks = await fetchItunesSongs("IN");
      }
      res.json({
        query: rawQ,
        tracks,
        youtubeSearchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(
          `${rawQ} song`
        )}`,
      });
    } catch {
      res.status(502).json({ error: "Unable to search songs right now.", tracks: [] });
    }
  });

  app.get("/api/video-search", async (req: Request, res: Response) => {
    const rawQ = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (!rawQ || rawQ.length > 120) {
      res.status(400).json({ error: "A valid video query is required.", videos: [] });
      return;
    }

    const isTrailerOrGeneralVideo =
      /\b(trailer|teaser|movie|film|scene|highlights|match|tutorial|review|news|podcast|interview|comedy|shorts|vlog|recipe|unboxing|explained|gameplay)\b/i.test(
        rawQ
      );

    const stopWords = new Set([
      "the",
      "a",
      "an",
      "of",
      "for",
      "in",
      "on",
      "to",
      "and",
      "video",
      "movie",
      "official",
      "full",
      "hd",
      "4k",
      "play",
      "show",
      "watch",
    ]);
    const queryTokens = rawQ
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !stopWords.has(t));

    const scoreRelevance = (title: string, channel: string): number => {
      const hay = `${title} ${channel}`.toLowerCase();
      let score = 0;
      for (const tok of queryTokens) {
        if (hay.includes(tok)) score += 3;
      }
      if (/\btrailer\b/i.test(rawQ) && /\btrailer\b/i.test(title)) score += 6;
      if (/\bteaser\b/i.test(rawQ) && /\bteaser\b/i.test(title)) score += 6;
      if (/\bofficial\b/i.test(title)) score += 2;
      if (/\bfull movie\b/i.test(title) && /\btrailer\b/i.test(rawQ)) score -= 5;
      return score;
    };

    const parseDurationToMs = (txt: string): number => {
      const parts = txt.split(":").map((n) => Number(n));
      if (parts.some((n) => Number.isNaN(n))) return 0;
      if (parts.length === 2) return (parts[0] * 60 + parts[1]) * 1000;
      if (parts.length === 3) return (parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000;
      return 0;
    };

    const fetchYoutubeVideos = async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7500);
      try {
        const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(
          rawQ
        )}&hl=en&gl=IN`;
        const upstream = await fetch(url, {
          signal: controller.signal,
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9",
          },
        });
        if (!upstream.ok) return [];
        const html = await upstream.text();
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
          data.contents?.twoColumnSearchResultsRenderer?.primaryContents
            ?.sectionListRenderer?.contents ?? [];

        const candidates: Array<{
          item: {
            id: string;
            youtubeId: string;
            title: string;
            artist: string;
            album: string;
            artworkUrl: string;
            previewUrl: string;
            viewUrl: string;
            durationMs: number;
            durationText: string;
          };
          score: number;
        }> = [];
        const seenIds = new Set<string>();

        for (const sec of sections) {
          const rows = sec.itemSectionRenderer?.contents ?? [];
          for (const row of rows) {
            const v = row.videoRenderer;
            const vid = v?.videoId;
            const title = v?.title?.runs?.map((r) => r.text ?? "").join("").trim() ?? "";
            if (!vid || !/^[a-zA-Z0-9_-]{8,15}$/.test(vid) || !title || seenIds.has(vid)) {
              continue;
            }
            seenIds.add(vid);
            const channel = v?.ownerText?.runs?.[0]?.text?.trim() || "YouTube";
            const durationText = v?.lengthText?.simpleText?.trim() || "";
            const score = scoreRelevance(title, channel);

            candidates.push({
              score,
              item: {
                id: `yt-${vid}`,
                youtubeId: vid,
                title,
                artist: channel,
                album: durationText ? `YouTube · ${durationText}` : "YouTube",
                artworkUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
                previewUrl: "",
                viewUrl: `https://www.youtube.com/watch?v=${vid}`,
                durationMs: durationText ? parseDurationToMs(durationText) : 0,
                durationText,
              },
            });
          }
        }

        // Preserve YouTube's natural ranking while boosting strong keyword/trailer matches
        candidates.sort((a, b) => b.score - a.score);
        return candidates
          .filter((c) => queryTokens.length === 0 || c.score > 0 || candidates.every((x) => x.score <= 0))
          .slice(0, 6)
          .map((c) => c.item);
      } catch {
        return [];
      } finally {
        clearTimeout(timer);
      }
    };

    const fetchItunesVideos = async (country: string) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
          rawQ
        )}&media=musicVideo&entity=musicVideo&country=${country}&limit=6`;
        const upstream = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!upstream.ok) return [];
        const data = (await upstream.json()) as {
          results?: Array<{
            trackId?: number;
            trackName?: string;
            artistName?: string;
            collectionName?: string;
            artworkUrl100?: string;
            previewUrl?: string;
            trackViewUrl?: string;
            trackTimeMillis?: number;
          }>;
        };
        return (data.results ?? [])
          .filter((r) => {
            if (
              typeof r.previewUrl !== "string" ||
              !r.previewUrl.startsWith("https://") ||
              typeof r.trackName !== "string"
            ) {
              return false;
            }
            // Enforce strict relevance so unrelated videos never hijack the query
            if (queryTokens.length > 0) {
              const hay = `${r.trackName} ${r.artistName || ""} ${r.collectionName || ""}`.toLowerCase();
              return queryTokens.some((tok) => hay.includes(tok));
            }
            return true;
          })
          .slice(0, 6)
          .map((r) => ({
            id: String(r.trackId ?? `${r.trackName}-${r.artistName}`),
            title: r.trackName || "Unknown Video",
            artist: r.artistName || "Unknown Artist",
            album: r.collectionName || "",
            artworkUrl:
              typeof r.artworkUrl100 === "string" && r.artworkUrl100.startsWith("https://")
                ? r.artworkUrl100.replace("100x100bb", "400x400bb")
                : "",
            previewUrl: r.previewUrl!,
            viewUrl:
              typeof r.trackViewUrl === "string" && r.trackViewUrl.startsWith("https://")
                ? r.trackViewUrl
                : "",
            durationMs: typeof r.trackTimeMillis === "number" ? r.trackTimeMillis : 0,
          }));
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let videos: Array<Record<string, unknown>> = await fetchYoutubeVideos();
      // Only fall back to iTunes music videos for actual music-video queries (never trailers/movies/tutorials)
      if (videos.length === 0 && !isTrailerOrGeneralVideo) {
        videos = await fetchItunesVideos("US");
        if (videos.length === 0) {
          videos = await fetchItunesVideos("IN");
        }
      }
      res.json({
        query: rawQ,
        videos,
        youtubeSearchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(rawQ)}`,
      });
    } catch {
      res.status(502).json({ error: "Unable to search videos right now.", videos: [] });
    }
  });

  const extractBearerToken = (req: Request): string | null => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.slice(7).trim();
    return token.length > 10 ? token : null;
  };

  app.get("/api/calendar/events", async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google Calendar sign-in required." });
      return;
    }

    const params = new URLSearchParams({
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "25",
    });
    const timeMin =
      typeof req.query.timeMin === "string" && req.query.timeMin
        ? req.query.timeMin
        : new Date().toISOString();
    params.set("timeMin", timeMin);
    if (typeof req.query.timeMax === "string" && req.query.timeMax) {
      params.set("timeMax", req.query.timeMax);
    }
    if (typeof req.query.q === "string" && req.query.q.trim()) {
      params.set("q", req.query.q.trim().slice(0, 120));
    }

    try {
      const gRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8000),
        }
      );
      const data = await gRes.json();
      if (!gRes.ok) {
        res.status(gRes.status).json(data);
        return;
      }
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to fetch Google Calendar events.",
      });
    }
  });

  app.post("/api/calendar/events", async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google Calendar sign-in required." });
      return;
    }

    const { summary, description, location, start, end } = (req.body ?? {}) as {
      summary?: unknown;
      description?: unknown;
      location?: unknown;
      start?: { dateTime?: string; date?: string; timeZone?: string };
      end?: { dateTime?: string; date?: string; timeZone?: string };
    };

    if (typeof summary !== "string" || !summary.trim() || !start || !end) {
      res.status(400).json({ error: "Event title, start time, and end time are required." });
      return;
    }

    try {
      const gRes = await fetch(
        "https://www.googleapis.com/calendar/v3/calendars/primary/events",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            summary: summary.trim().slice(0, 200),
            description: typeof description === "string" ? description.trim().slice(0, 2000) : undefined,
            location: typeof location === "string" ? location.trim().slice(0, 300) : undefined,
            start,
            end,
          }),
        }
      );
      const data = await gRes.json();
      if (!gRes.ok) {
        res.status(gRes.status).json(data);
        return;
      }
      res.status(201).json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to create Google Calendar event.",
      });
    }
  });

  app.patch("/api/calendar/events/:eventId", async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google Calendar sign-in required." });
      return;
    }
    const { eventId } = req.params;
    if (!eventId || !/^[a-zA-Z0-9_-]{4,200}$/.test(eventId)) {
      res.status(400).json({ error: "Invalid event ID." });
      return;
    }

    const { summary, description, location, start, end } = (req.body ?? {}) as {
      summary?: unknown;
      description?: unknown;
      location?: unknown;
      start?: { dateTime?: string; date?: string; timeZone?: string };
      end?: { dateTime?: string; date?: string; timeZone?: string };
    };

    try {
      const gRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            ...(typeof summary === "string" && summary.trim()
              ? { summary: summary.trim().slice(0, 200) }
              : {}),
            ...(typeof description === "string"
              ? { description: description.trim().slice(0, 2000) }
              : {}),
            ...(typeof location === "string"
              ? { location: location.trim().slice(0, 300) }
              : {}),
            ...(start ? { start } : {}),
            ...(end ? { end } : {}),
          }),
        }
      );
      const data = await gRes.json();
      if (!gRes.ok) {
        res.status(gRes.status).json(data);
        return;
      }
      res.json(data);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to update Google Calendar event.",
      });
    }
  });

  app.delete("/api/calendar/events/:eventId", async (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: "Google Calendar sign-in required." });
      return;
    }
    const { eventId } = req.params;
    if (!eventId || !/^[a-zA-Z0-9_-]{4,200}$/.test(eventId)) {
      res.status(400).json({ error: "Invalid event ID." });
      return;
    }

    try {
      const gRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (!gRes.ok) {
        const data = await gRes.json().catch(() => ({ error: "Delete failed." }));
        res.status(gRes.status).json(data);
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to delete Google Calendar event.",
      });
    }
  });

  app.post("/api/parse-file", async (req: Request, res: Response) => {
    const { name, mimeType, dataBase64 } = req.body as {
      name?: string;
      mimeType?: string;
      dataBase64?: string;
    };

    if (!name || typeof dataBase64 !== "string" || !dataBase64) {
      res.status(400).json({ error: "Missing file name or file data." });
      return;
    }

    try {
      const result = await parseUploadedFile(name, mimeType || "", dataBase64);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to parse uploaded file.";
      res.status(422).json({ error: `Unable to read "${name}": ${msg}` });
    }
  });

  app.post("/api/title", async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "Gemini API key is not configured. Check Settings > Secrets.",
      });
      return;
    }

    const { prompt } = req.body as { prompt?: string };
    if (!prompt || typeof prompt !== "string") {
      res.status(400).json({ error: "Missing prompt." });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: `Create a concise 3 to 5 word title for a chat starting with this message. Output ONLY the plain title with no quotes or punctuation:\n\n${prompt.slice(0, 600)}`,
        generation_config: { thinking_level: "minimal" },
        store: false,
      });
      const title = (interaction.output_text ?? "").trim().replace(/^["']|["']$/g, "");
      res.json({ title: title || "New Chat" });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/chat", async (req: Request, res: Response) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.",
      });
      return;
    }

    const body = req.body as {
      model?: string;
      thinkingLevel?: string;
      systemInstruction?: string;
      useSearch?: boolean;
      useMcp?: boolean;
      clientTime?: {
        timeZone?: string;
        localDateTime?: string;
        iso?: string;
      };
      messages?: ChatMessagePayload[];
    };

    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      res.status(400).json({ error: "Messages array cannot be empty." });
      return;
    }

    const requestedModel =
      typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
        ? body.model
        : "gemini-3.5-flash-lite";

    const requestedThinking =
      typeof body.thinkingLevel === "string" && ALLOWED_THINKING_LEVELS.has(body.thinkingLevel)
        ? (body.thinkingLevel as "low" | "medium" | "high")
        : "low";

    const resolveThinkingLevel = (m: string) =>
      (m === "gemini-helium" || m === "gemini-3.5-flash-lite") && requestedThinking === "low"
        ? "minimal"
        : requestedThinking;

    const customInstruction =
      typeof body.systemInstruction === "string" ? body.systemInstruction.trim() : "";

    const safeTimeZone =
      typeof body.clientTime?.timeZone === "string"
        ? body.clientTime.timeZone.replace(/[^\w/+-]/g, "").slice(0, 64)
        : "UTC";
    const safeLocalDateTime =
      typeof body.clientTime?.localDateTime === "string"
        ? body.clientTime.localDateTime.replace(/[\r\n]/g, " ").trim().slice(0, 120)
        : new Date().toUTCString();

    const isPureClockQuery = (text: string): boolean => {
      const normalized = text.toLowerCase().trim();
      return (
        normalized.length < 60 &&
        /\b(what('s| is) (the |today's )?(date|time|day)|current (date|time|day|year)|today's date)\b/.test(
          normalized
        ) &&
        !/\b(horoscope|weather|news|score|price|transit|astrology|rashifal|panchang|stock|match|election)\b/.test(
          normalized
        )
      );
    };

    const LIVE_INFO_REGEX =
      /\b(horoscope|rashifal|zodiac|astrolog\w*|transits?|mercury retrograde|moon phase|full moon|new moon|panchang|muhurat|tithi|tarot|weather|temperature|forecast|rain|aqi|news|headlines?|latest|breaking|trending|score|cricket|football|ipl|fifa|match|winner|standings|election|stock|share price|bitcoin|crypto|btc|eth|gold price|silver price|exchange rate|usd to|inr to|eur to|convert|define|definition|meaning of|where is|directions?|map|place|restaurant|hotel|book|novel|author|paper|research|journal|scholar|study|tutorial|video|trailer|today'?s|tonight|right now|this week|this month|currently|movies? in theaters?|release date|holiday|festival|who won|current (president|pm|prime minister|ceo)|facebook|twitter|x\.com|linkedin|instagram|tiktok|threads|reddit|github|quora|pinterest|youtube|social\s*(?:media|profile|network|account|platform)|global\s*network|profile|followers)\b|https?:\/\/|@[a-z0-9._-]{2,35}/i;

    const ASTROLOGY_REGEX =
      /\b(horoscope|rashifal|zodiac|astrolog\w*|transits?|mercury retrograde|moon phase|full moon|new moon|tarot|aries|taurus|gemini|cancer|leo|virgo|libra|scorpio|sagittarius|capricorn|aquarius|pisces|sun sign|moon sign|rising sign|natal chart|birth chart)\b/i;

    const isCasualGreetingOrUtility = (text: string): boolean => {
      const normalized = text.toLowerCase().trim();
      if (!normalized) return true;
      if (
        /^(?:hi+|hello+|hey+|hii+|namaste|yo|sup|good\s+(?:morning|afternoon|evening|night)|thanks|thank\s+you|thx|ok|okay|cool|nice|great|awesome|bye|goodbye|see\s+you|how\s+are\s+you|who\s+are\s+you|what\s+can\s+you\s+do|help)[!.?\s]*$/i.test(
          normalized
        )
      ) {
        return true;
      }
      if (/^[\d\s+\-*/().%=^]+$/.test(normalized)) {
        return true;
      }
      if (
        /^(?:write|draft|compose|create|make|generate|build|prepare|rewrite|rephrase|proofread|translate|summarize|fix\s+(?:my|this)|debug\s+this|refactor\s+this|explain\s+this\s+code|poem\s+about|story\s+about)\b/i.test(
          normalized
        ) &&
        !/\b(latest|current|today|202\d|news|price|weather|score|search|real-time|live)\b/i.test(
          normalized
        )
      ) {
        return true;
      }
      return false;
    };

    const latestUserEntry = [...messages].reverse().find((m) => m.role === "user");
    const latestUserMsg = latestUserEntry?.text ?? "";
    const hasAttachments = Boolean(latestUserEntry?.attachments?.length);
    const recentUserText = messages
      .filter((m) => m.role === "user")
      .slice(-2)
      .map((m) => m.text)
      .join(" ");

    const autoSearch =
      !isPureClockQuery(latestUserMsg) &&
      (LIVE_INFO_REGEX.test(latestUserMsg) ||
        (latestUserMsg.trim().length <= 40 && LIVE_INFO_REGEX.test(recentUserText)) ||
        (!hasAttachments && !isCasualGreetingOrUtility(latestUserMsg)));

    const isAstrologyQuery =
      ASTROLOGY_REGEX.test(latestUserMsg) ||
      (latestUserMsg.trim().length <= 40 && ASTROLOGY_REGEX.test(recentUserText));

    const enableSearch = Boolean(body.useSearch) || autoSearch;

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    let closed = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!closed) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    let freeRealtimeResult: RealtimeDataResult = { hasData: false, contextText: "", sources: [] };
    if (enableSearch) {
      writeEvent({ type: "status", status: "Searching the web & live data..." });
      try {
        freeRealtimeResult = await getFreeRealtimeData(latestUserMsg || recentUserText);
        if (freeRealtimeResult.sources.length > 0) {
          writeEvent({ type: "sources", sources: freeRealtimeResult.sources });
        }
      } catch (err) {
        console.error("Free real-time retrieval error:", err);
      }
    }

    const buildInstruction = (attemptUseSearch: boolean, fellBackFromSearch: boolean) => {
      let searchGuidance: string;
      if (freeRealtimeResult.hasData) {
        searchGuidance = [
          "Free Real-Time Live Data Access is ACTIVE and verified for this request:",
          freeRealtimeResult.contextText,
          "Use these verified live facts, figures, scores, weather, crypto rates, or news directly to answer the user's question accurately. Never give 'as an AI' refusals or claim you lack live data.",
        ].join("\n\n");
      } else if (attemptUseSearch) {
        searchGuidance =
          "Live Google Search grounding is enabled for this request. Use web search results to answer requests for daily horoscopes, astrological transits, weather, news, scores, prices, or current events directly and helpfully—never refuse with 'as an AI, I don't track live information' or similar disclaimers.";
      } else if (fellBackFromSearch && isAstrologyQuery) {
        searchGuidance = `Provide a complete, thoughtful, engaging daily horoscope and seasonal astrological overview for the requested zodiac sign(s) tailored to today's exact date (${safeLocalDateTime}) and the current solar zodiac season.`;
      } else if (fellBackFromSearch) {
        searchGuidance =
          "Respond concisely and helpfully based on the latest knowledge and context provided. Do not invent unverifiable real-time figures.";
      } else {
        searchGuidance =
          "Be direct, helpful, and avoid unnecessary 'as an AI' refusals. Respond clearly using clean Markdown formatting.";
      }

      return [
        "You are Rk Ai, a fast, accurate, and thoughtful Smart Chat AI assistant Designed and Developed by Ricky Khatri.",
        `Current user date and time: ${safeLocalDateTime} (Timezone: ${safeTimeZone}).`,
        "Always use this exact current date, day of week, time, and timezone when answering questions about today, tomorrow, yesterday, the current time, or the current year. Never say you do not have access to a live clock or tell the user to check their device settings for the date or time.",
        searchGuidance,
        "You automatically search the global web (organic web results, YouTube videos, images, news, Wikipedia, DuckDuckGo, Places/Maps, Books, Research Papers/Scholar, Dictionary definitions, Calculator, Unit Conversions, Live Weather, Forex, Crypto) and public social networks (Facebook, X/Twitter, LinkedIn, Instagram, YouTube, Reddit, GitHub, TikTok, Threads, Bluesky, Mastodon) to deliver everything Google can search and show. Present clear, well-organized answers with verified links, numbers, bios, and facts directly from the search context. If a social platform hides private or login-gated details, honestly note what is restricted while presenting all verified public details found.",
        "File Creation & Downloads: Rk Ai has built-in free file export buttons right below every message (Excel .xlsx, CSV .csv, Word .docx, PDF .pdf, and per-code-block .ext downloads). Whenever the user asks you to create an Excel sheet, CSV, Word document, PDF, JSON, HTML, script, or any file: NEVER say you cannot generate downloadable files. Instead: (1) For Excel or CSV, output a clean Markdown table (| Header | ... |) with complete realistic rows; (2) For Word or PDF documents, output a cleanly structured document with # headings, bullets, and tables; (3) For JSON, HTML, XML, SQL, Python, YAML, or other files, output the complete file inside a fenced code block with its language tag (e.g. ```json, ```html, ```python, ```csv). Mention briefly that they can click the download buttons right below your reply.",
        "Respond clearly using clean Markdown formatting when helpful (concise headings, bullet points, tables, and fenced code blocks with language identifiers).",
        customInstruction ? `Active Assistant Persona Instructions:\n${customInstruction}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");
    };

    const turns = messages.slice(-8).map((msg) => {
      if (msg.role === "assistant") {
        return {
          type: "model_output" as const,
          content: [{ type: "text" as const, text: msg.text || "" }],
        };
      }
      return {
        type: "user_input" as const,
        content: formatContentForUserTurn(msg),
      };
    });

    // Optional MCP tool discovery (cached & non-blocking if unavailable)
    const mcpEnabled = body.useMcp !== false;
    let mcpTools: McpToolDefinition[] = [];
    let mcpServerName = "RK chat MCP Server";
    let mcpServerUrl = "";

    if (mcpEnabled) {
      try {
        const mcpStatus = await getMcpStatus(false);
        if (mcpStatus.ok && mcpStatus.tools.length > 0) {
          mcpTools = mcpStatus.tools;
          mcpServerName = mcpStatus.serverInfo?.name || mcpServerName;
          mcpServerUrl = mcpStatus.url;
        }
      } catch {
        // Ignore MCP errors so standard chat always succeeds
      }
    }

    const buildMcpToolDeclarations = (tools: McpToolDefinition[]) =>
      tools.map((t) => ({
        type: "function" as const,
        name: t.name,
        description: t.description,
        parameters: {
          type: "object" as const,
          properties: t.inputSchema.properties ?? {},
          ...(t.inputSchema.required && t.inputSchema.required.length > 0
            ? { required: t.inputSchema.required }
            : {}),
        },
      }));

    // If free real-time data was already gathered, we don't need to risk Google Search tool quota failure
    const toolSearchNeeded = enableSearch && !freeRealtimeResult.hasData;

    const attempts: Array<{
      model: string;
      useSearch: boolean;
      useMcpTools: boolean;
      delayMs: number;
    }> = [
      {
        model: requestedModel,
        useSearch: toolSearchNeeded,
        useMcpTools: mcpTools.length > 0,
        delayMs: 0,
      },
      {
        model: "gemini-3.5-flash-lite",
        useSearch: false,
        useMcpTools: false,
        delayMs: 0,
      },
    ];

    // Deduplicate identical consecutive attempts
    const uniqueAttempts = attempts.filter(
      (a, idx, arr) =>
        idx === 0 ||
        a.model !== arr[idx - 1].model ||
        a.useSearch !== arr[idx - 1].useSearch ||
        a.useMcpTools !== arr[idx - 1].useMcpTools
    );

    let lastError: unknown = null;
    let succeeded = false;

    for (let i = 0; i < uniqueAttempts.length; i++) {
      if (closed) break;
      const attempt = uniqueAttempts[i];
      const fellBackFromSearch = enableSearch && !attempt.useSearch && i > 0;

      if (fellBackFromSearch) {
        writeEvent({ type: "status", status: "Preparing response..." });
      } else if (attempt.delayMs > 0) {
        writeEvent({ type: "status", status: "Switching to fast queue..." });
        await sleep(attempt.delayMs);
        if (closed) break;
      }

      const activeTools: Array<
        | { type: "google_search" }
        | {
            type: "function";
            name: string;
            description: string;
            parameters: Record<string, unknown>;
          }
      > = [];
      if (attempt.useSearch) {
        activeTools.push({ type: "google_search" });
      }
      if (attempt.useMcpTools) {
        activeTools.push(...buildMcpToolDeclarations(mcpTools));
      }

      const hasMcpTools = attempt.useMcpTools && mcpTools.length > 0;
      const systemPrompt = [
        buildInstruction(attempt.useSearch, fellBackFromSearch),
        hasMcpTools
          ? `Connected MCP Server (${mcpServerName}): You have live access to these MCP tools: ${mcpTools
              .map((t) => `${t.name} (${t.description})`)
              .join(", ")}. Call the appropriate tool whenever the user asks for information it provides.`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      let emittedText = false;
      try {
        const stream = await ai.interactions.create(
          {
            model: attempt.model,
            input: turns.length === 1 ? turns[0].content : turns,
            system_instruction: systemPrompt,
            generation_config: { thinking_level: resolveThinkingLevel(attempt.model) },
            ...(activeTools.length > 0 ? { tools: activeTools } : {}),
            stream: true,
            store: hasMcpTools,
          },
          { retries: { strategy: "none" } }
        );

        let sources: GroundedSource[] = [];
        let lastInteractionId: string | undefined;
        let pendingCalls: Array<{
          id: string;
          name: string;
          arguments?: Record<string, unknown>;
        }> = [];

        for await (const event of stream) {
          if (closed) break;

          if (event.event_type === "step.start" && !emittedText) {
            const stepType = (event as { step?: { type?: string } }).step?.type;
            if (stepType === "google_search_call") {
              writeEvent({ type: "status", status: "Searching the web..." });
            } else if (stepType === "function_call") {
              writeEvent({ type: "status", status: "Calling MCP tool..." });
            } else if (stepType === "thought") {
              writeEvent({ type: "status", status: "Reasoning..." });
            }
          } else if (
            event.event_type === "step.delta" &&
            event.delta?.type === "text" &&
            event.delta.text
          ) {
            emittedText = true;
            writeEvent({ type: "delta", text: event.delta.text });
          } else if (event.event_type === "interaction.completed" && event.interaction) {
            lastInteractionId = event.interaction.id;
            sources = extractSources(event.interaction.steps);
            if (Array.isArray(event.interaction.steps)) {
              pendingCalls = [];
              for (const s of event.interaction.steps) {
                if (s && s.type === "function_call" && typeof s.id === "string" && typeof s.name === "string") {
                  pendingCalls.push({
                    id: s.id,
                    name: s.name,
                    arguments:
                      s.arguments && typeof s.arguments === "object" && !Array.isArray(s.arguments)
                        ? s.arguments
                        : {},
                  });
                }
              }
            }
          }
        }

        // Execute MCP function calls if the model requested any
        if (hasMcpTools && pendingCalls.length > 0 && lastInteractionId && !closed) {
          const toolResults = [];
          for (const call of pendingCalls) {
            writeEvent({ type: "status", status: `Running MCP tool: ${call.name}...` });
            const mcpRes = await callMcpTool(call.name, call.arguments ?? {});
            toolResults.push({
              type: "function_result" as const,
              call_id: call.id,
              name: call.name,
              result: mcpRes.ok
                ? mcpRes.text || "Completed with empty response."
                : `Tool error: ${mcpRes.error || "Failed to execute MCP tool."}`,
            });
          }

          if (mcpServerUrl) {
            sources.push({
              title: `MCP: ${mcpServerName}`,
              url: mcpServerUrl,
            });
          }

          const followUpStream = await ai.interactions.create(
            {
              model: attempt.model,
              previous_interaction_id: lastInteractionId,
              input: toolResults,
              system_instruction: systemPrompt,
              generation_config: { thinking_level: resolveThinkingLevel(attempt.model) },
              tools: activeTools,
              stream: true,
              store: false,
            },
            { retries: { strategy: "none" } }
          );

          for await (const event of followUpStream) {
            if (closed) break;
            if (
              event.event_type === "step.delta" &&
              event.delta?.type === "text" &&
              event.delta.text
            ) {
              emittedText = true;
              writeEvent({ type: "delta", text: event.delta.text });
            } else if (event.event_type === "interaction.completed" && event.interaction) {
              const moreSources = extractSources(event.interaction.steps);
              for (const ms of moreSources) {
                if (!sources.some((s) => s.url === ms.url)) {
                  sources.push(ms);
                }
              }
            }
          }
        }

        if (!emittedText && i < uniqueAttempts.length - 1) {
          continue;
        }

        if (sources.length > 0) {
          writeEvent({ type: "sources", sources });
        }
        writeEvent({ type: "done" });
        res.end();
        succeeded = true;
        break;
      } catch (err) {
        lastError = err;
        // Retry on rate-limit or tool mismatch when nothing has streamed yet
        if (!emittedText && i < uniqueAttempts.length - 1) {
          continue;
        }
        break;
      }
    }

    if (!succeeded && !closed) {
      if (freeRealtimeResult.hasData && freeRealtimeResult.fallbackMarkdown) {
        if (freeRealtimeResult.sources.length > 0) {
          writeEvent({ type: "sources", sources: freeRealtimeResult.sources });
        }
        writeEvent({ type: "delta", text: freeRealtimeResult.fallbackMarkdown });
        writeEvent({ type: "done" });
        res.end();
      } else {
        const formatted = formatErrorMessage(lastError);
        writeEvent({ type: "error", error: formatted.message });
        res.end();
      }
    }
  });

  app.get("/ads.txt", (_req: Request, res: Response) => {
    const publicAds = path.resolve(__dirname, "public", "ads.txt");
    const distAds = path.resolve(__dirname, "dist", "ads.txt");
    res.type("text/plain; charset=utf-8");
    if (fs.existsSync(publicAds)) {
      res.sendFile(publicAds);
      return;
    }
    if (fs.existsSync(distAds)) {
      res.sendFile(distAds);
      return;
    }
    res.send("google.com, pub-8095019692187403, DIRECT, f08c47fec0942fa0\n");
  });

  app.get("/robots.txt", (req: Request, res: Response) => {
    const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
    const host = req.get("host");
    const baseUrl = process.env.APP_URL?.trim().replace(/\/$/, "") || (host ? `${proto}://${host}` : "");
    res.type("text/plain; charset=utf-8");
    res.send(
      [
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "",
        baseUrl ? `Sitemap: ${baseUrl}/sitemap.xml` : "Sitemap: /sitemap.xml",
      ].join("\n")
    );
  });

  app.get("/sitemap.xml", (req: Request, res: Response) => {
    const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
    const host = req.get("host");
    const baseUrl =
      process.env.APP_URL?.trim().replace(/\/$/, "") ||
      (host ? `${proto}://${host}` : "https://rickykhatri.github.io");
    const lastmod = new Date().toISOString().split("T")[0];
    res.type("application/xml; charset=utf-8");
    res.send(
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        `  <url>\n` +
        `    <loc>${baseUrl}/</loc>\n` +
        `    <lastmod>${lastmod}</lastmod>\n` +
        `    <changefreq>weekly</changefreq>\n` +
        `    <priority>1.0</priority>\n` +
        `  </url>\n` +
        `</urlset>\n`
    );
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });

    app.get("/@vite/client", async (_req: Request, res: Response, next) => {
      try {
        const result = await vite.transformRequest("/@vite/client");
        if (result?.code) {
          const patched = result.code.replace(
            /const transport = normalizeModuleRunnerTransport\([\s\S]*?(?=let willUnload = false;)/,
            "const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });\n"
          );
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.send(patched);
          return;
        }
      } catch {
        // fall through to vite.middlewares
      }
      next();
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, "index.html");
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send("Build not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Rk Ai server running at http://localhost:${PORT}`);
  });
}

startServer();
