import type { AlarmItem } from "../types/chat";

const ALARM_IDB_NAME = "rk_ai_alarms_db";
const ALARM_IDB_VERSION = 1;
const ALARM_IDB_STORE = "kv";
const ALARM_IDB_KEY = "alarms";

// Catch up missed alarms for up to 12 hours if browser throttled or paused JS timers
const MISSED_WINDOW_MS = 12 * 60 * 60_000;

export function formatLocalDayKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Computes the scheduled epoch timestamp for an alarm on a given local calendar day,
 * or returns null if the alarm's time/date is invalid or does not match that day.
 */
export function getScheduledEpochForDay(alarm: AlarmItem, refDate: Date): number | null {
  const [hh, mm] = alarm.time.split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;

  const target = new Date(refDate);
  if (!alarm.repeatDaily) {
    const dateStr = alarm.date || formatLocalDayKey(new Date(alarm.createdAt));
    const [y, m, d] = dateStr.split("-").map(Number);
    if (!y || !m || !d) return null;
    target.setFullYear(y, m - 1, d);
  }
  target.setHours(hh, mm, 0, 0);
  return target.getTime();
}

/**
 * Computes the next upcoming fire timestamp (epoch ms) for scheduling triggers/timeouts.
 */
export function getNextFireTimeMs(alarm: AlarmItem, nowMs: number = Date.now()): number | null {
  if (!alarm.enabled) return null;
  if (typeof alarm.snoozedUntil === "number") {
    return alarm.snoozedUntil;
  }

  const now = new Date(nowMs);
  const todayScheduled = getScheduledEpochForDay(alarm, now);
  if (todayScheduled === null) return null;

  const todayStamp = `${formatLocalDayKey(now)} ${alarm.time}`;
  if (!alarm.repeatDaily) {
    if (alarm.lastTriggeredKey === todayStamp) return null;
    return todayScheduled;
  }

  // Daily repeating alarm
  if (todayScheduled >= nowMs - 60_000 && alarm.lastTriggeredKey !== todayStamp) {
    return todayScheduled;
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return getScheduledEpochForDay(alarm, tomorrow);
}

export interface AlarmEvaluationResult {
  nextAlarms: AlarmItem[];
  triggered: AlarmItem[];
  changed: boolean;
}

/**
 * Evaluates all alarms against `nowMs`, supporting both exact-minute triggers and
 * catch-up triggers when browser background throttling delayed timer execution.
 */
export function evaluateDueAlarms(
  alarms: AlarmItem[],
  nowMs: number = Date.now()
): AlarmEvaluationResult {
  const now = new Date(nowMs);
  const todayKey = formatLocalDayKey(now);
  let changed = false;
  const triggered: AlarmItem[] = [];

  const nextAlarms = alarms.map((alarm) => {
    if (!alarm.enabled) return alarm;

    // 1. Check snooze deadline first
    if (typeof alarm.snoozedUntil === "number") {
      if (nowMs >= alarm.snoozedUntil) {
        const snoozeStamp = `snooze-${alarm.snoozedUntil}`;
        if (alarm.lastTriggeredKey !== snoozeStamp) {
          const scheduledMs = getScheduledEpochForDay(alarm, now);
          const scheduledDayKey =
            scheduledMs !== null ? formatLocalDayKey(new Date(scheduledMs)) : todayKey;
          const withinCatchUp =
            scheduledMs !== null &&
            nowMs >= scheduledMs &&
            nowMs - scheduledMs <= MISSED_WINDOW_MS;
          changed = true;
          const updated: AlarmItem = {
            ...alarm,
            snoozedUntil: undefined,
            lastTriggeredKey: withinCatchUp
              ? `${scheduledDayKey} ${alarm.time}`
              : snoozeStamp,
          };
          triggered.push(updated);
          return updated;
        }
      }
      return alarm;
    }

    // 2. Check scheduled time (exact or missed within catch-up window)
    const scheduledMs = getScheduledEpochForDay(alarm, now);
    if (scheduledMs === null) return alarm;

    const scheduledDayKey = formatLocalDayKey(new Date(scheduledMs));
    const expectedStamp = `${scheduledDayKey} ${alarm.time}`;

    // Skip if already fired for this occurrence
    if (alarm.lastTriggeredKey === expectedStamp) {
      return alarm;
    }

    // Don't retroactively fire an alarm created AFTER today's scheduled time had already passed
    if (scheduledMs < alarm.createdAt - 60_000) {
      return alarm;
    }

    // For daily alarms, make sure scheduledMs is for today
    if (alarm.repeatDaily && scheduledDayKey !== todayKey) {
      return alarm;
    }

    const delta = nowMs - scheduledMs;
    if (delta >= 0 && delta <= MISSED_WINDOW_MS) {
      changed = true;
      const updated: AlarmItem = {
        ...alarm,
        snoozedUntil: undefined,
        lastTriggeredKey: expectedStamp,
      };
      triggered.push(updated);
      return updated;
    }

    return alarm;
  });

  return { nextAlarms, triggered, changed };
}

function openAlarmsIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(ALARM_IDB_NAME, ALARM_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(ALARM_IDB_STORE)) {
          db.createObjectStore(ALARM_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveAlarmsToIdb(alarms: AlarmItem[]): Promise<void> {
  const db = await openAlarmsIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(ALARM_IDB_STORE, "readwrite");
      tx.objectStore(ALARM_IDB_STORE).put(alarms, ALARM_IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadAlarmsFromIdb(): Promise<AlarmItem[] | null> {
  const db = await openAlarmsIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ALARM_IDB_STORE, "readonly");
      const req = tx.objectStore(ALARM_IDB_STORE).get(ALARM_IDB_KEY);
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? (req.result as AlarmItem[]) : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function showAlarmSystemNotification(alarm: AlarmItem): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const title = `Rk Ai Alarm · ${alarm.time}`;
  const options: NotificationOptions & {
    renotify?: boolean;
    vibrate?: number[];
    actions?: Array<{ action: string; title: string }>;
  } = {
    body: alarm.label || "Scheduled live alarm is ringing.",
    icon: "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    tag: `rk-alarm-${alarm.id}`,
    renotify: true,
    requireInteraction: true,
    vibrate: [300, 150, 300, 150, 400],
    data: { alarmId: alarm.id, alarm },
    actions: [
      { action: "snooze", title: "Snooze 5m" },
      { action: "dismiss", title: "Dismiss" },
    ],
  };

  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === "function") {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // fallback below
  }

  try {
    new Notification(title, {
      body: options.body,
      icon: options.icon,
      tag: options.tag,
      requireInteraction: true,
    });
    return true;
  } catch {
    return false;
  }
}

export async function sendTestAlarmNotification(): Promise<boolean> {
  return showAlarmSystemNotification({
    id: `test-${Date.now()}`,
    label: "Background notifications are working! Alarms will appear even when Rk Ai is minimized.",
    time: new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }),
    repeatDaily: false,
    enabled: true,
    tone: "chime",
    createdAt: Date.now(),
  });
}

export async function syncAlarmsWithServiceWorker(alarms: AlarmItem[]): Promise<void> {
  await saveAlarmsToIdb(alarms);

  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

  try {
    const reg = await navigator.serviceWorker.ready;
    const payload = { type: "SYNC_ALARMS", alarms };
    reg.active?.postMessage(payload);
    navigator.serviceWorker.controller?.postMessage(payload);

    // Schedule OS-level TimestampTrigger notifications if supported (Chromium experimental feature)
    const win = window as unknown as {
      TimestampTrigger?: new (timestamp: number) => unknown;
    };
    if (
      typeof Notification !== "undefined" &&
      Notification.permission === "granted" &&
      "showTrigger" in Notification.prototype &&
      typeof win.TimestampTrigger === "function"
    ) {
      const existing = await reg
        .getNotifications({ includeTriggered: false } as GetNotificationOptions)
        .catch(() => []);
      for (const notif of existing) {
        if (notif.tag?.startsWith("rk-scheduled-alarm-")) {
          notif.close();
        }
      }

      const nowMs = Date.now();
      for (const alarm of alarms) {
        const fireAt = getNextFireTimeMs(alarm, nowMs);
        if (fireAt && fireAt > nowMs + 1000) {
          await reg
            .showNotification(`Rk Ai Alarm · ${alarm.time}`, {
              body: alarm.label || "Scheduled live alarm is ringing.",
              icon: "/pwa-192x192.png",
              badge: "/pwa-192x192.png",
              tag: `rk-scheduled-alarm-${alarm.id}`,
              requireInteraction: true,
              data: { alarmId: alarm.id, alarm },
              showTrigger: new win.TimestampTrigger(fireAt),
              actions: [
                { action: "snooze", title: "Snooze 5m" },
                { action: "dismiss", title: "Dismiss" },
              ],
            } as NotificationOptions)
            .catch(() => {});
        }
      }
    }

    // Register Periodic Background Sync (when installed PWA supports it)
    const periodicReg = reg as ServiceWorkerRegistration & {
      periodicSync?: {
        register: (tag: string, options?: { minInterval: number }) => Promise<void>;
      };
    };
    if (periodicReg.periodicSync && alarms.some((a) => a.enabled)) {
      await periodicReg.periodicSync
        .register("rk-alarm-check", { minInterval: 60 * 1000 })
        .catch(() => {});
    }
  } catch {
    // ignore SW sync errors
  }
}

/**
 * Runs an unthrottled Web Worker tick loop (plus visibility/focus hooks) so
 * backgrounded or minimized tabs don't miss minute boundaries.
 */
export function startBackgroundAlarmTicker(onTick: () => void): () => void {
  let worker: Worker | null = null;
  let workerUrl: string | null = null;

  if (typeof Worker !== "undefined" && typeof Blob !== "undefined") {
    try {
      const code = `
        let timer = setInterval(() => postMessage("tick"), 2000);
        self.onmessage = (e) => {
          if (e.data === "stop") { clearInterval(timer); }
        };
      `;
      const blob = new Blob([code], { type: "application/javascript" });
      workerUrl = URL.createObjectURL(blob);
      worker = new Worker(workerUrl);
      worker.onmessage = () => onTick();
    } catch {
      worker = null;
    }
  }

  const fallbackInterval = window.setInterval(onTick, 2000);
  const onVisibleOrFocus = () => {
    onTick();
  };

  document.addEventListener("visibilitychange", onVisibleOrFocus);
  window.addEventListener("focus", onVisibleOrFocus);

  return () => {
    if (worker) {
      try {
        worker.postMessage("stop");
        worker.terminate();
      } catch {
        // ignore
      }
    }
    if (workerUrl) {
      URL.revokeObjectURL(workerUrl);
    }
    window.clearInterval(fallbackInterval);
    document.removeEventListener("visibilitychange", onVisibleOrFocus);
    window.removeEventListener("focus", onVisibleOrFocus);
  };
}
