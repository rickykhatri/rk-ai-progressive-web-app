import "dotenv/config";
import express, { type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { getFreeRealtimeData, type RealtimeDataResult } from "./src/utils/freeRealtimeData.ts";
import { parseUploadedFile } from "./src/utils/fileParser.ts";
import { callMcpTool, getMcpStatus, type McpToolDefinition } from "./src/utils/mcpClient.ts";
import { fetchGoogleSuggestions, runBrowserStyleSearch } from "./src/utils/webSearchEngine.ts";
import { fetchReadablePage, validatePublicUrl } from "./src/utils/pageReader.ts";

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
    const { query } = (req.body ?? {}) as { query?: unknown };
    if (typeof query !== "string" || !query.trim()) {
      res.status(400).json({ error: "Missing search query." });
      return;
    }
    try {
      const results = await runBrowserStyleSearch(query.slice(0, 300));
      res.json(results);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to complete web search.",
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
        .status(upstream.status >= 400 ? 200 : upstream.status)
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
          .filter(
            (r) =>
              typeof r.previewUrl === "string" &&
              r.previewUrl.startsWith("https://") &&
              typeof r.trackName === "string"
          )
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
      let videos = await fetchItunesVideos("US");
      if (videos.length === 0) {
        videos = await fetchItunesVideos("IN");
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
      /\b(horoscope|rashifal|zodiac|astrolog\w*|transits?|mercury retrograde|moon phase|full moon|new moon|panchang|muhurat|tithi|tarot|weather|temperature|forecast|rain|aqi|news|headlines?|latest|breaking|trending|score|cricket|football|ipl|fifa|match|winner|standings|election|stock|share price|bitcoin|crypto|btc|eth|gold price|silver price|exchange rate|usd to|inr to|today'?s|tonight|right now|this week|this month|currently|movies? in theaters?|release date|holiday|festival|who won|current (president|pm|prime minister|ceo))\b/i;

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
        /^(?:write|draft|compose|rewrite|rephrase|proofread|translate|summarize|fix\s+(?:my|this)|debug\s+this|refactor\s+this|explain\s+this\s+code|poem\s+about|story\s+about)\b/i.test(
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
        "You automatically search the web and can help with anything the user types—facts, live information, recommendations, tutorials, math, coding, travel, emails, and everyday tasks. Always provide a direct, useful, complete answer. Cite helpful web URLs as Markdown links when relevant.",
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
