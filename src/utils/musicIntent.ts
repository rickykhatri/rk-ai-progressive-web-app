export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  previewUrl: string;
  viewUrl: string;
  durationMs: number;
}

export interface VideoTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  previewUrl: string;
  viewUrl: string;
  durationMs: number;
}

export type MusicIntent =
  | { type: "play"; query: string }
  | { type: "control"; action: "pause" | "resume" | "stop" | "next" | "prev" };

export type VideoIntent =
  | { type: "play_video"; query: string }
  | { type: "control_video"; action: "pause" | "resume" | "stop" | "next" | "prev" };

const NON_MUSIC_PLAY_TARGETS =
  /^(?:a\s+game|games|chess|cricket|football|soccer|tennis|cards|ludo|minecraft|roblox|pubg|valorant|fortnite|video|videos|movie|movies|store|google\s+play|role|around|fair|safe|dumb|hard|along|down|it\s+safe|well|nicely|together|with\s+me|with\s+my|pause|button|ground|list|station|dough)\b/i;

function cleanQuery(raw: string): string {
  return raw
    .replace(/^(?:the\s+music\s+video|a\s+music\s+video|music\s+video|video\s+song|the\s+video|a\s+video|the\s+song|a\s+song|video|clip|song|music|track|gaana|gana)\s+/i, "")
    .replace(/^(?:of|for)\s+/i, "")
    .replace(/\s+(?:please|for\s+me|right\s+now|now|here|in\s+chat|on\s+speaker|loudly|out\s+loud|video)$/i, "")
    .replace(/^[:"'`\s]+|[:"'`\s.!?]+$/g, "")
    .trim();
}

/**
 * Detects hidden on-demand video search/play and playback control commands from chat text.
 */
export function detectVideoIntent(input: string): VideoIntent | null {
  const raw = input.trim();
  if (!raw || raw.length > 140) return null;
  const lower = raw.toLowerCase();

  // Video playback controls
  if (/^(?:please\s+)?(?:pause|hold)\s+(?:the\s+)?video[.!?]*$/i.test(lower)) {
    return { type: "control_video", action: "pause" };
  }
  if (/^(?:please\s+)?(?:stop|close|turn\s+off|hide|end)\s+(?:the\s+)?video(?:\s+player)?[.!?]*$/i.test(lower)) {
    return { type: "control_video", action: "stop" };
  }
  if (/^(?:please\s+)?(?:resume|unpause|continue)\s+(?:the\s+)?video[.!?]*$/i.test(lower)) {
    return { type: "control_video", action: "resume" };
  }
  if (/^(?:please\s+)?(?:next|skip)\s+(?:the\s+)?video[.!?]*$/i.test(lower)) {
    return { type: "control_video", action: "next" };
  }
  if (/^(?:please\s+)?(?:prev|previous|last)\s+(?:the\s+)?video[.!?]*$/i.test(lower)) {
    return { type: "control_video", action: "prev" };
  }

  // Explicit video search / play patterns
  const patterns: RegExp[] = [
    /^(?:can\s+you\s+|could\s+you\s+|please\s+)?(?:play|watch|show|search|find|put\s+on)\s+(?:me\s+)?(?:the\s+|a\s+)?(?:music\s+video|video\s+song|video)\s+(?:of\s+|for\s+)?(.+)$/i,
    /^(.+?)\s+(?:music\s+video|video\s+song|video)\s+(?:play|watch|chalao|dikhao|bajao)$/i,
  ];

  for (const re of patterns) {
    const m = raw.match(re);
    if (!m) continue;
    const cleaned = cleanQuery(m[1] || "");
    if (!cleaned || cleaned.length < 2) continue;
    if (/^(?:game|call|conference|chat|editing|editor|maker|create|generate|pdf)$/i.test(cleaned)) {
      continue;
    }
    return { type: "play_video", query: cleaned };
  }

  return null;
}

/**
 * Detects song search/play commands and playback control commands from chat text.
 * Returns null for ordinary conversation so the music feature stays completely invisible.
 */
export function detectMusicIntent(input: string): MusicIntent | null {
  const raw = input.trim();
  if (!raw || raw.length > 140) return null;
  const lower = raw.toLowerCase();

  // Direct playback control commands
  if (/^(?:please\s+)?(?:pause|hold)\s*(?:the\s*)?(?:song|music|track|audio|it)?[.!?]*$/i.test(lower) && /\b(song|music|track|audio|pause)\b/i.test(lower)) {
    return { type: "control", action: "pause" };
  }
  if (/^(?:please\s+)?(?:stop|close|turn\s+off|mute|end)\s*(?:the\s*)?(?:song|music|track|audio|player)[.!?]*$/i.test(lower)) {
    return { type: "control", action: "stop" };
  }
  if (/^(?:please\s+)?(?:resume|unpause|continue)\s*(?:the\s*)?(?:song|music|track|audio)?[.!?]*$/i.test(lower) && /\b(song|music|track|audio|resume|unpause)\b/i.test(lower)) {
    return { type: "control", action: "resume" };
  }
  if (/^(?:please\s+)?(?:next|skip)\s*(?:the\s*)?(?:song|music|track)[.!?]*$/i.test(lower)) {
    return { type: "control", action: "next" };
  }
  if (/^(?:please\s+)?(?:prev|previous|last)\s*(?:the\s*)?(?:song|music|track)[.!?]*$/i.test(lower)) {
    return { type: "control", action: "prev" };
  }

  // Explicit song search / play patterns
  const patterns: RegExp[] = [
    /^(?:can\s+you\s+|could\s+you\s+|please\s+)?(?:play\s+(?:me\s+)?(?:the\s+song|a\s+song|song|music|track)\s+)(.+)$/i,
    /^(?:can\s+you\s+|could\s+you\s+|please\s+)?(?:search|find|put\s+on|listen\s+to)\s+(?:the\s+song\s+|a\s+song\s+|song\s+|music\s+|track\s+)?(.+)$/i,
    /^(?:can\s+you\s+|could\s+you\s+|please\s+)?play\s+(?:me\s+)?(.+)$/i,
    /^(.+?)\s+(?:song|gaana|gana)\s+(?:play|bajao)$/i,
  ];

  for (let i = 0; i < patterns.length; i++) {
    const m = raw.match(patterns[i]);
    if (!m) continue;
    const candidateRaw = (m[1] || "").trim();

    // For generic "search/find ..." require music keywords so normal web searches aren't hijacked
    if (i === 1 && !/\b(song|music|track|gaana|gana|listen\s+to)\b/i.test(raw)) {
      continue;
    }

    const cleaned = cleanQuery(candidateRaw);
    if (!cleaned || cleaned.length < 2) continue;
    if (i === 2 && NON_MUSIC_PLAY_TARGETS.test(cleaned)) continue;
    if (i === 2 && /\b(youtube|spotify|video|trailer|reel|shorts|game|app|alarm|sound)\b/i.test(cleaned)) {
      continue;
    }

    return { type: "play", query: cleaned };
  }

  return null;
}
