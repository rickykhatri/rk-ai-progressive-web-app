const OVERLAY_ID = "rk-ai-inspect-shield";

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("input, textarea, select, [contenteditable='true']"));
}

function getOrCreateShield(): HTMLDivElement {
  const existing = document.getElementById(OVERLAY_ID);
  if (existing instanceof HTMLDivElement) return existing;

  const overlay = document.createElement("div");
  overlay.id = OVERLAY_ID;
  overlay.setAttribute("role", "alert");
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.zIndex = "2147483647";
  overlay.style.display = "none";
  overlay.style.alignItems = "center";
  overlay.style.justifyContent = "center";
  overlay.style.padding = "24px";
  overlay.style.background = "rgba(11, 15, 25, 0.98)";
  overlay.style.color = "#f8fafc";
  overlay.style.fontFamily = "'DM Sans', system-ui, -apple-system, sans-serif";
  overlay.style.textAlign = "center";
  overlay.style.backdropFilter = "blur(12px)";

  const card = document.createElement("div");
  card.style.maxWidth = "400px";
  card.style.width = "100%";
  card.style.padding = "28px 24px";
  card.style.borderRadius = "20px";
  card.style.border = "1px solid rgba(148, 163, 184, 0.2)";
  card.style.background = "rgba(15, 23, 42, 0.95)";
  card.style.boxShadow = "0 20px 50px rgba(0, 0, 0, 0.5)";

  const iconWrap = document.createElement("div");
  iconWrap.style.width = "48px";
  iconWrap.style.height = "48px";
  iconWrap.style.margin = "0 auto 14px";
  iconWrap.style.borderRadius = "14px";
  iconWrap.style.display = "flex";
  iconWrap.style.alignItems = "center";
  iconWrap.style.justifyContent = "center";
  iconWrap.style.background = "rgba(37, 99, 235, 0.16)";
  iconWrap.style.color = "#60a5fa";
  iconWrap.style.fontSize = "22px";
  iconWrap.textContent = "🔒";

  const title = document.createElement("h2");
  title.textContent = "Inspection Disabled";
  title.style.margin = "0 0 8px";
  title.style.fontSize = "19px";
  title.style.fontWeight = "700";
  title.style.letterSpacing = "-0.01em";

  const desc = document.createElement("p");
  desc.textContent =
    "Browser developer tools and page inspection are restricted on Rk Ai. Close developer tools to return to your chat.";
  desc.style.margin = "0";
  desc.style.fontSize = "13.5px";
  desc.style.lineHeight = "1.55";
  desc.style.color = "#94a3b8";

  card.append(iconWrap, title, desc);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  return overlay;
}

function setShieldVisible(visible: boolean) {
  const overlay = getOrCreateShield();
  const root = document.getElementById("root");
  if (visible) {
    overlay.style.display = "flex";
    if (root) {
      root.style.visibility = "hidden";
      root.setAttribute("aria-hidden", "true");
    }
  } else {
    overlay.style.display = "none";
    if (root) {
      root.style.visibility = "";
      root.removeAttribute("aria-hidden");
    }
  }
}

/**
 * Deter browser inspection via DevTools shortcuts, context menu, view-source,
 * image drag-save, production console silencing, and top-level DevTools detection.
 */
export function initAntiInspect(): () => void {
  const handleContextMenu = (e: MouseEvent) => {
    if (isEditableElement(e.target)) return;
    e.preventDefault();
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const key = e.key.toLowerCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;

    // Block F12
    if (e.key === "F12") {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Block Ctrl/Cmd + Shift + I / J / C / K (DevTools / Inspector / Console)
    if (
      ctrlOrMeta &&
      e.shiftKey &&
      (key === "i" || key === "j" || key === "c" || key === "k")
    ) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // macOS Cmd + Option + I / J / C / K / U
    if (
      e.metaKey &&
      e.altKey &&
      (key === "i" || key === "j" || key === "c" || key === "k" || key === "u")
    ) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    // Block View Source (Ctrl/Cmd + U) and Save Page (Ctrl/Cmd + S)
    if (ctrlOrMeta && !e.shiftKey && (key === "u" || key === "s")) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const handleDragStart = (e: DragEvent) => {
    if (e.target instanceof HTMLImageElement) {
      e.preventDefault();
    }
  };

  document.addEventListener("contextmenu", handleContextMenu, true);
  window.addEventListener("keydown", handleKeyDown, true);
  document.addEventListener("dragstart", handleDragStart, true);

  // Silence non-essential console output in production builds
  const noop = () => {};
  const originals: Partial<Record<"log" | "info" | "debug" | "table" | "dir", typeof console.log>> = {};
  if (import.meta.env.PROD) {
    originals.log = console.log;
    originals.info = console.info;
    originals.debug = console.debug;
    originals.table = console.table;
    originals.dir = console.dir;
    console.log = noop;
    console.info = noop;
    console.debug = noop;
    console.table = noop;
    console.dir = noop;
  }

  // Only run viewport-delta docked DevTools detection when NOT embedded inside an iframe
  // (avoids false positives inside preview panes or mobile browsers with chrome bars).
  const isTopLevel = (() => {
    try {
      return window.self === window.top;
    } catch {
      return false;
    }
  })();

  let intervalId: number | undefined;
  const checkDevToolsOpen = () => {
    if (!isTopLevel) return;
    if (navigator.webdriver) return;
    const ua = navigator.userAgent || "";
    if (/bot|crawl|spider|slurp|mediapartners|adsbot|google|lighthouse|headless|phantom|puppeteer|playwright/i.test(ua)) {
      return;
    }
    if (window.outerWidth <= 0 || window.outerHeight <= 0) return;

    const isTouchMobile =
      window.matchMedia?.("(pointer: coarse)").matches && window.innerWidth < 1024;
    if (isTouchMobile) return;

    const zoomScale = window.visualViewport?.scale ?? 1;
    if (zoomScale > 1.05) return;

    const widthGap = window.outerWidth - window.innerWidth;
    const heightGap = window.outerHeight - window.innerHeight;
    const dockedOpen = widthGap > 180 || heightGap > 220;
    setShieldVisible(dockedOpen);
  };

  if (isTopLevel) {
    checkDevToolsOpen();
    window.addEventListener("resize", checkDevToolsOpen);
    intervalId = window.setInterval(checkDevToolsOpen, 1000);
  }

  return () => {
    document.removeEventListener("contextmenu", handleContextMenu, true);
    window.removeEventListener("keydown", handleKeyDown, true);
    document.removeEventListener("dragstart", handleDragStart, true);
    if (isTopLevel) {
      window.removeEventListener("resize", checkDevToolsOpen);
      if (intervalId !== undefined) window.clearInterval(intervalId);
    }
    setShieldVisible(false);
    if (import.meta.env.PROD) {
      if (originals.log) console.log = originals.log;
      if (originals.info) console.info = originals.info;
      if (originals.debug) console.debug = originals.debug;
      if (originals.table) console.table = originals.table;
      if (originals.dir) console.dir = originals.dir;
    }
  };
}
