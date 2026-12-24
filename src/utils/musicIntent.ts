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
  youtubeId?: string;
  durationText?: string;
}

export type MusicIntent =
  | { type: "play"; query: string }
  | { type: "control"; action: "pause" | "resume" | "stop" | "next" | "prev" };

export type VideoIntent =
  | { type: "play_video"; query: string }
  | { type: "control_video"; action: "pause" | "resume" | "stop" | "next" | "prev" };

const NON_MUSIC_PLAY_TARGETS =
  /^(?:a\s+game|games|chess|cricket|football|soccer|tennis|cards|ludo|minecraft|roblox|pubg|valorant|fortnite|video|videos|movie|movies|store|google\s+play|role|around|fair|safe|dumb|hard|along|down|it\s+safe|well|nicely|together|with\s+me|with\s+my|pause|button|ground|list|station|dough|store)\b/i;

const NON_VIDEO_WATCH_TARGETS =
  /^(?:out|me|my|your|our|their|his|her|it|this|that|up|over|for|price|prices|review|reviews|brand|brands|strap|straps|band|bands|battery|repair|store|shop|buy|sale|online|smart|apple|galaxy|rolex|casio|titan|fastrack|fossil|garmin|time|clock|alarm|alarms|weather|news\s+tomorrow)\b/i;

function cleanQuery(raw: string): string {
  return raw
    .replace(
      /^(?:the\s+music\s+video|a\s+music\s+video|official\s+music\s+video|official\s+video|music\s+video|video\s+song|the\s+video|a\s+video|the\s+song|a\s+song|the\s+trailer|a\s+trailer|on\s+youtube|youtube|video|clip|song|music|track|gaana|gana|mv|mp3)\s+/i,
      ""
    )
    .replace(/^(?:of|for|some|me)\s+/i, "")
    .replace(
      /\s+(?:please|plz|for\s+me|right\s+now|now|here|in\s+chat|on\s+speaker|loudly|out\s+loud|official\s+video|music\s+video|video\s+song|on\s+youtube|youtube|video|song|track|gaana|gana|mv|mp3)$/i,
      ""
    )
    .replace(/^[:"'`\s]+|[:"'`\s.!?]+$/g, "")
    .trim();
}

function normalizeMediaTypos(raw: string): string {
  return raw
    .replace(/\bmoview\b|\bmoive\b|\bmvoe\b/gi, "movie")
    .replace(/\bvidoe\b|\bvedio\b|\bvideio\b/gi, "video")
    .replace(/\btrailor\b|\btrialer\b|\btraler\b/gi, "trailer")
    .replace(/\bteasor\b|\btieser\b/gi, "teaser")
    .replace(/\bsongw\b|\bsongd\b/gi, "song");
}

function cleanVideoQuery(raw: string): string {
  return normalizeMediaTypos(raw)
    .replace(/^(?:can\s+(?:you|u)\s+|could\s+you\s+|please\s+|plz\s+)?(?:play|watch|show|open|put\s+on|stream|load|search|find)\s+(?:me\s+)?/i, "")
    .replace(/^(?:the\s+|a\s+|an\s+)?(?:on\s+youtube|youtube|video|clip)\s+/i, "")
    .replace(/^(?:of|for|from)\s+/i, "")
    .replace(/\s+(?:please|plz|for\s+me|right\s+now|now|here|in\s+chat|on\s+youtube|youtube|play|watch|chalao|dikhao|bajao)$/i, "")
    .replace(/^[:"'`\s]+|[:"'`\s.!?]+$/g, "")
    .trim();
}

/**
 * Detects hidden on-demand video search/play and playback control commands from chat text.
 */
export function detectVideoIntent(
  input: string,
  hasActiveVideo = false
): VideoIntent | null {
  const raw = normalizeMediaTypos(input.trim());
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

  // Bare playback commands when a video card is actively playing
  if (hasActiveVideo) {
    if (/^(?:please\s+)?pause[.!?]*$/i.test(lower)) {
      return { type: "control_video", action: "pause" };
    }
    if (/^(?:please\s+)?(?:resume|unpause|continue)[.!?]*$/i.test(lower)) {
      return { type: "control_video", action: "resume" };
    }
    if (/^(?:please\s+)?(?:next|skip)[.!?]*$/i.test(lower)) {
      return { type: "control_video", action: "next" };
    }
    if (/^(?:please\s+)?(?:prev|previous)[.!?]*$/i.test(lower)) {
      return { type: "control_video", action: "prev" };
    }
    if (/^(?:please\s+)?stop[.!?]*$/i.test(lower)) {
      return { type: "control_video", action: "stop" };
    }
  }

  // Avoid hijacking creation/editing requests ("create a video", "how to edit video", "make video")
  if (
    /^(?:create|make|generate|edit|convert|download|compress|how\s+to|what\s+is|why\s+is|best|explain)\b/i.test(
      raw
    ) ||
    /\b(?:editor|editing|maker|generator|format|codec|resolution|converter|camera|call|conference|chat|pdf|settings?)\b/i.test(
      raw
    )
  ) {
    return null;
  }

  // Preserve full movie trailer / teaser / highlights / official video queries for accurate YouTube matching
  const trailerOrShowMatch = raw.match(
    /^(?:can\s+(?:you|u)\s+|could\s+you\s+|please\s+|plz\s+)?(?:play|watch|show|open|put\s+on|stream|load|search|find)\s+(?:me\s+)?(.+\b(?:trailer|teaser|highlights|official\s+video|music\s+video|video\s+song|video|mv|clip)\b.*)$/i
  );
  if (trailerOrShowMatch) {
    const query = cleanVideoQuery(trailerOrShowMatch[1]);
    if (query.length >= 2) {
      return { type: "play_video", query };
    }
  }

  // Explicit video search / play / watch patterns
  const patterns: RegExp[] = [
    // "play video Kesariya", "watch music video Believer", "show me the video of Shape of You"
    /^(?:can\s+(?:you|u)\s+|could\s+you\s+|please\s+|plz\s+)?(?:play|watch|show|open|put\s+on|stream|load|search|find)\s+(?:me\s+)?(?:the\s+|a\s+|an\s+)?(?:official\s+)?(?:music\s+video|video\s+song|video|mv|trailer|teaser|clip)\s+(?:of\s+|for\s+|from\s+)?(.+)$/i,
    // "play youtube Kesariya", "watch on youtube Believer"
    /^(?:can\s+(?:you|u)\s+|could\s+you\s+|please\s+|plz\s+)?(?:play|watch|open|search|find)\s+(?:on\s+)?youtube\s+(.+)$/i,
    // "youtube Kesariya", "kesariya youtube"
    /^youtube\s+(.+)$/i,
    /^(.+?)\s+(?:on\s+youtube)$/i,
    // "Pushpa 2 trailer", "Kesariya video play", "Believer official video"
    /^(.+?\s+(?:official\s+video|music\s+video|video\s+song|video|mv|trailer|teaser))(?:\s+(?:play|watch|chalao|dikhao|bajao))?$/i,
    // "watch Kesariya", "watch Believer"
    /^(?:can\s+(?:you|u)\s+|could\s+you\s+|please\s+|plz\s+)?watch\s+(?:the\s+)?(.+)$/i,
  ];

  for (let i = 0; i < patterns.length; i++) {
    const m = raw.match(patterns[i]);
    if (!m) continue;
    const candidateRaw = (m[1] || "").trim();

    if (i === 5 && NON_VIDEO_WATCH_TARGETS.test(candidateRaw)) {
      continue;
    }

    // Preserve "trailer"/"teaser" when captured in pattern 4; clean filler words on others
    const cleaned =
      i === 4 ? cleanVideoQuery(candidateRaw) : cleanQuery(candidateRaw);
    if (!cleaned || cleaned.length < 2) continue;
    if (/^(?:game|call|conference|chat|editing|editor|maker|create|generate|pdf|now|here|it)$/i.test(cleaned)) {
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
export function detectMusicIntent(
  input: string,
  hasActiveMusic = false
): MusicIntent | null {
  const raw = input.trim();
  if (!raw || raw.length > 140) return null;
  const lower = raw.toLowerCase();

  // Direct playback control commands
  if (
    /^(?:please\s+)?(?:pause|hold)\s*(?:the\s*)?(?:song|music|track|audio|it)?[.!?]*$/i.test(lower) &&
    /\b(song|music|track|audio|pause)\b/i.test(lower)
  ) {
    return { type: "control", action: "pause" };
  }
  if (/^(?:please\s+)?(?:stop|close|turn\s+off|mute|end)\s*(?:the\s*)?(?:song|music|track|audio|player)[.!?]*$/i.test(lower)) {
    return { type: "control", action: "stop" };
  }
  if (
    /^(?:please\s+)?(?:resume|unpause|continue)\s*(?:the\s*)?(?:song|music|track|audio)?[.!?]*$/i.test(lower) &&
    /\b(song|music|track|audio|resume|unpause)\b/i.test(lower)
  ) {
    return { type: "control", action: "resume" };
  }
  if (/^(?:please\s+)?(?:next|skip)\s*(?:the\s*)?(?:song|music|track)[.!?]*$/i.test(lower)) {
    return { type: "control", action: "next" };
  }
  if (/^(?:please\s+)?(?:prev|previous|last)\s*(?:the\s*)?(?:song|music|track)[.!?]*$/i.test(lower)) {
    return { type: "control", action: "prev" };
  }

  // Bare playback commands when a music card is actively playing
  if (hasActiveMusic) {
    if (/^(?:please\s+)?(?:next|skip)[.!?]*$/i.test(lower)) {
      return { type: "control", action: "next" };
    }
    if (/^(?:please\s+)?(?:prev|previous)[.!?]*$/i.test(lower)) {
      return { type: "control", action: "prev" };
    }
    if (/^(?:please\s+)?stop[.!?]*$/i.test(lower)) {
      return { type: "control", action: "stop" };
    }
    if (/^(?:please\s+)?(?:resume|continue)[.!?]*$/i.test(lower)) {
      return { type: "control", action: "resume" };
    }
  }

  // Explicit song search / play patterns
  const patterns: RegExp[] = [
    /^(?:can\s+(?:you|u)\s+|could\s+you\s+|please\s+|plz\s+)?(?:play\s+(?:me\s+)?(?:the\s+song|a\s+song|some\s+|song|music|track|audio|gaana|gana)\s+)(.+)$/i,
    /^(?:can\s+(?:you|u)\s+|could\s+you\s+|please\s+|plz\s+)?(?:search|find|put\s+on|listen\s+to|listen|hear|stream|sunao|bajao)\s+(?:the\s+song\s+|a\s+song\s+|song\s+|music\s+|track\s+)?(.+)$/i,
    /^(?:can\s+(?:you|u)\s+|could\s+you\s+|please\s+|plz\s+)?play\s+(?:me\s+)?(.+)$/i,
    /^(.+?)\s+(?:song|gaana|gana|track|mp3)(?:\s+(?:play|bajao|sunao))?$/i,
    /^(?:song|gaana|gana)\s+(.+)$/i,
  ];

  for (let i = 0; i < patterns.length; i++) {
    const m = raw.match(patterns[i]);
    if (!m) continue;
    const candidateRaw = (m[1] || "").trim();

    // Avoid hijacking informational queries about songs ("who sang...", "song lyrics...", "explain song")
    if (
      /\b(lyrics?|meaning|chords?|singer|who\s+sang|composer|released?|history|review|download|app|converter|maker|generate|create|how\s+to)\b/i.test(
        raw
      )
    ) {
      continue;
    }

    // For generic "search/find/hear ..." require music keywords unless "listen to" / "put on" / "sunao" / "bajao"
    if (
      i === 1 &&
      !/\b(song|music|track|gaana|gana|listen\s+to|listen|hear|put\s+on|sunao|bajao)\b/i.test(raw)
    ) {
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
