export type ModelId = "gemini-3.5-flash-lite" | "gemini-helium" | "gemini-4-hydrogen";
export type ThinkingLevel = "low" | "medium" | "high";
export type ThemePreference =
  | "dark"
  | "light"
  | "obsidian"
  | "sepia"
  | "nord"
  | "amethyst"
  | "cyber"
  | "emerald"
  | "sunset";

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: "image" | "text" | "document";
  data: string; // base64 for image, extracted text for parsed docs/text
  rawBase64?: string; // optional raw PDF base64 when visual document fallback is needed
  previewUrl?: string; // data URL for rendering image thumbnails
  metaLabel?: string; // e.g., "PDF · 5 pages", "Excel · 2 sheets", "Word · 1,240 words"
}

export interface GroundedSource {
  url: string;
  title?: string;
}

export interface ChatMediaItem {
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

export interface ChatMediaPayload {
  kind: "music" | "video";
  query: string;
  items: ChatMediaItem[];
  youtubeSearchUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  attachments?: ChatAttachment[];
  sources?: GroundedSource[];
  media?: ChatMediaPayload;
  model?: ModelId;
  error?: string;
}

export interface AssistantPersona {
  id: string;
  name: string;
  tagline: string;
  systemInstruction: string;
  isCustom?: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  personaId: string;
  model: ModelId;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface ChatSettings {
  defaultModel: ModelId;
  thinkingLevel: ThinkingLevel;
  useSearchByDefault: boolean;
  useMcpByDefault?: boolean;
  theme: ThemePreference;
}

export interface StarterPrompt {
  id: string;
  title: string;
  subtitle: string;
  prompt: string;
  personaId: string;
  useSearch?: boolean;
}

export type AlarmTone = "chime" | "bell" | "pulse";

export interface AlarmItem {
  id: string;
  label: string;
  time: string; // HH:MM (24-hour)
  date?: string; // YYYY-MM-DD when non-repeating
  repeatDaily: boolean;
  enabled: boolean;
  tone: AlarmTone;
  createdAt: number;
  lastTriggeredKey?: string;
  snoozedUntil?: number;
}

export interface CalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  htmlLink?: string;
  start: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
}

