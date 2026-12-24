import React, { useCallback, useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  AlarmClock,
  AlertCircle,
  Bell,
  BellRing,
  Calendar,
  CalendarPlus,
  Clock,
  ExternalLink,
  Loader2,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import type { AlarmItem, AlarmTone, CalendarEventItem } from "../types/chat";
import {
  clearCalendarAccessToken,
  getCalendarAccessToken,
  initCalendarAuth,
  signInWithGoogleCalendar,
  signOutGoogleCalendar,
} from "../utils/googleCalendarAuth";
import { previewAlarmTone, unlockAlarmAudio } from "../utils/alarmAudio";
import { sendTestAlarmNotification } from "../utils/alarmScheduler";
import { useInAppBrowser } from "./InAppBrowserModal";

interface EventsAlarmsModalProps {
  isOpen: boolean;
  initialTab?: "alarms" | "events";
  onClose: () => void;
  alarms: AlarmItem[];
  onCreateAlarm: (alarm: Omit<AlarmItem, "id" | "createdAt">) => void;
  onToggleAlarm: (id: string) => void;
  onDeleteAlarm: (id: string) => void;
}

type PendingMutation =
  | {
      type: "create";
      summary: string;
      date: string;
      startTime: string;
      endTime: string;
      location?: string;
      description?: string;
    }
  | {
      type: "update";
      eventId: string;
      summary: string;
      date: string;
      startTime: string;
      endTime: string;
      location?: string;
      description?: string;
    }
  | {
      type: "delete";
      eventId: string;
      summary: string;
      whenLabel: string;
    };

function todayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function defaultAlarmTimeStr(addMinutes = 10): string {
  const target = new Date(Date.now() + addMinutes * 60_000);
  const hh = String(target.getHours()).padStart(2, "0");
  const mm = String(target.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatAlarmCountdown(alarm: AlarmItem, now: Date): string {
  if (!alarm.enabled) return "Paused";
  if (alarm.snoozedUntil && alarm.snoozedUntil > now.getTime()) {
    const mins = Math.max(1, Math.ceil((alarm.snoozedUntil - now.getTime()) / 60_000));
    return `Snoozed · rings in ${mins}m`;
  }

  const [hh, mm] = alarm.time.split(":").map(Number);
  if (Number.isNaN(hh) || Number.isNaN(mm)) return "";

  const target = new Date(now);
  if (!alarm.repeatDaily && alarm.date) {
    const [y, m, d] = alarm.date.split("-").map(Number);
    if (y && m && d) {
      target.setFullYear(y, m - 1, d);
    }
  }
  target.setHours(hh, mm, 0, 0);

  if (alarm.repeatDaily && target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }

  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) return "Passed";
  const totalMins = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `In ${days}d ${hours % 24}h`;
  }
  if (hours > 0) return `Rings in ${hours}h ${mins}m`;
  return `Rings in ${mins}m`;
}

function formatEventDateBadge(event: CalendarEventItem): { month: string; day: string; timeRange: string } {
  const rawStart = event.start.dateTime || event.start.date || "";
  const rawEnd = event.end.dateTime || event.end.date || "";
  const startDate = new Date(rawStart);

  if (Number.isNaN(startDate.getTime())) {
    return { month: "--", day: "--", timeRange: "Scheduled" };
  }

  const month = startDate.toLocaleDateString(undefined, { month: "short" }).toUpperCase();
  const day = String(startDate.getDate());

  if (!event.start.dateTime) {
    return { month, day, timeRange: "All day" };
  }

  const startStr = startDate.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  const endDate = rawEnd ? new Date(rawEnd) : null;
  const endStr =
    endDate && !Number.isNaN(endDate.getTime())
      ? endDate.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
      : "";

  return {
    month,
    day,
    timeRange: endStr ? `${startStr} – ${endStr}` : startStr,
  };
}

function buildIsoRange(dateStr: string, startTime: string, endTime: string) {
  const startLocal = new Date(`${dateStr}T${startTime}:00`);
  const endLocal = new Date(`${dateStr}T${endTime}:00`);
  if (endLocal.getTime() <= startLocal.getTime()) {
    endLocal.setHours(endLocal.getHours() + 1);
  }
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  return {
    start: { dateTime: startLocal.toISOString(), timeZone },
    end: { dateTime: endLocal.toISOString(), timeZone },
  };
}

export const EventsAlarmsModal: React.FC<EventsAlarmsModalProps> = ({
  isOpen,
  initialTab = "alarms",
  onClose,
  alarms,
  onCreateAlarm,
  onToggleAlarm,
  onDeleteAlarm,
}) => {
  const { openLink } = useInAppBrowser();
  const [activeTab, setActiveTab] = useState<"alarms" | "events">(initialTab);
  const [now, setNow] = useState<Date>(() => new Date());

  // Alarm creation form state
  const [alarmTime, setAlarmTime] = useState<string>(() => defaultAlarmTimeStr(10));
  const [alarmLabel, setAlarmLabel] = useState("");
  const [alarmRepeatDaily, setAlarmRepeatDaily] = useState(true);
  const [alarmDate, setAlarmDate] = useState<string>(todayDateStr);
  const [alarmTone, setAlarmTone] = useState<AlarmTone>("chime");
  const [notifPermission, setNotifPermission] = useState<NotificationPermission | "unsupported">(
    () =>
      typeof window !== "undefined" && "Notification" in window
        ? Notification.permission
        : "unsupported"
  );
  const [notifTestStatus, setNotifTestStatus] = useState<string | null>(null);

  // Google Calendar auth & events state
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [calendarUser, setCalendarUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventsError, setEventsError] = useState<string | null>(null);
  const [rangeFilter, setRangeFilter] = useState<"upcoming" | "today" | "week">("upcoming");

  // Event form state
  const [showEventForm, setShowEventForm] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [evSummary, setEvSummary] = useState("");
  const [evDate, setEvDate] = useState<string>(todayDateStr);
  const [evStartTime, setEvStartTime] = useState("10:00");
  const [evEndTime, setEvEndTime] = useState("11:00");
  const [evLocation, setEvLocation] = useState("");
  const [evDescription, setEvDescription] = useState("");

  // Mandatory explicit confirmation dialog for Calendar mutations
  const [pendingMutation, setPendingMutation] = useState<PendingMutation | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setNow(new Date());
      setAlarmTime(defaultAlarmTimeStr(10));
      setAlarmDate(todayDateStr());
      if (typeof window !== "undefined" && "Notification" in window) {
        setNotifPermission(Notification.permission);
      }
    }
  }, [isOpen, initialTab]);

  // Live digital clock tick when modal is open
  useEffect(() => {
    if (!isOpen) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [isOpen]);

  const fetchCalendarEvents = useCallback(
    async (filterOverride?: "upcoming" | "today" | "week") => {
      const token = getCalendarAccessToken();
      if (!token) {
        setNeedsAuth(true);
        return;
      }

      const activeFilter = filterOverride ?? rangeFilter;
      const startBound = new Date();
      let timeMin = startBound.toISOString();
      let timeMax = "";

      if (activeFilter === "today") {
        const startDay = new Date();
        startDay.setHours(0, 0, 0, 0);
        const endDay = new Date();
        endDay.setHours(23, 59, 59, 999);
        timeMin = startDay.toISOString();
        timeMax = endDay.toISOString();
      } else if (activeFilter === "week") {
        const endWeek = new Date();
        endWeek.setDate(endWeek.getDate() + 7);
        timeMax = endWeek.toISOString();
      }

      setEventsLoading(true);
      setEventsError(null);
      try {
        const params = new URLSearchParams({ timeMin });
        if (timeMax) params.set("timeMax", timeMax);
        const res = await fetch(`/api/calendar/events?${params.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          clearCalendarAccessToken();
          setNeedsAuth(true);
          setEvents([]);
          setEventsError("Your Google Calendar session expired. Please sign in again.");
          return;
        }
        const data = (await res.json()) as {
          items?: CalendarEventItem[];
          error?: { message?: string } | string;
        };
        if (!res.ok) {
          const msg =
            typeof data.error === "string"
              ? data.error
              : data.error?.message || "Failed to load Google Calendar events.";
          throw new Error(msg);
        }
        setEvents(Array.isArray(data.items) ? data.items : []);
      } catch (err) {
        setEventsError(
          err instanceof Error ? err.message : "Unable to load Google Calendar events."
        );
      } finally {
        setEventsLoading(false);
      }
    },
    [rangeFilter]
  );

  // Firebase Auth listener
  useEffect(() => {
    const unsubscribe = initCalendarAuth(
      (signedInUser) => {
        setCalendarUser(signedInUser);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setCalendarUser(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  // Load live events when Events tab is active and user is signed in
  useEffect(() => {
    if (isOpen && activeTab === "events" && !needsAuth && !isCheckingAuth) {
      void fetchCalendarEvents();
    }
  }, [isOpen, activeTab, needsAuth, isCheckingAuth, fetchCalendarEvents]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (pendingMutation) {
          if (!isMutating) setPendingMutation(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, pendingMutation, isMutating, onClose]);

  if (!isOpen) return null;

  const handleGoogleLogin = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      const { user } = await signInWithGoogleCalendar();
      setCalendarUser(user);
      setNeedsAuth(false);
      await fetchCalendarEvents();
    } catch (err) {
      setAuthNotice(
        err instanceof Error
          ? err.message
          : "Google sign-in was cancelled or blocked. Please allow pop-ups and try again."
      );
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await signOutGoogleCalendar();
    setCalendarUser(null);
    setNeedsAuth(true);
    setEvents([]);
  };

  const handleRequestNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === "granted") {
        const sent = await sendTestAlarmNotification();
        if (sent) {
          setNotifTestStatus("Test notification sent!");
          setTimeout(() => setNotifTestStatus(null), 3000);
        }
      }
    } catch {
      // ignore
    }
  };

  const handleTestNotification = async () => {
    unlockAlarmAudio();
    const sent = await sendTestAlarmNotification();
    setNotifTestStatus(
      sent
        ? "Sent! Check your notification tray."
        : "Blocked by browser settings."
    );
    setTimeout(() => setNotifTestStatus(null), 3500);
  };

  const handleSubmitAlarm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!alarmTime) return;
    unlockAlarmAudio();
    if (notifPermission === "default") {
      void handleRequestNotifications();
    }
    onCreateAlarm({
      label: alarmLabel.trim() || "Alarm",
      time: alarmTime,
      date: alarmRepeatDaily ? undefined : alarmDate || todayDateStr(),
      repeatDaily: alarmRepeatDaily,
      enabled: true,
      tone: alarmTone,
    });
    setAlarmLabel("");
  };

  const handleQuickTimerAlarm = (minutes: number) => {
    unlockAlarmAudio();
    if (notifPermission === "default") {
      void handleRequestNotifications();
    }
    const target = new Date(Date.now() + minutes * 60_000);
    const hh = String(target.getHours()).padStart(2, "0");
    const mm = String(target.getMinutes()).padStart(2, "0");
    const yyyy = target.getFullYear();
    const mo = String(target.getMonth() + 1).padStart(2, "0");
    const dd = String(target.getDate()).padStart(2, "0");
    onCreateAlarm({
      label: `${minutes}m Timer Alarm`,
      time: `${hh}:${mm}`,
      date: `${yyyy}-${mo}-${dd}`,
      repeatDaily: false,
      enabled: true,
      tone: alarmTone,
    });
  };

  const resetEventForm = () => {
    setShowEventForm(false);
    setEditingEventId(null);
    setEvSummary("");
    setEvDate(todayDateStr());
    setEvStartTime("10:00");
    setEvEndTime("11:00");
    setEvLocation("");
    setEvDescription("");
  };

  const startEditEvent = (ev: CalendarEventItem) => {
    const startRaw = ev.start.dateTime || ev.start.date || "";
    const endRaw = ev.end.dateTime || ev.end.date || "";
    const startObj = new Date(startRaw);
    const endObj = endRaw ? new Date(endRaw) : new Date(startObj.getTime() + 3600_000);

    const datePart = Number.isNaN(startObj.getTime())
      ? todayDateStr()
      : `${startObj.getFullYear()}-${String(startObj.getMonth() + 1).padStart(2, "0")}-${String(
          startObj.getDate()
        ).padStart(2, "0")}`;
    const startPart =
      ev.start.dateTime && !Number.isNaN(startObj.getTime())
        ? `${String(startObj.getHours()).padStart(2, "0")}:${String(
            startObj.getMinutes()
          ).padStart(2, "0")}`
        : "09:00";
    const endPart =
      ev.end.dateTime && !Number.isNaN(endObj.getTime())
        ? `${String(endObj.getHours()).padStart(2, "0")}:${String(
            endObj.getMinutes()
          ).padStart(2, "0")}`
        : "10:00";

    setEditingEventId(ev.id);
    setEvSummary(ev.summary || "");
    setEvDate(datePart);
    setEvStartTime(startPart);
    setEvEndTime(endPart);
    setEvLocation(ev.location || "");
    setEvDescription(ev.description || "");
    setShowEventForm(true);
  };

  const handleRequestSaveEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!evSummary.trim() || !evDate || !evStartTime || !evEndTime) return;

    if (editingEventId) {
      setPendingMutation({
        type: "update",
        eventId: editingEventId,
        summary: evSummary.trim(),
        date: evDate,
        startTime: evStartTime,
        endTime: evEndTime,
        location: evLocation.trim() || undefined,
        description: evDescription.trim() || undefined,
      });
    } else {
      setPendingMutation({
        type: "create",
        summary: evSummary.trim(),
        date: evDate,
        startTime: evStartTime,
        endTime: evEndTime,
        location: evLocation.trim() || undefined,
        description: evDescription.trim() || undefined,
      });
    }
  };

  const executePendingMutation = async () => {
    if (!pendingMutation) return;
    const token = getCalendarAccessToken();
    if (!token) {
      setPendingMutation(null);
      setNeedsAuth(true);
      return;
    }

    setIsMutating(true);
    setEventsError(null);
    try {
      if (pendingMutation.type === "create") {
        const range = buildIsoRange(
          pendingMutation.date,
          pendingMutation.startTime,
          pendingMutation.endTime
        );
        const res = await fetch("/api/calendar/events", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            summary: pendingMutation.summary,
            location: pendingMutation.location,
            description: pendingMutation.description,
            ...range,
          }),
        });
        if (res.status === 401) {
          clearCalendarAccessToken();
          setNeedsAuth(true);
          throw new Error("Session expired. Please sign in with Google again.");
        }
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: { message?: string } | string };
          throw new Error(
            typeof payload.error === "string"
              ? payload.error
              : payload.error?.message || "Failed to add event."
          );
        }
        resetEventForm();
      } else if (pendingMutation.type === "update") {
        const range = buildIsoRange(
          pendingMutation.date,
          pendingMutation.startTime,
          pendingMutation.endTime
        );
        const res = await fetch(
          `/api/calendar/events/${encodeURIComponent(pendingMutation.eventId)}`,
          {
            method: "PATCH",
            headers: {
              Authorization: `Bearer ${token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              summary: pendingMutation.summary,
              location: pendingMutation.location ?? "",
              description: pendingMutation.description ?? "",
              ...range,
            }),
          }
        );
        if (res.status === 401) {
          clearCalendarAccessToken();
          setNeedsAuth(true);
          throw new Error("Session expired. Please sign in with Google again.");
        }
        if (!res.ok) {
          throw new Error("Failed to update calendar event.");
        }
        resetEventForm();
      } else if (pendingMutation.type === "delete") {
        const res = await fetch(
          `/api/calendar/events/${encodeURIComponent(pendingMutation.eventId)}`,
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.status === 401) {
          clearCalendarAccessToken();
          setNeedsAuth(true);
          throw new Error("Session expired. Please sign in with Google again.");
        }
        if (!res.ok) {
          throw new Error("Failed to delete calendar event.");
        }
      }

      setPendingMutation(null);
      await fetchCalendarEvents();
    } catch (err) {
      setEventsError(
        err instanceof Error ? err.message : "Unable to update Google Calendar."
      );
      setPendingMutation(null);
    } finally {
      setIsMutating(false);
    }
  };

  const activeAlarmCount = alarms.filter((a) => a.enabled).length;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !pendingMutation) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="events-alarms-title"
    >
      <div className="relative flex flex-col w-full max-w-3xl max-h-[90vh] rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4 bg-surface-raised">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
              {activeTab === "alarms" ? (
                <AlarmClock className="w-5 h-5" />
              ) : (
                <Calendar className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2
                id="events-alarms-title"
                className="font-display text-base font-semibold text-ink-strong"
              >
                Events &amp; Live Alarms
              </h2>
              <p className="text-xs text-ink-muted">
                Set live alarms &amp; manage Google Calendar events
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Events and Alarms"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Window Tabs */}
        <div className="flex items-center gap-2 border-b border-line px-5 py-2.5 bg-surface overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab("alarms")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "alarms"
                ? "bg-accent text-white shadow-xs"
                : "text-ink-muted hover:bg-surface-hover hover:text-ink-strong"
            }`}
          >
            <AlarmClock className="w-4 h-4" />
            <span>Live Alarms</span>
            {activeAlarmCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                  activeTab === "alarms"
                    ? "bg-white/20 text-white"
                    : "bg-accent-soft text-accent-text"
                }`}
              >
                {activeAlarmCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("events")}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "events"
                ? "bg-accent text-white shadow-xs"
                : "text-ink-muted hover:bg-surface-hover hover:text-ink-strong"
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Calendar Events</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
          {activeTab === "alarms" ? (
            <>
              {/* Live Clock Banner */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-line bg-surface-raised p-4">
                <div>
                  <div className="text-xs font-medium text-ink-muted">
                    Current local time
                  </div>
                  <div className="font-mono text-3xl font-bold tracking-tight text-ink-strong mt-0.5 tabular-nums">
                    {now.toLocaleTimeString(undefined, {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </div>
                  <div className="text-xs text-ink-muted mt-0.5">
                    {now.toLocaleDateString(undefined, {
                      weekday: "long",
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                  {notifPermission === "granted" ? (
                    <button
                      type="button"
                      onClick={() => void handleTestNotification()}
                      className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15 transition cursor-pointer"
                    >
                      <BellRing className="w-4 h-4" />
                      <span>{notifTestStatus || "Test Background Alert"}</span>
                    </button>
                  ) : notifPermission === "default" ? (
                    <button
                      type="button"
                      onClick={() => void handleRequestNotifications()}
                      className="inline-flex items-center gap-2 rounded-xl border border-accent-line bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer shadow-xs"
                    >
                      <Bell className="w-4 h-4" />
                      <span>Enable Background Alerts</span>
                    </button>
                  ) : notifPermission === "denied" ? (
                    <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Allow Notifications in browser settings for background alerts</span>
                    </div>
                  ) : null}
                </div>
              </div>

              {notifPermission === "default" && (
                <div className="flex items-start gap-2.5 rounded-xl border border-accent-line bg-accent-soft/60 px-3.5 py-2.5 text-xs text-ink">
                  <Bell className="w-4 h-4 text-accent-text shrink-0 mt-0.5" />
                  <span>
                    Turn on <strong>Background Alerts</strong> so alarms still show OS notifications with Snooze &amp; Dismiss even when Rk Ai is minimized or in another tab.
                  </span>
                </div>
              )}

              {/* Create New Alarm Form */}
              <form
                onSubmit={handleSubmitAlarm}
                className="rounded-2xl border border-line bg-surface-raised/60 p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-ink-strong flex items-center gap-2">
                    <Plus className="w-4 h-4 text-accent-text" />
                    <span>Create Live Alarm</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAlarmAudio();
                      previewAlarmTone(alarmTone);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-accent-text" />
                    <span>Test Sound</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      Time
                    </label>
                    <input
                      type="time"
                      required
                      value={alarmTime}
                      onChange={(e) => setAlarmTime(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-sm font-mono text-ink-strong focus:border-accent focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      Alarm Label
                    </label>
                    <input
                      type="text"
                      value={alarmLabel}
                      onChange={(e) => setAlarmLabel(e.target.value)}
                      placeholder="e.g. Morning standup, Take break, Wake up"
                      maxLength={80}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      Sound Tone
                    </label>
                    <select
                      value={alarmTone}
                      onChange={(e) => setAlarmTone(e.target.value as AlarmTone)}
                      className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none"
                    >
                      <option value="chime">Classic Chime</option>
                      <option value="bell">Gentle Bell</option>
                      <option value="pulse">Digital Pulse</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-ink-muted mb-1">
                      Schedule
                    </label>
                    <div className="flex rounded-xl border border-line bg-surface p-0.5">
                      <button
                        type="button"
                        onClick={() => setAlarmRepeatDaily(true)}
                        className={`flex-1 min-h-[34px] rounded-lg text-xs font-medium transition cursor-pointer ${
                          alarmRepeatDaily
                            ? "bg-accent text-white"
                            : "text-ink-muted hover:text-ink-strong"
                        }`}
                      >
                        Daily
                      </button>
                      <button
                        type="button"
                        onClick={() => setAlarmRepeatDaily(false)}
                        className={`flex-1 min-h-[34px] rounded-lg text-xs font-medium transition cursor-pointer ${
                          !alarmRepeatDaily
                            ? "bg-accent text-white"
                            : "text-ink-muted hover:text-ink-strong"
                        }`}
                      >
                        One-time
                      </button>
                    </div>
                  </div>

                  {!alarmRepeatDaily ? (
                    <div>
                      <label className="block text-[11px] font-medium text-ink-muted mb-1">
                        Date
                      </label>
                      <input
                        type="date"
                        value={alarmDate}
                        onChange={(e) => setAlarmDate(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                  ) : (
                    <button
                      type="submit"
                      className="min-h-[40px] w-full rounded-xl bg-accent px-4 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                    >
                      Set Alarm
                    </button>
                  )}
                </div>

                {!alarmRepeatDaily && (
                  <button
                    type="submit"
                    className="min-h-[40px] w-full rounded-xl bg-accent px-4 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                  >
                    Set One-Time Alarm
                  </button>
                )}

                {/* Quick Countdown Presets */}
                <div className="pt-2 border-t border-line flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-ink-muted mr-1">Quick timer:</span>
                  {[1, 5, 10, 15, 30, 60].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => handleQuickTimerAlarm(mins)}
                      className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent-line hover:bg-surface-hover transition cursor-pointer"
                    >
                      +{mins >= 60 ? "1 hr" : `${mins}m`}
                    </button>
                  ))}
                </div>
              </form>

              {/* Alarms List */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Your Alarms ({alarms.length})
                </h3>
                {alarms.length === 0 ? (
                  <div className="rounded-2xl border border-line bg-surface-raised/40 p-8 text-center text-sm text-ink-muted">
                    No alarms set yet. Create one above or tap a quick timer.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {alarms.map((alarm) => (
                      <div
                        key={alarm.id}
                        className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                          alarm.enabled
                            ? "border-line bg-surface"
                            : "border-line/60 bg-surface-raised/40 opacity-70"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-baseline gap-2.5">
                            <span className="font-mono text-xl font-bold text-ink-strong tabular-nums">
                              {alarm.time}
                            </span>
                            <span className="text-sm font-medium text-ink-strong truncate">
                              {alarm.label}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                            <span>{alarm.repeatDaily ? "Every day" : alarm.date || "Today"}</span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{alarm.tone}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-accent-text font-medium">
                              {formatAlarmCountdown(alarm, now)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={alarm.enabled}
                            aria-label={`Toggle alarm ${alarm.label}`}
                            onClick={() => {
                              unlockAlarmAudio();
                              onToggleAlarm(alarm.id);
                            }}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                              alarm.enabled ? "bg-accent" : "bg-line-strong"
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                                alarm.enabled ? "translate-x-6" : "translate-x-1"
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDeleteAlarm(alarm.id)}
                            aria-label={`Delete alarm ${alarm.label}`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            /* GOOGLE CALENDAR EVENTS TAB */
            <>
              {isCheckingAuth ? (
                <div className="flex items-center justify-center py-14 text-ink-muted gap-2 text-sm">
                  <Loader2 className="w-5 h-5 animate-spin text-accent-text" />
                  <span>Checking Google Calendar connection...</span>
                </div>
              ) : needsAuth ? (
                <div className="rounded-2xl border border-line bg-surface-raised/60 p-6 sm:p-8 text-center space-y-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-text">
                    <Calendar className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h3 className="font-display text-base font-semibold text-ink-strong">
                      Connect Google Calendar
                    </h3>
                    <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
                      Sign in with Google to view your live upcoming calendar events and add, edit, or remove events directly with your permission.
                    </p>
                  </div>

                  {authNotice && (
                    <div className="mx-auto max-w-md rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400">
                      {authNotice}
                    </div>
                  )}

                  <div className="pt-1 flex justify-center">
                    <button
                      type="button"
                      onClick={() => void handleGoogleLogin()}
                      disabled={isSigningIn}
                      className="inline-flex items-center gap-3 rounded-lg border border-[#747775] bg-white px-4 py-2.5 text-sm font-medium text-[#1F1F1F] shadow-sm hover:bg-[#F8FAFD] active:scale-[0.99] disabled:opacity-60 transition cursor-pointer"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        className="w-5 h-5 shrink-0"
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                      <span>{isSigningIn ? "Signing in..." : "Sign in with Google"}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Account Bar + Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface-raised p-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-white text-xs font-bold shrink-0">
                        {(calendarUser?.displayName || calendarUser?.email || "G")[0].toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink-strong truncate">
                          {calendarUser?.displayName || "Google Calendar"}
                        </div>
                        <div className="text-[11px] text-ink-muted truncate">
                          {calendarUser?.email}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (showEventForm) {
                            resetEventForm();
                          } else {
                            setShowEventForm(true);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                      >
                        <CalendarPlus className="w-3.5 h-3.5" />
                        <span>{showEventForm ? "Cancel" : "Add Event"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void fetchCalendarEvents()}
                        disabled={eventsLoading}
                        title="Refresh events"
                        aria-label="Refresh events"
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:text-ink-strong hover:bg-surface-hover cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${eventsLoading ? "animate-spin" : ""}`} />
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleGoogleLogout()}
                        title="Sign out of Google Calendar"
                        aria-label="Sign out"
                        className="min-h-[34px] px-2.5 flex items-center gap-1 rounded-xl border border-line bg-surface text-xs text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Sign out</span>
                      </button>
                    </div>
                  </div>

                  {/* Filter Tabs */}
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: "upcoming", label: "All Upcoming" },
                        { id: "today", label: "Today" },
                        { id: "week", label: "Next 7 Days" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setRangeFilter(f.id);
                          void fetchCalendarEvents(f.id);
                        }}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                          rangeFilter === f.id
                            ? "bg-accent-soft text-accent-text border border-accent-line font-semibold"
                            : "border border-line bg-surface text-ink-muted hover:text-ink-strong"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {/* Add / Edit Event Form */}
                  {showEventForm && (
                    <form
                      onSubmit={handleRequestSaveEvent}
                      className="rounded-2xl border border-accent-line bg-surface-raised/60 p-4 space-y-3"
                    >
                      <div className="text-sm font-semibold text-ink-strong">
                        {editingEventId ? "Edit Calendar Event" : "New Google Calendar Event"}
                      </div>
                      <input
                        type="text"
                        required
                        value={evSummary}
                        onChange={(e) => setEvSummary(e.target.value)}
                        placeholder="Event title (e.g. Project Sync)"
                        className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-ink-muted mb-1">Date</label>
                          <input
                            type="date"
                            required
                            value={evDate}
                            onChange={(e) => setEvDate(e.target.value)}
                            className="w-full min-h-[38px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-ink-muted mb-1">Start Time</label>
                          <input
                            type="time"
                            required
                            value={evStartTime}
                            onChange={(e) => setEvStartTime(e.target.value)}
                            className="w-full min-h-[38px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-ink-muted mb-1">End Time</label>
                          <input
                            type="time"
                            required
                            value={evEndTime}
                            onChange={(e) => setEvEndTime(e.target.value)}
                            className="w-full min-h-[38px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                          />
                        </div>
                      </div>
                      <input
                        type="text"
                        value={evLocation}
                        onChange={(e) => setEvLocation(e.target.value)}
                        placeholder="Location or meeting link (optional)"
                        className="w-full min-h-[38px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none"
                      />
                      <textarea
                        rows={2}
                        value={evDescription}
                        onChange={(e) => setEvDescription(e.target.value)}
                        placeholder="Description / agenda (optional)"
                        className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs text-ink-strong placeholder:text-ink-muted focus:border-accent focus:outline-none resize-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={resetEventForm}
                          className="min-h-[38px] px-3.5 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="min-h-[38px] px-4 rounded-xl bg-accent text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer"
                        >
                          {editingEventId ? "Review Changes" : "Review & Add Event"}
                        </button>
                      </div>
                    </form>
                  )}

                  {eventsError && (
                    <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 p-3.5 text-xs text-rose-600 dark:text-rose-400">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <div>{eventsError}</div>
                        <button
                          type="button"
                          onClick={() => void fetchCalendarEvents()}
                          className="mt-1 underline font-medium cursor-pointer"
                        >
                          Retry
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Real Events List */}
                  {eventsLoading ? (
                    <div className="space-y-2.5">
                      {[1, 2, 3].map((n) => (
                        <div
                          key={n}
                          className="h-20 rounded-xl border border-line bg-surface-raised/60 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : events.length === 0 ? (
                    <div className="rounded-2xl border border-line bg-surface-raised/40 p-8 text-center text-sm text-ink-muted">
                      No calendar events found for this range. Click <strong>Add Event</strong> to create one.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {events.map((ev) => {
                        const badge = formatEventDateBadge(ev);
                        return (
                          <div
                            key={ev.id}
                            className="flex items-start justify-between gap-3 rounded-xl border border-line bg-surface p-3.5"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="flex flex-col items-center justify-center w-12 h-12 rounded-xl bg-accent-soft text-accent-text shrink-0">
                                <span className="text-[10px] font-bold leading-none">
                                  {badge.month}
                                </span>
                                <span className="text-base font-bold leading-tight">
                                  {badge.day}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-ink-strong truncate">
                                  {ev.summary || "(Untitled event)"}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted mt-0.5">
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="w-3 h-3" />
                                    {badge.timeRange}
                                  </span>
                                  {ev.location && (
                                    <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                                      <MapPin className="w-3 h-3 shrink-0" />
                                      <span className="truncate">{ev.location}</span>
                                    </span>
                                  )}
                                </div>
                                {ev.description && (
                                  <p className="text-xs text-ink-muted mt-1 line-clamp-2">
                                    {ev.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {ev.htmlLink && (
                                <a
                                  href={ev.htmlLink}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    openLink(ev.htmlLink!, ev.summary || "Calendar Event");
                                  }}
                                  title="Open event details in Rk Ai"
                                  className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover cursor-pointer"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => startEditEvent(ev)}
                                title="Edit event"
                                aria-label="Edit event"
                                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink-strong hover:bg-surface-hover cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingMutation({
                                    type: "delete",
                                    eventId: ev.id,
                                    summary: ev.summary || "(Untitled event)",
                                    whenLabel: `${badge.month} ${badge.day} · ${badge.timeRange}`,
                                  })
                                }
                                title="Delete event"
                                aria-label="Delete event"
                                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-ink-muted hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Mandatory Explicit Confirmation Dialog for Google Calendar Mutations */}
        {pendingMutation && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="calendar-confirm-title"
          >
            <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-2xl space-y-4">
              <div className="space-y-1.5">
                <h3
                  id="calendar-confirm-title"
                  className="text-base font-semibold text-ink-strong"
                >
                  {pendingMutation.type === "create"
                    ? "Confirm New Calendar Event"
                    : pendingMutation.type === "update"
                      ? "Confirm Calendar Event Update"
                      : "Delete Calendar Event?"}
                </h3>
                <p className="text-xs text-ink-muted">
                  {pendingMutation.type === "delete"
                    ? "This will permanently remove the event from your primary Google Calendar."
                    : "Review the details below before updating your primary Google Calendar."}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface-raised p-3.5 text-xs space-y-1">
                <div className="font-semibold text-ink-strong text-sm">
                  {pendingMutation.summary}
                </div>
                {pendingMutation.type === "delete" ? (
                  <div className="text-ink-muted">{pendingMutation.whenLabel}</div>
                ) : (
                  <>
                    <div className="text-ink-muted">
                      {pendingMutation.date} · {pendingMutation.startTime} – {pendingMutation.endTime}
                    </div>
                    {pendingMutation.location && (
                      <div className="text-ink-muted">Location: {pendingMutation.location}</div>
                    )}
                    {pendingMutation.description && (
                      <div className="text-ink-muted line-clamp-2">
                        {pendingMutation.description}
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setPendingMutation(null)}
                  className="min-h-[40px] px-4 rounded-xl border border-line bg-surface text-xs font-medium text-ink hover:bg-surface-hover cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => void executePendingMutation()}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold text-white transition cursor-pointer ${
                    pendingMutation.type === "delete"
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-accent hover:bg-accent-hover"
                  }`}
                >
                  {isMutating
                    ? "Working..."
                    : pendingMutation.type === "create"
                      ? "Confirm & Add Event"
                      : pendingMutation.type === "update"
                        ? "Confirm & Save"
                        : "Confirm Delete"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface AlarmRingingOverlayProps {
  alarm: AlarmItem | null;
  onSnooze: () => void;
  onDismiss: () => void;
}

export const AlarmRingingOverlay: React.FC<AlarmRingingOverlayProps> = ({
  alarm,
  onSnooze,
  onDismiss,
}) => {
  if (!alarm) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ringing-alarm-title"
    >
      <div className="w-full max-w-sm rounded-3xl border border-accent-line bg-surface p-6 text-center shadow-2xl space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-accent text-white animate-bounce">
          <BellRing className="w-8 h-8" />
        </div>
        <div>
          <div className="font-mono text-3xl font-bold text-ink-strong tabular-nums">
            {alarm.time}
          </div>
          <h3 id="ringing-alarm-title" className="mt-1 text-lg font-semibold text-ink-strong">
            {alarm.label || "Alarm"}
          </h3>
          <p className="text-xs text-ink-muted mt-1">Live alarm ringing now</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onSnooze}
            className="min-h-[44px] rounded-xl border border-line bg-surface-raised text-sm font-semibold text-ink-strong hover:bg-surface-hover transition cursor-pointer"
          >
            Snooze 5m
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] rounded-xl bg-accent text-sm font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};
