import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { clientsClaim } from "workbox-core";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { ExpirationPlugin } from "workbox-expiration";

const SHARE_CACHE_NAME = "rk-ai-share-target-v1";
const ALARM_IDB_NAME = "rk_ai_alarms_db";
const ALARM_IDB_VERSION = 1;
const ALARM_IDB_STORE = "kv";
const ALARM_IDB_KEY = "alarms";
const MISSED_WINDOW_MS = 12 * 60 * 60 * 1000;

let nextAlarmTimeoutId = null;
let lastFetchCheckMs = 0;

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();

// Precache Vite build assets
precacheAndRoute(self.__WB_MANIFEST || []);

// Production SPA navigation fallback (excluding API and share-target routes)
if (import.meta.env.PROD) {
  registerRoute(
    new NavigationRoute(createHandlerBoundToURL("/index.html"), {
      denylist: [/^\/api\//, /^\/share-target/, /^\/ads\.txt$/, /^\/robots\.txt$/, /^\/sitemap\.xml$/],
    })
  );
}

// Runtime caching for Google Fonts
registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: "google-fonts-cache",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: "gstatic-fonts-cache",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  })
);

/* -------------------------------------------------------------------------- */
/* Background Alarm Storage & Delivery inside Service Worker                  */
/* -------------------------------------------------------------------------- */

function formatDayKey(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getScheduledMsForDay(alarm, refDate) {
  if (!alarm || typeof alarm.time !== "string") return null;
  const parts = alarm.time.split(":").map(Number);
  const hh = parts[0];
  const mm = parts[1];
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null;

  const target = new Date(refDate.getTime());
  if (!alarm.repeatDaily) {
    const dateStr = alarm.date || formatDayKey(new Date(alarm.createdAt || Date.now()));
    const dParts = dateStr.split("-").map(Number);
    if (!dParts[0] || !dParts[1] || !dParts[2]) return null;
    target.setFullYear(dParts[0], dParts[1] - 1, dParts[2]);
  }
  target.setHours(hh, mm, 0, 0);
  return target.getTime();
}

function getNextAlarmDelayMs(alarms, nowMs) {
  let minDelay = null;
  const now = new Date(nowMs);
  for (const alarm of alarms) {
    if (!alarm || !alarm.enabled) continue;
    let fireAt = null;
    if (typeof alarm.snoozedUntil === "number") {
      fireAt = alarm.snoozedUntil;
    } else {
      const todayMs = getScheduledMsForDay(alarm, now);
      if (todayMs === null) continue;
      const todayStamp = `${formatDayKey(now)} ${alarm.time}`;
      if (!alarm.repeatDaily) {
        if (alarm.lastTriggeredKey !== todayStamp && todayMs >= nowMs - MISSED_WINDOW_MS) {
          fireAt = todayMs;
        }
      } else if (todayMs >= nowMs - 60000 && alarm.lastTriggeredKey !== todayStamp) {
        fireAt = todayMs;
      } else {
        const tomorrow = new Date(nowMs);
        tomorrow.setDate(tomorrow.getDate() + 1);
        fireAt = getScheduledMsForDay(alarm, tomorrow);
      }
    }
    if (fireAt !== null) {
      const delay = Math.max(250, fireAt - nowMs);
      if (minDelay === null || delay < minDelay) {
        minDelay = delay;
      }
    }
  }
  return minDelay;
}

function openAlarmsIdb() {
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

async function readAlarmsIdb() {
  const db = await openAlarmsIdb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ALARM_IDB_STORE, "readonly");
      const req = tx.objectStore(ALARM_IDB_STORE).get(ALARM_IDB_KEY);
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function writeAlarmsIdb(alarms) {
  const db = await openAlarmsIdb();
  if (!db) return;
  await new Promise((resolve) => {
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

async function broadcastToClients(message) {
  try {
    const windowClients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of windowClients) {
      client.postMessage(message);
    }
    return windowClients;
  } catch {
    return [];
  }
}

async function checkAndNotifyAlarmsInSw() {
  const alarms = await readAlarmsIdb();
  if (!Array.isArray(alarms) || alarms.length === 0) return;

  const nowMs = Date.now();
  const now = new Date(nowMs);
  const todayKey = formatDayKey(now);
  let changed = false;
  const dueAlarms = [];

  const updated = alarms.map((alarm) => {
    if (!alarm || !alarm.enabled) return alarm;

    if (typeof alarm.snoozedUntil === "number") {
      if (nowMs >= alarm.snoozedUntil) {
        const snoozeStamp = `snooze-${alarm.snoozedUntil}`;
        if (alarm.lastTriggeredKey !== snoozeStamp) {
          const scheduledMsForSnooze = getScheduledMsForDay(alarm, now);
          const scheduledDayForSnooze =
            scheduledMsForSnooze !== null
              ? formatDayKey(new Date(scheduledMsForSnooze))
              : todayKey;
          const withinCatchUp =
            scheduledMsForSnooze !== null &&
            nowMs >= scheduledMsForSnooze &&
            nowMs - scheduledMsForSnooze <= MISSED_WINDOW_MS;
          changed = true;
          const next = {
            ...alarm,
            snoozedUntil: undefined,
            lastTriggeredKey: withinCatchUp
              ? `${scheduledDayForSnooze} ${alarm.time}`
              : snoozeStamp,
          };
          dueAlarms.push(next);
          return next;
        }
      }
      return alarm;
    }

    const scheduledMs = getScheduledMsForDay(alarm, now);
    if (scheduledMs === null) return alarm;

    const scheduledDayKey = formatDayKey(new Date(scheduledMs));
    const expectedStamp = `${scheduledDayKey} ${alarm.time}`;
    if (alarm.lastTriggeredKey === expectedStamp) return alarm;
    if (scheduledMs < (alarm.createdAt || 0) - 60000) return alarm;
    if (alarm.repeatDaily && scheduledDayKey !== todayKey) return alarm;

    const delta = nowMs - scheduledMs;
    if (delta >= 0 && delta <= MISSED_WINDOW_MS) {
      changed = true;
      const next = {
        ...alarm,
        snoozedUntil: undefined,
        lastTriggeredKey: expectedStamp,
      };
      dueAlarms.push(next);
      return next;
    }

    return alarm;
  });

  if (changed) {
    await writeAlarmsIdb(updated);
    const windowClients = await broadcastToClients({
      type: "ALARMS_UPDATED_IN_SW",
      alarms: updated,
      triggered: dueAlarms,
    });

    const hasFocusedClient = windowClients.some((c) => c.focused || c.visibilityState === "visible");

    // Show OS notification if app is not actively focused (or if permission granted)
    if (!hasFocusedClient && self.Notification && self.Notification.permission === "granted") {
      for (const alarm of dueAlarms) {
        await self.registration
          .showNotification(`Rk Ai Alarm · ${alarm.time}`, {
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
          })
          .catch(() => {});
      }
    }
  }

  scheduleNextSwAlarmCheck(updated);
}

function scheduleNextSwAlarmCheck(alarms) {
  if (nextAlarmTimeoutId) {
    clearTimeout(nextAlarmTimeoutId);
    nextAlarmTimeoutId = null;
  }
  const delay = getNextAlarmDelayMs(alarms, Date.now());
  // Service worker timers cap reasonably at 10 minutes per hop to avoid overflow
  if (delay !== null && delay <= 10 * 60 * 1000) {
    nextAlarmTimeoutId = setTimeout(() => {
      void checkAndNotifyAlarmsInSw();
    }, delay);
  }
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const alarms = await readAlarmsIdb();
      scheduleNextSwAlarmCheck(alarms);
      await checkAndNotifyAlarmsInSw();
    })()
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "SYNC_ALARMS" && Array.isArray(data.alarms)) {
    event.waitUntil(
      (async () => {
        await writeAlarmsIdb(data.alarms);
        scheduleNextSwAlarmCheck(data.alarms);
      })()
    );
  } else if (data.type === "CHECK_ALARMS_NOW") {
    event.waitUntil(checkAndNotifyAlarmsInSw());
  }
});

self.addEventListener("periodicsync", (event) => {
  if (event.tag === "rk-alarm-check") {
    event.waitUntil(checkAndNotifyAlarmsInSw());
  }
});

self.addEventListener("notificationclick", (event) => {
  const notif = event.notification;
  const action = event.action;
  const data = notif.data || {};
  const alarmId = data.alarmId;
  notif.close();

  event.waitUntil(
    (async () => {
      if (alarmId && (action === "snooze" || action === "dismiss")) {
        const alarms = await readAlarmsIdb();
        const nextAlarms = alarms.map((a) => {
          if (a.id !== alarmId) return a;
          if (action === "snooze") {
            return {
              ...a,
              enabled: true,
              snoozedUntil: Date.now() + 5 * 60 * 1000,
            };
          }
          return {
            ...a,
            snoozedUntil: undefined,
            enabled: a.repeatDaily ? true : false,
          };
        });
        await writeAlarmsIdb(nextAlarms);
        scheduleNextSwAlarmCheck(nextAlarms);
        await broadcastToClients({
          type: "ALARM_ACTION",
          action,
          alarmId,
          alarms: nextAlarms,
        });
        return;
      }

      // Clicking notification body opens/focuses Rk Ai directly on Alarms
      const windowClients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        if ("focus" in client) {
          await client.focus();
          client.postMessage({ type: "OPEN_ALARMS_MODAL", alarmId });
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow("/?alarms=1");
      }
    })()
  );
});

// Intercept OS Share App Tray POST payloads (/share-target)
self.addEventListener("fetch", (event) => {
  const nowMs = Date.now();
  if (nowMs - lastFetchCheckMs > 15000) {
    lastFetchCheckMs = nowMs;
    event.waitUntil(checkAndNotifyAlarmsInSw().catch(() => {}));
  }

  const url = new URL(event.request.url);
  if (
    url.origin === self.location.origin &&
    (url.pathname === "/share-target" || url.pathname === "/share-target/")
  ) {
    if (event.request.method === "POST") {
      event.respondWith(
        (async () => {
          try {
            const formData = await event.request.formData();
            const title = String(formData.get("title") || "").trim();
            const text = String(formData.get("text") || "").trim();
            const sharedUrl = String(formData.get("url") || "").trim();

            const namedFiles = formData
              .getAll("files")
              .filter((f) => f instanceof File && f.size > 0);
            const files =
              namedFiles.length > 0
                ? namedFiles
                : Array.from(formData.values()).filter(
                    (f) => f instanceof File && f.size > 0
                  );

            const cache = await caches.open(SHARE_CACHE_NAME);
            const existingKeys = await cache.keys();
            await Promise.all(existingKeys.map((req) => cache.delete(req)));

            const fileEntries = [];
            for (let i = 0; i < files.length; i++) {
              const file = files[i];
              const cachePath = `/_rk_shared_file_${i}`;
              await cache.put(
                cachePath,
                new Response(file, {
                  headers: {
                    "Content-Type": file.type || "application/octet-stream",
                    "X-File-Name": encodeURIComponent(file.name || `shared-file-${i}`),
                  },
                })
              );
              fileEntries.push({
                cachePath,
                name: file.name || `shared-file-${i}`,
                type: file.type || "application/octet-stream",
              });
            }

            await cache.put(
              "/_rk_shared_meta",
              new Response(
                JSON.stringify({
                  title,
                  text,
                  url: sharedUrl,
                  files: fileEntries,
                  receivedAt: Date.now(),
                }),
                { headers: { "Content-Type": "application/json" } }
              )
            );
          } catch (err) {
            console.error("Rk Ai Share Target error:", err);
          }
          return Response.redirect("/?shared=1", 303);
        })()
      );
      return;
    }

    if (event.request.method === "GET") {
      const target = new URL("/", self.location.origin);
      target.search = url.search || "?shared=1";
      event.respondWith(Response.redirect(target.toString(), 303));
    }
  }
});
