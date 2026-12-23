export const DEFAULT_MCP_SERVER_URL = "https://rkchat-ai.duckdns.org/mcp";

export interface McpServerInfo {
  name: string;
  version: string;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: "object";
    properties?: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
}

export interface McpStatusResult {
  ok: boolean;
  url: string;
  serverInfo?: McpServerInfo;
  tools: McpToolDefinition[];
  error?: string;
  errorCode?: string;
  checkedAt: number;
}

export interface McpCallResult {
  ok: boolean;
  toolName: string;
  text: string;
  isError?: boolean;
  error?: string;
}

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string | null;
  result?: Record<string, unknown>;
  error?: {
    code?: number;
    message?: string;
  };
}

const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 6_000;
const MAX_TOOL_OUTPUT_CHARS = 16_000;

let cachedStatus: McpStatusResult | null = null;

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host === "metadata.google.internal" ||
    host.endsWith(".local")
  ) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves and validates the configured MCP server URL (HTTPS only, non-private hosts).
 */
export function getConfiguredMcpUrl(): string {
  const raw = process.env.MCP_SERVER_URL?.trim() || DEFAULT_MCP_SERVER_URL;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" || isPrivateOrBlockedHost(parsed.hostname)) {
      return DEFAULT_MCP_SERVER_URL;
    }
    return parsed.toString();
  } catch {
    return DEFAULT_MCP_SERVER_URL;
  }
}

function getMcpHeaders(sessionId?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (sessionId) {
    headers["mcp-session-id"] = sessionId;
  }
  const token = process.env.MCP_AUTH_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function parseRpcPayload(rawText: string): JsonRpcResponse | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return JSON.parse(trimmed) as JsonRpcResponse;
    } catch {
      return null;
    }
  }

  // Handle Streamable HTTP SSE responses: `event: message\ndata: {...}`
  const dataLines = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);

  for (let i = dataLines.length - 1; i >= 0; i--) {
    try {
      return JSON.parse(dataLines[i]) as JsonRpcResponse;
    } catch {
      // try previous data line
    }
  }

  return null;
}

function describeFetchError(err: unknown, url: string): { code: string; message: string } {
  const cause = (err as { cause?: { code?: string; message?: string } })?.cause;
  const code = cause?.code || (err instanceof Error ? err.name : "NETWORK_ERROR");
  const hostname = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return url;
    }
  })();

  if (code === "CERT_HAS_EXPIRED") {
    return {
      code,
      message: `The SSL certificate on ${hostname} has expired. Renew the HTTPS certificate on your MCP server (e.g. certbot renew and reload Nginx) to enable secure live connection.`,
    };
  }
  if (
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    code === "ERR_TLS_CERT_ALTNAME_INVALID"
  ) {
    return {
      code,
      message: `Could not verify the SSL certificate for ${hostname}. Make sure the server serves a valid full-chain HTTPS certificate.`,
    };
  }
  if (code === "AbortError" || code === "TimeoutError") {
    return {
      code: "TIMEOUT",
      message: `Connection to ${hostname} timed out.`,
    };
  }
  return {
    code,
    message: err instanceof Error ? err.message : `Unable to reach MCP server at ${hostname}.`,
  };
}

async function openMcpSession(url: string): Promise<{
  sessionId?: string;
  serverInfo?: McpServerInfo;
}> {
  const initRes = await fetch(url, {
    method: "POST",
    headers: getMcpHeaders(),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "RkAi", version: "1.0.0" },
      },
    }),
  });

  if (!initRes.ok) {
    throw new Error(`MCP server returned HTTP ${initRes.status}`);
  }

  const sessionId = initRes.headers.get("mcp-session-id") || undefined;
  const initBody = await initRes.text();
  const parsed = parseRpcPayload(initBody);

  if (parsed?.error) {
    throw new Error(parsed.error.message || "MCP initialize failed.");
  }

  const rawInfo = parsed?.result?.serverInfo as
    | { name?: string; version?: string }
    | undefined;
  const serverInfo: McpServerInfo | undefined = rawInfo?.name
    ? {
        name: String(rawInfo.name),
        version: String(rawInfo.version || "1.0"),
      }
    : undefined;

  // Send initialized notification (best-effort; ignore non-fatal errors)
  try {
    await fetch(url, {
      method: "POST",
      headers: getMcpHeaders(sessionId),
      signal: AbortSignal.timeout(3_000),
      body: JSON.stringify({
        jsonrpc: "2.0",
        method: "notifications/initialized",
      }),
    });
  } catch {
    // ignore notification errors
  }

  return { sessionId, serverInfo };
}

function normalizeTools(rawTools: unknown): McpToolDefinition[] {
  if (!Array.isArray(rawTools)) return [];
  const tools: McpToolDefinition[] = [];

  for (const item of rawTools) {
    if (!item || typeof item !== "object") continue;
    const obj = item as {
      name?: unknown;
      description?: unknown;
      inputSchema?: unknown;
    };
    if (typeof obj.name !== "string" || !obj.name.trim()) continue;

    const schemaObj =
      obj.inputSchema && typeof obj.inputSchema === "object"
        ? (obj.inputSchema as Record<string, unknown>)
        : {};

    const normalizedSchema: McpToolDefinition["inputSchema"] = {
      type: "object",
      properties:
        schemaObj.properties && typeof schemaObj.properties === "object"
          ? (schemaObj.properties as Record<string, unknown>)
          : {},
    };
    if (Array.isArray(schemaObj.required)) {
      normalizedSchema.required = schemaObj.required.filter(
        (r): r is string => typeof r === "string"
      );
    }

    tools.push({
      name: obj.name.trim().slice(0, 64),
      description:
        typeof obj.description === "string"
          ? obj.description.trim().slice(0, 500)
          : `MCP tool: ${obj.name.trim()}`,
      inputSchema: normalizedSchema,
    });
  }

  return tools;
}

/**
 * Connects to the configured Streamable HTTP MCP server and lists available tools.
 * Uses a short in-memory cache so chat requests stay fast.
 */
export async function getMcpStatus(forceRefresh = false): Promise<McpStatusResult> {
  const url = getConfiguredMcpUrl();
  if (
    !forceRefresh &&
    cachedStatus &&
    cachedStatus.url === url &&
    Date.now() - cachedStatus.checkedAt < CACHE_TTL_MS
  ) {
    return cachedStatus;
  }

  try {
    const { sessionId, serverInfo } = await openMcpSession(url);
    const toolsRes = await fetch(url, {
      method: "POST",
      headers: getMcpHeaders(sessionId),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/list",
        params: {},
      }),
    });

    if (!toolsRes.ok) {
      throw new Error(`MCP tools/list returned HTTP ${toolsRes.status}`);
    }

    const parsed = parseRpcPayload(await toolsRes.text());
    if (parsed?.error) {
      throw new Error(parsed.error.message || "Unable to list MCP tools.");
    }

    const tools = normalizeTools(parsed?.result?.tools);
    const status: McpStatusResult = {
      ok: true,
      url,
      serverInfo,
      tools,
      checkedAt: Date.now(),
    };
    cachedStatus = status;
    return status;
  } catch (err) {
    const formatted = describeFetchError(err, url);
    const status: McpStatusResult = {
      ok: false,
      url,
      tools: [],
      error: formatted.message,
      errorCode: formatted.code,
      checkedAt: Date.now(),
    };
    cachedStatus = status;
    return status;
  }
}

/**
 * Executes a validated tool on the configured MCP server and returns text output.
 */
export async function callMcpTool(
  toolName: string,
  args: Record<string, unknown> = {}
): Promise<McpCallResult> {
  const cleanName = toolName.trim();
  if (!cleanName || !/^[a-zA-Z0-9_.-]{1,64}$/.test(cleanName)) {
    return {
      ok: false,
      toolName: cleanName,
      text: "",
      error: "Invalid MCP tool name.",
    };
  }

  const safeArgs =
    args && typeof args === "object" && !Array.isArray(args) ? args : {};

  const status = await getMcpStatus(false);
  if (!status.ok) {
    return {
      ok: false,
      toolName: cleanName,
      text: "",
      error: status.error || "MCP server is currently unavailable.",
    };
  }

  const isAllowedTool = status.tools.some((t) => t.name === cleanName);
  if (!isAllowedTool) {
    return {
      ok: false,
      toolName: cleanName,
      text: "",
      error: `Tool "${cleanName}" is not exposed by the connected MCP server.`,
    };
  }

  try {
    const { sessionId } = await openMcpSession(status.url);
    const res = await fetch(status.url, {
      method: "POST",
      headers: getMcpHeaders(sessionId),
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: cleanName,
          arguments: safeArgs,
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`MCP tools/call returned HTTP ${res.status}`);
    }

    const parsed = parseRpcPayload(await res.text());
    if (parsed?.error) {
      throw new Error(parsed.error.message || "MCP tool execution failed.");
    }

    const resultObj = parsed?.result ?? {};
    const isError = Boolean(resultObj.isError);
    const contentArr = Array.isArray(resultObj.content) ? resultObj.content : [];
    const textParts: string[] = [];

    for (const block of contentArr) {
      if (block && typeof block === "object") {
        const b = block as { type?: string; text?: unknown };
        if (b.type === "text" && typeof b.text === "string") {
          textParts.push(b.text);
        }
      }
    }

    let output = textParts.join("\n\n").trim();
    if (!output && resultObj.structuredContent !== undefined) {
      output = JSON.stringify(resultObj.structuredContent, null, 2);
    }

    return {
      ok: !isError,
      toolName: cleanName,
      text: output.slice(0, MAX_TOOL_OUTPUT_CHARS),
      isError,
    };
  } catch (err) {
    const formatted = describeFetchError(err, status.url);
    return {
      ok: false,
      toolName: cleanName,
      text: "",
      error: formatted.message,
    };
  }
}
