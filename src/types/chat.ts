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
  kind: "image" | "text";
  data: string; // base64 for image, plain text for text files
  previewUrl?: string; // data URL for rendering image thumbnails
}

export interface GroundedSource {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: number;
  attachments?: ChatAttachment[];
  sources?: GroundedSource[];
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
