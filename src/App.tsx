import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_PERSONAS } from "./data/assistants";
import { useOnlineStatus } from "./hooks/useOnlineStatus";
import { useTheme } from "./hooks/useTheme";
import { AssistantsModal } from "./components/AssistantsModal";
import { AppTourModal } from "./components/AppTourModal";
import { ChatViewport } from "./components/ChatViewport";
import {
  AlarmRingingOverlay,
  EventsAlarmsModal,
} from "./components/EventsAlarmsModal";
import { BookingModal } from "./components/BookingModal";
import { DeepResearchModal } from "./components/DeepResearchModal";
import { GoogleSearchModal } from "./components/GoogleSearchModal";
import { InAppBrowserProvider } from "./components/InAppBrowserModal";
import type { BookingPrefill } from "./data/bookingData";
import {
  FileWorkspaceModal,
  type CreateFormat,
  type FileWorkspaceTab,
} from "./components/FileWorkspaceModal";
import { MediaStudioModal } from "./components/MediaStudioModal";
import { OfflineIndicator } from "./components/OfflineIndicator";
import { SettingsModal } from "./components/SettingsModal";
import { ShareModal } from "./components/ShareModal";
import { Sidebar } from "./components/Sidebar";
import type { SharePayload } from "./utils/shareHelper";
import { startAlarmRingtone, stopAlarmRingtone } from "./utils/alarmAudio";
import {
  detectMusicIntent,
  detectVideoIntent,
  type MusicTrack,
  type VideoTrack,
} from "./utils/musicIntent";
import {
  evaluateDueAlarms,
  loadAlarmsFromIdb,
  showAlarmSystemNotification,
  startBackgroundAlarmTicker,
  syncAlarmsWithServiceWorker,
} from "./utils/alarmScheduler";
import { exportThreadToPDF } from "./utils/pdfGenerator";
import type {
  AlarmItem,
  AssistantPersona,
  ChatAttachment,
  ChatMessage,
  ChatSettings,
  ChatThread,
  GroundedSource,
  ModelId,
} from "./types/chat";

const STORAGE_THREADS_KEY = "rk_ai_threads_v1";
const STORAGE_SETTINGS_KEY = "rk_ai_settings_v4";
const LEGACY_SETTINGS_KEY = "rk_ai_settings_v3";
const STORAGE_CUSTOM_PERSONAS_KEY = "rk_ai_custom_personas_v1";
const STORAGE_ALARMS_KEY = "rk_ai_alarms_v1";
const STORAGE_INSTALLED_TOUR_KEY = "rk_ai_tour_installed_seen_v1";

const DEFAULT_SETTINGS: ChatSettings = {
  defaultModel: "gemini-3.5-flash-lite",
  thinkingLevel: "low",
  useSearchByDefault: false,
  useMcpByDefault: true,
  theme: "light",
};

function buildLocalChatTitle(prompt: string, attachmentName?: string): string {
  const cleaned = prompt
    .replace(/[`*_#>\n\r]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return attachmentName || "New Chat";
  const words = cleaned.split(" ").slice(0, 6).join(" ");
  return words.length > 44 ? `${words.slice(0, 44).trimEnd()}...` : words;
}

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export default function App() {
  const [threads, setThreads] = useState<ChatThread[]>(() =>
    loadJSON<ChatThread[]>(STORAGE_THREADS_KEY, [])
  );
  const [settings, setSettings] = useState<ChatSettings>(() => {
    const saved = loadJSON<Partial<ChatSettings> | null>(STORAGE_SETTINGS_KEY, null);
    if (saved) {
      return { ...DEFAULT_SETTINGS, ...saved };
    }
    const legacy = loadJSON<Partial<ChatSettings>>(LEGACY_SETTINGS_KEY, {});
    return {
      ...DEFAULT_SETTINGS,
      ...legacy,
      theme: "light",
    };
  });
  const [customPersonas, setCustomPersonas] = useState<AssistantPersona[]>(() =>
    loadJSON<AssistantPersona[]>(STORAGE_CUSTOM_PERSONAS_KEY, [])
  );
  const [alarms, setAlarms] = useState<AlarmItem[]>(() =>
    loadJSON<AlarmItem[]>(STORAGE_ALARMS_KEY, [])
  );

  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [draftPersonaId, setDraftPersonaId] = useState<string>("general");
  const [draftModel, setDraftModel] = useState<ModelId>(settings.defaultModel);
  const [useSearch, setUseSearch] = useState<boolean>(settings.useSearchByDefault);
  const [useMcp, setUseMcp] = useState<boolean>(settings.useMcpByDefault !== false);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [assistantsOpen, setAssistantsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [googleSearchOpen, setGoogleSearchOpen] = useState(false);
  const [googleSearchQuery, setGoogleSearchQuery] = useState("");
  const [eventsAlarmsOpen, setEventsAlarmsOpen] = useState(false);
  const [eventsAlarmsTab, setEventsAlarmsTab] = useState<"alarms" | "events">("alarms");
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingPrefill, setBookingPrefill] = useState<BookingPrefill | null>(null);
  const [deepResearchOpen, setDeepResearchOpen] = useState(false);
  const [deepResearchTopic, setDeepResearchTopic] = useState("");
  const [ringingAlarm, setRingingAlarm] = useState<AlarmItem | null>(null);
  const [studioTab, setStudioTab] = useState<"image" | "video" | "pdf">("image");
  const [studioPrompt, setStudioPrompt] = useState("");
  const [filesOpen, setFilesOpen] = useState(false);
  const [filesTab, setFilesTab] = useState<FileWorkspaceTab>("create");
  const [filesFormat, setFilesFormat] = useState<CreateFormat>("xlsx");
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourLaunchedOnInstall, setTourLaunchedOnInstall] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamStatus, setStreamStatus] = useState<string>("Generating...");

  // Inline chat media playback state (no visible buttons; plays directly inside chat messages)
  const [activeMediaId, setActiveMediaId] = useState<string | null>(null);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [activeMediaPlaying, setActiveMediaPlaying] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const alarmsRef = useRef<AlarmItem[]>(alarms);
  alarmsRef.current = alarms;
  const isOnline = useOnlineStatus();
  useTheme(settings.theme);

  useEffect(() => {
    const currentUrl = `${window.location.origin}${window.location.pathname}`;
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = currentUrl;

    let ogUrl = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
    if (!ogUrl) {
      ogUrl = document.createElement("meta");
      ogUrl.setAttribute("property", "og:url");
      document.head.appendChild(ogUrl);
    }
    ogUrl.content = currentUrl;
  }, []);

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: window-controls-overlay)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    const launchInstallTourIfFirstTime = () => {
      try {
        if (localStorage.getItem(STORAGE_INSTALLED_TOUR_KEY) === "1") return;
        localStorage.setItem(STORAGE_INSTALLED_TOUR_KEY, "1");
      } catch {
        // ignore storage errors
      }
      setTourLaunchedOnInstall(true);
      setTourOpen(true);
    };

    if (isStandalone) {
      launchInstallTourIfFirstTime();
    }

    const handleAppInstalled = () => {
      launchInstallTourIfFirstTime();
    };
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const syncViewport = () => {
      const el = shellRef.current;
      if (!el) return;
      // Only override height when soft keyboard or browser chrome shrinks visualViewport
      if (Math.abs(vv.height - window.innerHeight) > 40 || vv.offsetTop > 0) {
        el.style.height = `${vv.height}px`;
        el.style.top = `${vv.offsetTop}px`;
        el.style.bottom = "auto";
      } else {
        el.style.height = "";
        el.style.top = "";
        el.style.bottom = "";
      }
    };
    syncViewport();
    vv.addEventListener("resize", syncViewport);
    vv.addEventListener("scroll", syncViewport);
    return () => {
      vv.removeEventListener("resize", syncViewport);
      vv.removeEventListener("scroll", syncViewport);
    };
  }, []);

  const allPersonas = useMemo(
    () => [...DEFAULT_PERSONAS, ...customPersonas],
    [customPersonas]
  );

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) ?? null,
    [threads, activeThreadId]
  );

  const activePersonaId = activeThread?.personaId ?? draftPersonaId;
  const activePersona = useMemo(
    () => allPersonas.find((p) => p.id === activePersonaId) ?? DEFAULT_PERSONAS[0],
    [allPersonas, activePersonaId]
  );

  const activeModel = activeThread?.model ?? draftModel;

  useEffect(() => {
    try {
      // Strip inline base64 preview URLs on older messages if storage is tight
      localStorage.setItem(STORAGE_THREADS_KEY, JSON.stringify(threads));
    } catch {
      // Fallback: strip base64 image payloads if localStorage quota is exceeded
      try {
        const compact = threads.map((t) => ({
          ...t,
          messages: t.messages.map((m) => ({
            ...m,
            attachments: m.attachments?.map((a) => ({
              ...a,
              data: a.kind === "image" ? "" : a.data.slice(0, 6000),
              rawBase64: undefined,
              previewUrl: undefined,
            })),
          })),
        }));
        localStorage.setItem(STORAGE_THREADS_KEY, JSON.stringify(compact));
      } catch {
        // ignore quota failure
      }
    }
  }, [threads]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage failure
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CUSTOM_PERSONAS_KEY, JSON.stringify(customPersonas));
    } catch {
      // ignore storage failure
    }
  }, [customPersonas]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ALARMS_KEY, JSON.stringify(alarms));
    } catch {
      // ignore storage failure
    }
    void syncAlarmsWithServiceWorker(alarms);
  }, [alarms]);

  // Open Alarms modal when launched from an OS alarm notification (?alarms=1)
  // and reconcile any background Snooze/Dismiss actions recorded in IndexedDB
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("alarms") === "1") {
      setEventsAlarmsTab("alarms");
      setEventsAlarmsOpen(true);
      params.delete("alarms");
      const cleanUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ""}`;
      window.history.replaceState({}, "", cleanUrl);
    }

    void loadAlarmsFromIdb().then((idbAlarms) => {
      if (!idbAlarms || idbAlarms.length === 0) return;
      setAlarms((prev) => {
        const idbMap = new Map(idbAlarms.map((a) => [a.id, a]));
        let changed = false;
        const merged = prev.map((localAlarm) => {
          const swAlarm = idbMap.get(localAlarm.id);
          if (!swAlarm) return localAlarm;
          if (
            swAlarm.lastTriggeredKey !== localAlarm.lastTriggeredKey ||
            swAlarm.snoozedUntil !== localAlarm.snoozedUntil ||
            swAlarm.enabled !== localAlarm.enabled
          ) {
            changed = true;
            return swAlarm;
          }
          return localAlarm;
        });
        return changed ? merged : prev;
      });
    });
  }, []);

  // Listen for Service Worker alarm actions (Snooze/Dismiss from notification shade)
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as
        | {
            type?: string;
            action?: "snooze" | "dismiss";
            alarmId?: string;
            alarms?: AlarmItem[];
          }
        | undefined;
      if (!data || typeof data !== "object") return;

      if (data.type === "ALARM_ACTION" && Array.isArray(data.alarms)) {
        alarmsRef.current = data.alarms;
        setAlarms(data.alarms);
        stopAlarmRingtone();
        setRingingAlarm((curr) => (curr && curr.id === data.alarmId ? null : curr));
      } else if (data.type === "ALARMS_UPDATED_IN_SW" && Array.isArray(data.alarms)) {
        alarmsRef.current = data.alarms;
        setAlarms(data.alarms);
        const swTriggered = (data as { triggered?: AlarmItem[] }).triggered;
        if (Array.isArray(swTriggered) && swTriggered.length > 0) {
          setRingingAlarm(swTriggered[0]);
          startAlarmRingtone(swTriggered[0].tone);
        }
      } else if (data.type === "OPEN_ALARMS_MODAL") {
        setEventsAlarmsTab("alarms");
        setEventsAlarmsOpen(true);
      }
    };

    navigator.serviceWorker.addEventListener("message", handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener("message", handleSwMessage);
  }, []);

  useEffect(() => {
    return () => {
      stopAlarmRingtone();
    };
  }, []);

  const activeAlarmCount = useMemo(
    () => alarms.filter((a) => a.enabled).length,
    [alarms]
  );

  useEffect(() => {
    if (!alarms.some((a) => a.enabled)) return;

    const checkAlarms = () => {
      const result = evaluateDueAlarms(alarmsRef.current, Date.now());
      if (!result.changed || result.triggered.length === 0) return;

      alarmsRef.current = result.nextAlarms;
      setAlarms(result.nextAlarms);

      const ringTarget = result.triggered[0];
      setRingingAlarm(ringTarget);
      startAlarmRingtone(ringTarget.tone);

      for (const due of result.triggered) {
        void showAlarmSystemNotification(due);
      }
    };

    checkAlarms();
    return startBackgroundAlarmTicker(checkAlarms);
  }, [alarms]);

  const handleCreateAlarm = useCallback(
    (alarmInput: Omit<AlarmItem, "id" | "createdAt">) => {
      const created: AlarmItem = {
        ...alarmInput,
        id: `alarm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        createdAt: Date.now(),
      };
      setAlarms((prev) => [created, ...prev]);
    },
    []
  );

  const handleToggleAlarm = useCallback((id: string) => {
    setAlarms((prev) =>
      prev.map((a) =>
        a.id === id
          ? { ...a, enabled: !a.enabled, snoozedUntil: undefined }
          : a
      )
    );
  }, []);

  const handleDeleteAlarm = useCallback(
    (id: string) => {
      setAlarms((prev) => prev.filter((a) => a.id !== id));
      if (ringingAlarm?.id === id) {
        stopAlarmRingtone();
        setRingingAlarm(null);
      }
    },
    [ringingAlarm]
  );

  const handleSnoozeAlarm = useCallback(() => {
    if (!ringingAlarm) return;
    stopAlarmRingtone();
    const targetId = ringingAlarm.id;
    setAlarms((prev) =>
      prev.map((a) =>
        a.id === targetId
          ? { ...a, enabled: true, snoozedUntil: Date.now() + 5 * 60_000 }
          : a
      )
    );
    setRingingAlarm(null);
  }, [ringingAlarm]);

  const handleDismissAlarm = useCallback(() => {
    if (!ringingAlarm) return;
    stopAlarmRingtone();
    const targetId = ringingAlarm.id;
    setAlarms((prev) =>
      prev.map((a) =>
        a.id === targetId
          ? {
              ...a,
              snoozedUntil: undefined,
              enabled: a.repeatDaily ? true : false,
            }
          : a
      )
    );
    setRingingAlarm(null);
  }, [ringingAlarm]);

  const handleOpenEventsAlarms = useCallback((tab: "alarms" | "events" = "alarms") => {
    setEventsAlarmsTab(tab);
    setEventsAlarmsOpen(true);
  }, []);

  const handleNewChat = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsGenerating(false);
    setActiveThreadId(null);
    setDraftModel(settings.defaultModel);
    setUseSearch(settings.useSearchByDefault);
    setUseMcp(settings.useMcpByDefault !== false);
  }, [settings.defaultModel, settings.useSearchByDefault, settings.useMcpByDefault]);

  const handleOpenStudio = useCallback(
    (tab: "image" | "video" | "pdf" = "image", initialPrompt?: string) => {
      setStudioTab(tab);
      setStudioPrompt(initialPrompt || "");
      setStudioOpen(true);
    },
    []
  );

  const handleOpenFiles = useCallback(
    (tab: FileWorkspaceTab = "create", format: CreateFormat = "xlsx") => {
      setFilesTab(tab);
      setFilesFormat(format);
      setFilesOpen(true);
    },
    []
  );

  const streamAssistantReply = useCallback(
    async (
      threadId: string,
      assistantMsgId: string,
      conversationMessages: ChatMessage[],
      model: ModelId,
      persona: AssistantPersona,
      enableSearch: boolean
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsGenerating(true);
      setStreamStatus(enableSearch ? "Searching the web..." : "Generating...");

      const updateAssistantMessage = (
        updater: (msg: ChatMessage) => ChatMessage
      ) => {
        setThreads((prev) =>
          prev.map((t) =>
            t.id === threadId
              ? {
                  ...t,
                  updatedAt: Date.now(),
                  messages: t.messages.map((m) =>
                    m.id === assistantMsgId ? updater(m) : m
                  ),
                }
              : t
          )
        );
      };

      try {
        const now = new Date();
        const clientTime = {
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
          localDateTime: now.toLocaleString("en-US", {
            weekday: "long",
            year: "numeric",
            month: "long",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            timeZoneName: "short",
          }),
          iso: now.toISOString(),
        };

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            thinkingLevel: settings.thinkingLevel,
            systemInstruction: persona.systemInstruction,
            useSearch: enableSearch,
            useMcp,
            clientTime,
            messages: conversationMessages.map((m) => ({
              role: m.role,
              text: m.text,
              attachments: m.attachments?.map((a) => ({
                name: a.name,
                mimeType: a.mimeType,
                data: a.data,
                rawBase64: a.rawBase64,
                metaLabel: a.metaLabel,
                kind: a.kind,
              })),
            })),
          }),
        });

        if (!res.ok) {
          let errMsg = `Request failed (${res.status})`;
          try {
            const payload = (await res.json()) as { error?: string };
            if (payload.error) errMsg = payload.error;
          } catch {
            // ignore non-json error
          }
          throw new Error(errMsg);
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error("Streaming response unavailable.");
        }

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split("\n\n");
          buffer = lines.pop() ?? "";

          for (const block of lines) {
            const dataLine = block
              .split("\n")
              .find((line) => line.startsWith("data: "));
            if (!dataLine) continue;

            const jsonStr = dataLine.slice(6);
            try {
              const event = JSON.parse(jsonStr) as {
                type: "delta" | "sources" | "status" | "error" | "done";
                text?: string;
                status?: string;
                sources?: GroundedSource[];
                error?: string;
              };

              if (event.type === "status" && event.status) {
                setStreamStatus(event.status);
              } else if (event.type === "delta" && event.text) {
                updateAssistantMessage((m) => ({
                  ...m,
                  text: m.text + event.text,
                }));
              } else if (event.type === "sources" && event.sources) {
                updateAssistantMessage((m) => ({
                  ...m,
                  sources: event.sources,
                }));
              } else if (event.type === "error" && event.error) {
                updateAssistantMessage((m) => ({
                  ...m,
                  error: event.error,
                }));
              }
            } catch {
              // ignore malformed SSE chunk
            }
          }
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          const msg =
            err instanceof Error
              ? err.message
              : "Network error while contacting Rk Ai.";
          updateAssistantMessage((m) => ({
            ...m,
            error: m.text ? undefined : msg,
          }));
        }
      } finally {
        setIsGenerating(false);
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
      }
    },
    [settings.thinkingLevel, useMcp]
  );

  const handleSendMessage = useCallback(
    (
      text: string,
      attachments: ChatAttachment[],
      overridePersonaId?: string,
      overrideSearch?: boolean
    ) => {
      if (!isOnline) return;

      const personaIdToUse = overridePersonaId ?? activePersonaId;
      const personaToUse =
        allPersonas.find((p) => p.id === personaIdToUse) ?? DEFAULT_PERSONAS[0];
      const searchToUse = overrideSearch ?? useSearch;
      const modelToUse = activeModel;

      const appendLocalExchange = (userText: string, replyText: string) => {
        const ts = Date.now();
        const uMsg: ChatMessage = { id: `msg-${ts}-u`, role: "user", text: userText, createdAt: ts };
        const aMsg: ChatMessage = {
          id: `msg-${ts + 1}-a`,
          role: "assistant",
          text: replyText,
          createdAt: ts + 1,
          model: modelToUse,
        };
        if (!activeThread) {
          const threadId = `chat-${ts}`;
          const newThread: ChatThread = {
            id: threadId,
            title: buildLocalChatTitle(userText),
            personaId: personaToUse.id,
            model: modelToUse,
            pinned: false,
            createdAt: ts,
            updatedAt: ts,
            messages: [uMsg, aMsg],
          };
          setThreads((prev) => [newThread, ...prev]);
          setActiveThreadId(threadId);
          setDraftPersonaId(personaToUse.id);
        } else {
          setThreads((prev) =>
            prev.map((t) =>
              t.id === activeThread.id
                ? { ...t, updatedAt: ts, messages: [...t.messages, uMsg, aMsg] }
                : t
            )
          );
        }
      };

      // Hidden video & song search/playback interceptors (play directly inside chat messages)
      if (attachments.length === 0 && text.trim()) {
        const activeMediaMsg =
          activeThread?.messages.find((m) => m.id === activeMediaId && m.media) ?? null;
        const hasActiveVideo = Boolean(
          activeMediaMsg?.media?.kind === "video" && activeMediaPlaying
        );
        const hasActiveMusic = Boolean(
          activeMediaMsg?.media?.kind === "music" && activeMediaPlaying
        );

        const videoIntent = detectVideoIntent(text, hasActiveVideo);
        if (videoIntent?.type === "control_video" && activeMediaMsg?.media?.kind === "video") {
          const items = activeMediaMsg.media.items;
          if (videoIntent.action === "pause") {
            setActiveMediaPlaying(false);
            appendLocalExchange(text, "Paused video playback.");
            return;
          }
          if (videoIntent.action === "resume") {
            setActiveMediaPlaying(true);
            appendLocalExchange(
              text,
              `Resumed **${items[activeMediaIndex]?.title || "video"}**.`
            );
            return;
          }
          if (videoIntent.action === "stop") {
            setActiveMediaPlaying(false);
            setActiveMediaId(null);
            setActiveMediaIndex(0);
            appendLocalExchange(text, "Stopped video playback.");
            return;
          }
          if (videoIntent.action === "next" && items.length > 0) {
            const nextIdx = (activeMediaIndex + 1) % items.length;
            setActiveMediaIndex(nextIdx);
            setActiveMediaPlaying(true);
            appendLocalExchange(
              text,
              `Now playing video **${items[nextIdx].title}** by ${items[nextIdx].artist}.`
            );
            return;
          }
          if (videoIntent.action === "prev" && items.length > 0) {
            const prevIdx = (activeMediaIndex - 1 + items.length) % items.length;
            setActiveMediaIndex(prevIdx);
            setActiveMediaPlaying(true);
            appendLocalExchange(
              text,
              `Now playing video **${items[prevIdx].title}** by ${items[prevIdx].artist}.`
            );
            return;
          }
        }

        if (videoIntent?.type === "play_video") {
          const ts = Date.now();
          const uMsg: ChatMessage = { id: `msg-${ts}-u`, role: "user", text, createdAt: ts };
          const aMsgId = `msg-${ts + 1}-a`;
          const aMsg: ChatMessage = {
            id: aMsgId,
            role: "assistant",
            text: `Finding video for **${videoIntent.query}**...`,
            createdAt: ts + 1,
            model: modelToUse,
          };
          const targetThreadId = activeThread?.id ?? `chat-${ts}`;
          if (!activeThread) {
            setThreads((prev) => [
              {
                id: targetThreadId,
                title: buildLocalChatTitle(text),
                personaId: personaToUse.id,
                model: modelToUse,
                pinned: false,
                createdAt: ts,
                updatedAt: ts,
                messages: [uMsg, aMsg],
              },
              ...prev,
            ]);
            setActiveThreadId(targetThreadId);
            setDraftPersonaId(personaToUse.id);
          } else {
            setThreads((prev) =>
              prev.map((t) =>
                t.id === targetThreadId
                  ? { ...t, updatedAt: ts, messages: [...t.messages, uMsg, aMsg] }
                  : t
              )
            );
          }

          // Pause any previously playing inline media card
          setActiveMediaPlaying(false);

          void (async () => {
            try {
              const res = await fetch(
                `/api/video-search?q=${encodeURIComponent(videoIntent.query)}`
              );
              const payload = (await res.json()) as {
                videos?: VideoTrack[];
                youtubeSearchUrl?: string;
              };
              const found = Array.isArray(payload.videos) ? payload.videos : [];
              const ytUrl =
                payload.youtubeSearchUrl ||
                `https://www.youtube.com/results?search_query=${encodeURIComponent(videoIntent.query)}`;
              if (found.length === 0) {
                setThreads((prev) =>
                  prev.map((t) =>
                    t.id === targetThreadId
                      ? {
                          ...t,
                          messages: t.messages.map((m) =>
                            m.id === aMsgId
                              ? {
                                  ...m,
                                  text: `Couldn't find an inline video preview for **${videoIntent.query}**. You can [open full results on YouTube](${ytUrl}) inside the app window.`,
                                }
                              : m
                          ),
                        }
                      : t
                  )
                );
                return;
              }
              const top = found[0];
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === targetThreadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === aMsgId
                            ? {
                                ...m,
                                text: `Playing **${top.title}** — *${top.artist}*${
                                  top.album ? ` (${top.album})` : ""
                                } right here in chat.`,
                                media: {
                                  kind: "video",
                                  query: videoIntent.query,
                                  items: found,
                                  youtubeSearchUrl: ytUrl,
                                },
                              }
                            : m
                        ),
                      }
                    : t
                )
              );
              setActiveMediaId(aMsgId);
              setActiveMediaIndex(0);
              setActiveMediaPlaying(true);
            } catch {
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === targetThreadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === aMsgId
                            ? { ...m, error: "Could not load video preview right now." }
                            : m
                        ),
                      }
                    : t
                )
              );
            }
          })();
          return;
        }

        const musicIntent = detectMusicIntent(text, hasActiveMusic);
        if (musicIntent?.type === "control" && activeMediaMsg?.media?.kind === "music") {
          const items = activeMediaMsg.media.items;
          if (musicIntent.action === "pause") {
            setActiveMediaPlaying(false);
            appendLocalExchange(text, "Paused playback.");
            return;
          }
          if (musicIntent.action === "resume") {
            setActiveMediaPlaying(true);
            appendLocalExchange(
              text,
              `Resumed **${items[activeMediaIndex]?.title || "song"}**.`
            );
            return;
          }
          if (musicIntent.action === "stop") {
            setActiveMediaPlaying(false);
            setActiveMediaId(null);
            setActiveMediaIndex(0);
            appendLocalExchange(text, "Stopped music playback.");
            return;
          }
          if (musicIntent.action === "next" && items.length > 0) {
            const nextIdx = (activeMediaIndex + 1) % items.length;
            setActiveMediaIndex(nextIdx);
            setActiveMediaPlaying(true);
            appendLocalExchange(
              text,
              `Now playing **${items[nextIdx].title}** by ${items[nextIdx].artist}.`
            );
            return;
          }
          if (musicIntent.action === "prev" && items.length > 0) {
            const prevIdx = (activeMediaIndex - 1 + items.length) % items.length;
            setActiveMediaIndex(prevIdx);
            setActiveMediaPlaying(true);
            appendLocalExchange(
              text,
              `Now playing **${items[prevIdx].title}** by ${items[prevIdx].artist}.`
            );
            return;
          }
        }

        if (musicIntent?.type === "play") {
          const ts = Date.now();
          const uMsg: ChatMessage = { id: `msg-${ts}-u`, role: "user", text, createdAt: ts };
          const aMsgId = `msg-${ts + 1}-a`;
          const aMsg: ChatMessage = {
            id: aMsgId,
            role: "assistant",
            text: `Finding **${musicIntent.query}**...`,
            createdAt: ts + 1,
            model: modelToUse,
          };
          const targetThreadId = activeThread?.id ?? `chat-${ts}`;
          if (!activeThread) {
            setThreads((prev) => [
              {
                id: targetThreadId,
                title: buildLocalChatTitle(text),
                personaId: personaToUse.id,
                model: modelToUse,
                pinned: false,
                createdAt: ts,
                updatedAt: ts,
                messages: [uMsg, aMsg],
              },
              ...prev,
            ]);
            setActiveThreadId(targetThreadId);
            setDraftPersonaId(personaToUse.id);
          } else {
            setThreads((prev) =>
              prev.map((t) =>
                t.id === targetThreadId
                  ? { ...t, updatedAt: ts, messages: [...t.messages, uMsg, aMsg] }
                  : t
              )
            );
          }

          // Pause any previously playing inline media card
          setActiveMediaPlaying(false);

          void (async () => {
            try {
              const res = await fetch(
                `/api/music-search?q=${encodeURIComponent(musicIntent.query)}`
              );
              const payload = (await res.json()) as {
                tracks?: MusicTrack[];
                youtubeSearchUrl?: string;
              };
              const found = Array.isArray(payload.tracks) ? payload.tracks : [];
              const ytUrl =
                payload.youtubeSearchUrl ||
                `https://www.youtube.com/results?search_query=${encodeURIComponent(
                  `${musicIntent.query} song`
                )}`;
              if (found.length === 0) {
                setThreads((prev) =>
                  prev.map((t) =>
                    t.id === targetThreadId
                      ? {
                          ...t,
                          messages: t.messages.map((m) =>
                            m.id === aMsgId
                              ? {
                                  ...m,
                                  text: `Couldn't find a playable preview for **${musicIntent.query}**. You can [search the full song on YouTube](${ytUrl}) inside the app window.`,
                                }
                              : m
                          ),
                        }
                      : t
                  )
                );
                return;
              }
              const top = found[0];
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === targetThreadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === aMsgId
                            ? {
                                ...m,
                                text: `Playing **${top.title}** — *${top.artist}*${
                                  top.album ? ` (${top.album})` : ""
                                } right here in chat.`,
                                media: {
                                  kind: "music",
                                  query: musicIntent.query,
                                  items: found,
                                  youtubeSearchUrl: ytUrl,
                                },
                              }
                            : m
                        ),
                      }
                    : t
                )
              );
              setActiveMediaId(aMsgId);
              setActiveMediaIndex(0);
              setActiveMediaPlaying(true);
            } catch {
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === targetThreadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === aMsgId
                            ? { ...m, error: "Could not load song preview right now." }
                            : m
                        ),
                      }
                    : t
                )
              );
            }
          })();
          return;
        }
      }

      const now = Date.now();
      const userMessage: ChatMessage = {
        id: `msg-${now}-u`,
        role: "user",
        text,
        createdAt: now,
        attachments: attachments.length > 0 ? attachments : undefined,
      };
      const assistantMessage: ChatMessage = {
        id: `msg-${now + 1}-a`,
        role: "assistant",
        text: "",
        createdAt: now + 1,
        model: modelToUse,
      };

      if (!activeThread) {
        const threadId = `chat-${now}`;
        const smartTitle = buildLocalChatTitle(text, attachments[0]?.name);

        const newThread: ChatThread = {
          id: threadId,
          title: smartTitle,
          personaId: personaToUse.id,
          model: modelToUse,
          pinned: false,
          createdAt: now,
          updatedAt: now,
          messages: [userMessage, assistantMessage],
        };

        setThreads((prev) => [newThread, ...prev]);
        setActiveThreadId(threadId);
        if (overrideSearch !== undefined) setUseSearch(overrideSearch);
        setDraftPersonaId(personaToUse.id);

        void streamAssistantReply(
          threadId,
          assistantMessage.id,
          [userMessage],
          modelToUse,
          personaToUse,
          searchToUse
        );
      } else {
        const nextHistory = [...activeThread.messages, userMessage];
        setThreads((prev) =>
          prev.map((t) =>
            t.id === activeThread.id
              ? {
                  ...t,
                  updatedAt: now,
                  messages: [...nextHistory, assistantMessage],
                }
              : t
          )
        );

        void streamAssistantReply(
          activeThread.id,
          assistantMessage.id,
          nextHistory,
          activeThread.model,
          personaToUse,
          searchToUse
        );
      }
    },
    [
      isOnline,
      activePersonaId,
      allPersonas,
      useSearch,
      activeModel,
      activeThread,
      streamAssistantReply,
      activeMediaId,
      activeMediaIndex,
      activeMediaPlaying,
    ]
  );

  const handleRegenerateLast = useCallback(() => {
    if (!activeThread || isGenerating || !isOnline) return;
    const msgs = activeThread.messages;
    if (msgs.length === 0) return;

    const last = msgs[msgs.length - 1];
    const historyWithoutLast = last.role === "assistant" ? msgs.slice(0, -1) : msgs;
    if (historyWithoutLast.length === 0) return;

    const newAssistantId = `msg-${Date.now()}-a`;
    const newAssistant: ChatMessage = {
      id: newAssistantId,
      role: "assistant",
      text: "",
      createdAt: Date.now(),
      model: activeThread.model,
    };

    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              updatedAt: Date.now(),
              messages: [...historyWithoutLast, newAssistant],
            }
          : t
      )
    );

    void streamAssistantReply(
      activeThread.id,
      newAssistantId,
      historyWithoutLast,
      activeThread.model,
      activePersona,
      useSearch
    );
  }, [activeThread, isGenerating, isOnline, streamAssistantReply, activePersona, useSearch]);

  const handleEditMessage = useCallback(
    (messageId: string, newText: string) => {
      if (!activeThread || !isOnline) return;
      const targetIdx = activeThread.messages.findIndex(
        (m) => m.id === messageId && m.role === "user"
      );
      if (targetIdx === -1) return;

      abortControllerRef.current?.abort();
      setIsGenerating(false);

      const originalMsg = activeThread.messages[targetIdx];
      const trimmed = newText.trim();
      const hasAttachments = Boolean(
        originalMsg.attachments && originalMsg.attachments.length > 0
      );
      if (!trimmed && !hasAttachments) return;

      const updatedUserMsg: ChatMessage = {
        ...originalMsg,
        text: trimmed,
        createdAt: Date.now(),
      };
      const priorMessages = activeThread.messages.slice(0, targetIdx);
      const nextHistory = [...priorMessages, updatedUserMsg];
      const threadId = activeThread.id;
      const modelToUse = activeThread.model;
      const assistantMsgId = `msg-${Date.now() + 1}-a`;
      const updatedTitle =
        targetIdx === 0
          ? buildLocalChatTitle(trimmed, originalMsg.attachments?.[0]?.name)
          : activeThread.title;

      // Stop any active inline player that belonged to a truncated turn
      if (
        activeMediaId &&
        activeThread.messages.slice(targetIdx).some((m) => m.id === activeMediaId)
      ) {
        setActiveMediaPlaying(false);
        setActiveMediaId(null);
        setActiveMediaIndex(0);
      }

      if (!hasAttachments && trimmed) {
        const videoIntent = detectVideoIntent(trimmed, false);
        if (videoIntent?.type === "play_video") {
          const placeholder: ChatMessage = {
            id: assistantMsgId,
            role: "assistant",
            text: `Finding video for **${videoIntent.query}**...`,
            createdAt: Date.now() + 1,
            model: modelToUse,
          };
          setThreads((prev) =>
            prev.map((t) =>
              t.id === threadId
                ? { ...t, title: updatedTitle, updatedAt: Date.now(), messages: [...nextHistory, placeholder] }
                : t
            )
          );
          setActiveMediaPlaying(false);

          void (async () => {
            try {
              const res = await fetch(
                `/api/video-search?q=${encodeURIComponent(videoIntent.query)}`
              );
              const payload = (await res.json()) as {
                videos?: VideoTrack[];
                youtubeSearchUrl?: string;
              };
              const found = Array.isArray(payload.videos) ? payload.videos : [];
              const ytUrl =
                payload.youtubeSearchUrl ||
                `https://www.youtube.com/results?search_query=${encodeURIComponent(videoIntent.query)}`;
              if (found.length === 0) {
                setThreads((prev) =>
                  prev.map((t) =>
                    t.id === threadId
                      ? {
                          ...t,
                          messages: t.messages.map((m) =>
                            m.id === assistantMsgId
                              ? {
                                  ...m,
                                  text: `Couldn't find an inline video preview for **${videoIntent.query}**. You can [open full results on YouTube](${ytUrl}) inside the app window.`,
                                }
                              : m
                          ),
                        }
                      : t
                  )
                );
                return;
              }
              const top = found[0];
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === threadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === assistantMsgId
                            ? {
                                ...m,
                                text: `Playing **${top.title}** — *${top.artist}*${
                                  top.album ? ` (${top.album})` : ""
                                } right here in chat.`,
                                media: {
                                  kind: "video",
                                  query: videoIntent.query,
                                  items: found,
                                  youtubeSearchUrl: ytUrl,
                                },
                              }
                            : m
                        ),
                      }
                    : t
                )
              );
              setActiveMediaId(assistantMsgId);
              setActiveMediaIndex(0);
              setActiveMediaPlaying(true);
            } catch {
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === threadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === assistantMsgId
                            ? { ...m, error: "Could not load video preview right now." }
                            : m
                        ),
                      }
                    : t
                )
              );
            }
          })();
          return;
        }

        const musicIntent = detectMusicIntent(trimmed, false);
        if (musicIntent?.type === "play") {
          const placeholder: ChatMessage = {
            id: assistantMsgId,
            role: "assistant",
            text: `Finding **${musicIntent.query}**...`,
            createdAt: Date.now() + 1,
            model: modelToUse,
          };
          setThreads((prev) =>
            prev.map((t) =>
              t.id === threadId
                ? { ...t, title: updatedTitle, updatedAt: Date.now(), messages: [...nextHistory, placeholder] }
                : t
            )
          );
          setActiveMediaPlaying(false);

          void (async () => {
            try {
              const res = await fetch(
                `/api/music-search?q=${encodeURIComponent(musicIntent.query)}`
              );
              const payload = (await res.json()) as {
                tracks?: MusicTrack[];
                youtubeSearchUrl?: string;
              };
              const found = Array.isArray(payload.tracks) ? payload.tracks : [];
              const ytUrl =
                payload.youtubeSearchUrl ||
                `https://www.youtube.com/results?search_query=${encodeURIComponent(
                  `${musicIntent.query} song`
                )}`;
              if (found.length === 0) {
                setThreads((prev) =>
                  prev.map((t) =>
                    t.id === threadId
                      ? {
                          ...t,
                          messages: t.messages.map((m) =>
                            m.id === assistantMsgId
                              ? {
                                  ...m,
                                  text: `Couldn't find a playable preview for **${musicIntent.query}**. You can [search the full song on YouTube](${ytUrl}) inside the app window.`,
                                }
                              : m
                          ),
                        }
                      : t
                  )
                );
                return;
              }
              const top = found[0];
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === threadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === assistantMsgId
                            ? {
                                ...m,
                                text: `Playing **${top.title}** — *${top.artist}*${
                                  top.album ? ` (${top.album})` : ""
                                } right here in chat.`,
                                media: {
                                  kind: "music",
                                  query: musicIntent.query,
                                  items: found,
                                  youtubeSearchUrl: ytUrl,
                                },
                              }
                            : m
                        ),
                      }
                    : t
                )
              );
              setActiveMediaId(assistantMsgId);
              setActiveMediaIndex(0);
              setActiveMediaPlaying(true);
            } catch {
              setThreads((prev) =>
                prev.map((t) =>
                  t.id === threadId
                    ? {
                        ...t,
                        messages: t.messages.map((m) =>
                          m.id === assistantMsgId
                            ? { ...m, error: "Could not load song preview right now." }
                            : m
                        ),
                      }
                    : t
                )
              );
            }
          })();
          return;
        }
      }

      const newAssistant: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        text: "",
        createdAt: Date.now() + 1,
        model: modelToUse,
      };

      setThreads((prev) =>
        prev.map((t) =>
          t.id === threadId
            ? {
                ...t,
                title: updatedTitle,
                updatedAt: Date.now(),
                messages: [...nextHistory, newAssistant],
              }
            : t
        )
      );

      void streamAssistantReply(
        threadId,
        assistantMsgId,
        nextHistory,
        modelToUse,
        activePersona,
        useSearch
      );
    },
    [activeThread, isOnline, activeMediaId, activePersona, useSearch, streamAssistantReply]
  );

  const handleStopGenerating = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsGenerating(false);
  }, []);

  const handleSelectPersona = useCallback(
    (personaId: string) => {
      if (activeThread) {
        setThreads((prev) =>
          prev.map((t) => (t.id === activeThread.id ? { ...t, personaId } : t))
        );
      } else {
        setDraftPersonaId(personaId);
      }
    },
    [activeThread]
  );

  const handleChangeModel = useCallback(
    (model: ModelId) => {
      if (activeThread) {
        setThreads((prev) =>
          prev.map((t) => (t.id === activeThread.id ? { ...t, model } : t))
        );
      } else {
        setDraftModel(model);
      }
    },
    [activeThread]
  );

  const handleExportThread = useCallback(
    (id: string) => {
      const target = threads.find((t) => t.id === id);
      if (!target) return;
      const md = [
        `# ${target.title}`,
        `_Exported from Rk Ai · Designed and Developed by [Ricky Khatri](https://rickykhatri.github.io/ricky-khatri-cv/)_`,
        "",
        ...target.messages.flatMap((m) => [
          `## ${m.role === "user" ? "You" : "Rk Ai"}`,
          m.text || m.error || "",
          "",
        ]),
      ].join("\n");
      const safeName =
        target.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "rk-ai-chat";
      downloadFile(`${safeName}.md`, md, "text/markdown;charset=utf-8");
    },
    [threads]
  );

  const handleExportThreadPDF = useCallback(
    (id: string) => {
      const target = threads.find((t) => t.id === id);
      if (!target) return;
      exportThreadToPDF(target);
    },
    [threads]
  );

  return (
    <InAppBrowserProvider onSendToChat={(prompt) => handleSendMessage(prompt, [])}>
      <div
        ref={shellRef}
        className="rk-app-shell bg-canvas text-ink transition-colors duration-200"
      >
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        threads={threads}
        activeThreadId={activeThreadId}
        personas={allPersonas}
        onSelectThread={(id) => {
          abortControllerRef.current?.abort();
          setIsGenerating(false);
          setActiveThreadId(id);
        }}
        onNewChat={handleNewChat}
        onDeleteThread={(id) => {
          setThreads((prev) => prev.filter((t) => t.id !== id));
          if (activeThreadId === id) setActiveThreadId(null);
        }}
        onTogglePin={(id) =>
          setThreads((prev) =>
            prev.map((t) => (t.id === id ? { ...t, pinned: !t.pinned } : t))
          )
        }
        onRenameThread={(id, title) =>
          setThreads((prev) =>
            prev.map((t) => (t.id === id ? { ...t, title } : t))
          )
        }
        onExportThread={handleExportThread}
        onExportThreadPDF={handleExportThreadPDF}
        onShareThread={(id) => {
          const target = threads.find((t) => t.id === id);
          if (target) {
            setSharePayload({ kind: "thread", thread: target });
          }
        }}
        onOpenAssistants={() => setAssistantsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenStudio={handleOpenStudio}
        onOpenFiles={handleOpenFiles}
        onOpenGoogleSearch={() => {
          setGoogleSearchQuery("");
          setGoogleSearchOpen(true);
        }}
        onOpenEventsAlarms={handleOpenEventsAlarms}
        onOpenBooking={(tab) => {
          setBookingPrefill(tab ? { tab } : null);
          setBookingOpen(true);
        }}
        onOpenTour={() => {
          setTourLaunchedOnInstall(false);
          setTourOpen(true);
        }}
        activeAlarmCount={activeAlarmCount}
      />

      <ChatViewport
        thread={activeThread}
        activePersona={activePersona}
        personas={allPersonas}
        activeModel={activeModel}
        useSearch={useSearch}
        useMcp={useMcp}
        isGenerating={isGenerating}
        streamStatus={streamStatus}
        isOnline={isOnline}
        onOpenSidebar={() => setSidebarOpen(true)}
        onNewChat={handleNewChat}
        onSelectPersona={handleSelectPersona}
        onChangeModel={handleChangeModel}
        onToggleSearch={() => setUseSearch((v) => !v)}
        onToggleMcp={() => {
          setUseMcp((prev) => {
            const next = !prev;
            setSettings((s) => ({ ...s, useMcpByDefault: next }));
            return next;
          });
        }}
        onSendMessage={handleSendMessage}
        onStopGenerating={handleStopGenerating}
        onRegenerateLast={handleRegenerateLast}
        onEditMessage={handleEditMessage}
        onExportCurrent={() => {
          if (activeThread) handleExportThread(activeThread.id);
        }}
        onShare={(payload) => setSharePayload(payload)}
        onOpenStudio={handleOpenStudio}
        onOpenFiles={handleOpenFiles}
        onOpenGoogleSearch={(initialQuery) => {
          setGoogleSearchQuery(initialQuery || "");
          setGoogleSearchOpen(true);
        }}
        onOpenEventsAlarms={handleOpenEventsAlarms}
        onOpenBooking={(prefill) => {
          setBookingPrefill(prefill ?? null);
          setBookingOpen(true);
        }}
        onOpenDeepResearch={(topic) => {
          setDeepResearchTopic(topic || "");
          setDeepResearchOpen(true);
        }}
        onOpenTour={() => {
          setTourLaunchedOnInstall(false);
          setTourOpen(true);
        }}
        activeAlarmCount={activeAlarmCount}
        activeMediaId={activeMediaId}
        activeMediaIndex={activeMediaIndex}
        activeMediaPlaying={activeMediaPlaying}
        onActivateMedia={(msgId, idx, play) => {
          setActiveMediaId(msgId);
          setActiveMediaIndex(idx);
          setActiveMediaPlaying(play);
        }}
        onToggleMediaPlay={(msgId, play) => {
          if (activeMediaId !== msgId) setActiveMediaId(msgId);
          setActiveMediaPlaying(play);
        }}
        onSelectMediaIndex={(msgId, idx) => {
          if (activeMediaId !== msgId) setActiveMediaId(msgId);
          setActiveMediaIndex(idx);
        }}
      />

      <OfflineIndicator />

      <AssistantsModal
        isOpen={assistantsOpen}
        onClose={() => setAssistantsOpen(false)}
        personas={allPersonas}
        activePersonaId={activePersonaId}
        onSelectPersona={handleSelectPersona}
        onAddCustomPersona={(persona) => {
          const created: AssistantPersona = {
            ...persona,
            id: `custom-${Date.now()}`,
            isCustom: true,
          };
          setCustomPersonas((prev) => [...prev, created]);
          handleSelectPersona(created.id);
        }}
        onDeleteCustomPersona={(id) => {
          setCustomPersonas((prev) => prev.filter((p) => p.id !== id));
          if (activePersonaId === id) {
            handleSelectPersona("general");
          }
        }}
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={(next) => {
          setSettings((prev) => ({ ...prev, ...next }));
          if (typeof next.useMcpByDefault === "boolean") {
            setUseMcp(next.useMcpByDefault);
          }
        }}
        onExportAll={() =>
          downloadFile(
            `rk-ai-backup-${new Date().toISOString().slice(0, 10)}.json`,
            JSON.stringify({ app: "Rk Ai", threads, customPersonas }, null, 2),
            "application/json"
          )
        }
        onClearAllChats={() => {
          setThreads([]);
          setActiveThreadId(null);
        }}
        onOpenTour={() => {
          setTourLaunchedOnInstall(false);
          setTourOpen(true);
        }}
        totalChats={threads.length}
      />

      <MediaStudioModal
        isOpen={studioOpen}
        onClose={() => setStudioOpen(false)}
        activeThread={activeThread}
        initialTab={studioTab}
        initialPrompt={studioPrompt}
        onShare={(payload) => setSharePayload(payload)}
      />

      <FileWorkspaceModal
        isOpen={filesOpen}
        onClose={() => setFilesOpen(false)}
        initialTab={filesTab}
        initialFormat={filesFormat}
        activeThread={activeThread}
        onAttachAndExplain={(prompt, atts) => handleSendMessage(prompt, atts)}
        onShare={(payload) => setSharePayload(payload)}
      />

      <GoogleSearchModal
        isOpen={googleSearchOpen}
        onClose={() => setGoogleSearchOpen(false)}
        initialQuery={googleSearchQuery}
        onSendToChat={(prompt) => {
          handleSendMessage(prompt, []);
        }}
      />

      <EventsAlarmsModal
        isOpen={eventsAlarmsOpen}
        initialTab={eventsAlarmsTab}
        onClose={() => setEventsAlarmsOpen(false)}
        alarms={alarms}
        onCreateAlarm={handleCreateAlarm}
        onToggleAlarm={handleToggleAlarm}
        onDeleteAlarm={handleDeleteAlarm}
      />

      <BookingModal
        isOpen={bookingOpen}
        onClose={() => setBookingOpen(false)}
        prefill={bookingPrefill}
        onCreateAlarm={handleCreateAlarm}
        onSendToChat={(prompt) => handleSendMessage(prompt, [])}
      />

      <DeepResearchModal
        isOpen={deepResearchOpen}
        onClose={() => setDeepResearchOpen(false)}
        initialTopic={deepResearchTopic}
        onSendToChat={(prompt) => handleSendMessage(prompt, [])}
        onShare={(payload) => setSharePayload(payload)}
      />

      <AlarmRingingOverlay
        alarm={ringingAlarm}
        onSnooze={handleSnoozeAlarm}
        onDismiss={handleDismissAlarm}
      />

      <ShareModal
        payload={sharePayload}
        onClose={() => setSharePayload(null)}
      />

      <AppTourModal
        isOpen={tourOpen}
        onClose={() => setTourOpen(false)}
        launchedOnInstall={tourLaunchedOnInstall}
        onOpenGoogleSearch={() => {
          setGoogleSearchQuery("");
          setGoogleSearchOpen(true);
        }}
        onOpenDeepResearch={() => {
          setDeepResearchTopic("");
          setDeepResearchOpen(true);
        }}
        onOpenFiles={() => handleOpenFiles("create", "xlsx")}
        onOpenStudio={() => handleOpenStudio()}
        onOpenEventsAlarms={() => handleOpenEventsAlarms("alarms")}
      />
      </div>
    </InAppBrowserProvider>
  );
}
