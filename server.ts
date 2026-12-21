import "dotenv/config";
import express, { type Request, type Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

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
  kind: "image" | "text";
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
  > = [];

  const textAttachments = (msg.attachments ?? []).filter((a) => a.kind === "text");
  const imageAttachments = (msg.attachments ?? []).filter((a) => a.kind === "image");

  for (const img of imageAttachments) {
    if (img.data && img.mimeType.startsWith("image/")) {
      blocks.push({
        type: "image",
        mime_type: img.mimeType,
        data: img.data,
      });
    }
  }

  let combinedText = msg.text?.trim() ?? "";
  if (textAttachments.length > 0) {
    const fileContext = textAttachments
      .map((f) => `[Attached file: ${f.name}]\n\`\`\`\n${f.data.slice(0, 24000)}\n\`\`\``)
      .join("\n\n");
    combinedText = combinedText ? `${combinedText}\n\n${fileContext}` : fileContext;
  }

  if (combinedText) {
    blocks.push({ type: "text", text: combinedText });
  } else if (blocks.length > 0) {
    blocks.push({ type: "text", text: "Please analyze the attached image." });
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
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      app: "Rk Ai",
      configured: Boolean(getAiClient()),
    });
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

    const baseInstruction = [
      "You are Rk Ai, a fast, accurate, and thoughtful Smart Chat AI assistant Designed and Developed by Ricky Khatri.",
      "Respond clearly using clean Markdown formatting when helpful (concise headings, bullet points, tables, and fenced code blocks with language identifiers).",
      customInstruction ? `Active Assistant Persona Instructions:\n${customInstruction}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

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

    const attempts: Array<{ model: string; useSearch: boolean; delayMs: number }> = [
      { model: requestedModel, useSearch: Boolean(body.useSearch), delayMs: 0 },
      { model: "gemini-3.5-flash-lite", useSearch: false, delayMs: 0 },
    ];

    // Deduplicate identical consecutive attempts
    const uniqueAttempts = attempts.filter(
      (a, idx, arr) =>
        idx === 0 ||
        a.model !== arr[idx - 1].model ||
        a.useSearch !== arr[idx - 1].useSearch
    );

    let lastError: unknown = null;
    let succeeded = false;

    for (let i = 0; i < uniqueAttempts.length; i++) {
      if (closed) break;
      const attempt = uniqueAttempts[i];
      if (attempt.delayMs > 0) {
        writeEvent({ type: "status", status: "Switching to fast queue..." });
        await sleep(attempt.delayMs);
        if (closed) break;
      }

      let emittedText = false;
      try {
        const stream = await ai.interactions.create({
          model: attempt.model,
          input: turns.length === 1 ? turns[0].content : turns,
          system_instruction: baseInstruction,
          generation_config: { thinking_level: resolveThinkingLevel(attempt.model) },
          ...(attempt.useSearch ? { tools: [{ type: "google_search" as const }] } : {}),
          stream: true,
          store: false,
        });

        let sources: GroundedSource[] = [];

        for await (const event of stream) {
          if (closed) break;

          if (event.event_type === "step.start" && !emittedText) {
            const stepType = (event as { step?: { type?: string } }).step?.type;
            if (stepType === "google_search_call") {
              writeEvent({ type: "status", status: "Searching the web..." });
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
            sources = extractSources(event.interaction.steps);
          }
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
        // Only retry on rate-limit errors when nothing has streamed yet
        if (!emittedText && isRateLimitError(err) && i < uniqueAttempts.length - 1) {
          continue;
        }
        break;
      }
    }

    if (!succeeded && !closed) {
      const formatted = formatErrorMessage(lastError);
      writeEvent({ type: "error", error: formatted.message });
      res.end();
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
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
