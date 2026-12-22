export interface IncomingSharePayload {
  title?: string;
  text?: string;
  url?: string;
  files: File[];
}

const SHARE_CACHE_NAME = "rk-ai-share-target-v1";

/**
 * Reads any shared files, text, or URLs passed via the OS Share App Tray
 * (either via POST /share-target cached by the Service Worker, or via GET params).
 * Clears the cached payload after reading so it is consumed once.
 */
export async function consumeIncomingShare(): Promise<IncomingSharePayload | null> {
  const params = new URLSearchParams(window.location.search);
  const queryTitle = params.get("title")?.trim() || "";
  const queryText = params.get("text")?.trim() || "";
  const queryUrl = params.get("url")?.trim() || "";
  const hasSharedFlag =
    params.get("shared") === "1" ||
    window.location.pathname === "/share-target" ||
    window.location.pathname === "/share-target/";

  let metaTitle = queryTitle;
  let metaText = queryText;
  let metaUrl = queryUrl;
  const files: File[] = [];

  if (typeof caches !== "undefined") {
    try {
      const hasCache = await caches.has(SHARE_CACHE_NAME);
      if (hasCache) {
        const cache = await caches.open(SHARE_CACHE_NAME);
        const metaRes = await cache.match("/_rk_shared_meta");
        if (metaRes) {
          const meta = (await metaRes.json()) as {
            title?: string;
            text?: string;
            url?: string;
            files?: Array<{ cachePath: string; name: string; type: string }>;
          };

          if (meta.title) metaTitle = meta.title;
          if (meta.text) metaText = meta.text;
          if (meta.url) metaUrl = meta.url;

          if (Array.isArray(meta.files)) {
            for (const entry of meta.files) {
              const fileRes = await cache.match(entry.cachePath);
              if (fileRes) {
                const blob = await fileRes.blob();
                const fileName = entry.name || "shared-file";
                files.push(
                  new File([blob], fileName, {
                    type: entry.type || blob.type || "application/octet-stream",
                  })
                );
              }
            }
          }

          // Clear consumed share cache
          const keys = await cache.keys();
          await Promise.all(keys.map((k) => cache.delete(k)));
        }
      }
    } catch {
      // Ignore cache read failures
    }
  }

  // Clean URL query params if we landed via /share-target or ?shared=1
  if (hasSharedFlag || queryTitle || queryText || queryUrl) {
    window.history.replaceState({}, "", "/");
  }

  if (!metaTitle && !metaText && !metaUrl && files.length === 0) {
    return null;
  }

  return {
    title: metaTitle || undefined,
    text: metaText || undefined,
    url: metaUrl || undefined,
    files,
  };
}
