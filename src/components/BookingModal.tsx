import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  ArrowLeftRight,
  BedDouble,
  Bus,
  Calendar,
  Check,
  ExternalLink,
  History,
  Loader2,
  MapPin,
  Plane,
  Sparkles,
  Ticket,
  TrainFront,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  buildFlightBookingLinks,
  filterAirports,
  getDefaultFlightDate,
  type AirportInfo,
  type FlightCabin,
} from "../data/airports";
import {
  buildBusBookingLinks,
  buildHotelBookingLinks,
  buildRailwaysBookingLinks,
  filterCities,
  type BookingPortalLink,
  type BookingPrefill,
  type BookingTab,
  type BusPreference,
  type RailClass,
  type StayType,
} from "../data/bookingData";
import type { AlarmItem } from "../types/chat";
import { useInAppBrowser } from "./InAppBrowserModal";

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  prefill?: BookingPrefill | null;
  onCreateAlarm?: (alarm: Omit<AlarmItem, "id" | "createdAt">) => void;
  onSendToChat?: (prompt: string) => void;
}

interface RecentBookingItem {
  id: string;
  tab: BookingTab;
  label: string;
  sublabel: string;
  from?: string;
  to?: string;
  destination?: string;
  date: string;
  endDate?: string;
  savedAt: number;
}

const STORAGE_BOOKING_KEY = "rk_ai_recent_bookings_v1";

function loadRecentBookings(): RecentBookingItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_BOOKING_KEY);
    return raw ? (JSON.parse(raw) as RecentBookingItem[]) : [];
  } catch {
    return [];
  }
}

const TAB_ITEMS: Array<{ id: BookingTab; label: string; icon: React.ReactNode }> = [
  { id: "railways", label: "Railways", icon: <TrainFront className="w-4 h-4 shrink-0" /> },
  { id: "bus", label: "Bus", icon: <Bus className="w-4 h-4 shrink-0" /> },
  { id: "flights", label: "Flights", icon: <Plane className="w-4 h-4 shrink-0" /> },
  { id: "hotels", label: "Hotels", icon: <BedDouble className="w-4 h-4 shrink-0" /> },
];

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  prefill,
  onCreateAlarm,
  onSendToChat,
}) => {
  const { openLink } = useInAppBrowser();
  const [activeTab, setActiveTab] = useState<BookingTab>("flights");

  // Shared / Flight state
  const [tripType, setTripType] = useState<"oneway" | "roundtrip">("oneway");
  const [flightFrom, setFlightFrom] = useState("New Delhi (DEL)");
  const [flightTo, setFlightTo] = useState("Mumbai (BOM)");
  const [flightDepart, setFlightDepart] = useState(() => getDefaultFlightDate(7));
  const [flightReturn, setFlightReturn] = useState(() => getDefaultFlightDate(14));
  const [flightPax, setFlightPax] = useState(1);
  const [flightCabin, setFlightCabin] = useState<FlightCabin>("economy");
  const [showFlightFromMenu, setShowFlightFromMenu] = useState(false);
  const [showFlightToMenu, setShowFlightToMenu] = useState(false);

  // Railways state
  const [railFrom, setRailFrom] = useState("New Delhi");
  const [railTo, setRailTo] = useState("Jaipur");
  const [railDate, setRailDate] = useState(() => getDefaultFlightDate(3));
  const [railClass, setRailClass] = useState<RailClass>("3A");
  const [railPax, setRailPax] = useState(1);
  const [showRailFromMenu, setShowRailFromMenu] = useState(false);
  const [showRailToMenu, setShowRailToMenu] = useState(false);

  // Bus state
  const [busFrom, setBusFrom] = useState("Mumbai");
  const [busTo, setBusTo] = useState("Pune");
  const [busDate, setBusDate] = useState(() => getDefaultFlightDate(2));
  const [busPref, setBusPref] = useState<BusPreference>("ac_sleeper");
  const [busPax, setBusPax] = useState(1);
  const [showBusFromMenu, setShowBusFromMenu] = useState(false);
  const [showBusToMenu, setShowBusToMenu] = useState(false);

  // Hotels state
  const [hotelDest, setHotelDest] = useState("Goa");
  const [checkIn, setCheckIn] = useState(() => getDefaultFlightDate(7));
  const [checkOut, setCheckOut] = useState(() => getDefaultFlightDate(10));
  const [hotelGuests, setHotelGuests] = useState(2);
  const [hotelRooms, setHotelRooms] = useState(1);
  const [stayType, setStayType] = useState<StayType>("any");
  const [showHotelMenu, setShowHotelMenu] = useState(false);

  // Guide, recents, alarms, validation
  const [recentItems, setRecentItems] = useState<RecentBookingItem[]>(loadRecentBookings);
  const [guideText, setGuideText] = useState("");
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideLabel, setGuideLabel] = useState("");
  const [reminderSaved, setReminderSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const guideAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (prefill) {
      setActiveTab(prefill.tab);
      if (prefill.tab === "flights" && prefill.flight) {
        if (prefill.flight.from) setFlightFrom(prefill.flight.from);
        if (prefill.flight.to) setFlightTo(prefill.flight.to);
        if (prefill.flight.departDate) setFlightDepart(prefill.flight.departDate);
        if (prefill.flight.returnDate) setFlightReturn(prefill.flight.returnDate);
        if (prefill.flight.tripType) setTripType(prefill.flight.tripType);
        if (prefill.flight.passengers) setFlightPax(prefill.flight.passengers);
        if (prefill.flight.cabin) setFlightCabin(prefill.flight.cabin);
      } else if (prefill.tab === "railways") {
        if (prefill.from) setRailFrom(prefill.from);
        if (prefill.to) setRailTo(prefill.to);
        if (prefill.date) setRailDate(prefill.date);
      } else if (prefill.tab === "bus") {
        if (prefill.from) setBusFrom(prefill.from);
        if (prefill.to) setBusTo(prefill.to);
        if (prefill.date) setBusDate(prefill.date);
      } else if (prefill.tab === "hotels") {
        if (prefill.destination) setHotelDest(prefill.destination);
        if (prefill.date) setCheckIn(prefill.date);
        if (prefill.checkOutDate) setCheckOut(prefill.checkOutDate);
      }
    }
    setReminderSaved(false);
    setFormError(null);
  }, [isOpen, prefill]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) guideAbortRef.current?.abort();
  }, [isOpen]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_BOOKING_KEY, JSON.stringify(recentItems.slice(0, 8)));
    } catch {
      // ignore storage error
    }
  }, [recentItems]);

  const airportFromSuggestions = useMemo(() => filterAirports(flightFrom), [flightFrom]);
  const airportToSuggestions = useMemo(() => filterAirports(flightTo), [flightTo]);
  const railFromSuggestions = useMemo(() => filterCities(railFrom), [railFrom]);
  const railToSuggestions = useMemo(() => filterCities(railTo), [railTo]);
  const busFromSuggestions = useMemo(() => filterCities(busFrom), [busFrom]);
  const busToSuggestions = useMemo(() => filterCities(busTo), [busTo]);
  const hotelSuggestions = useMemo(() => filterCities(hotelDest), [hotelDest]);

  const portalLinks: BookingPortalLink[] = useMemo(() => {
    if (activeTab === "railways") {
      return buildRailwaysBookingLinks({
        from: railFrom,
        to: railTo,
        date: railDate,
        railClass,
        passengers: railPax,
      });
    }
    if (activeTab === "bus") {
      return buildBusBookingLinks({
        from: busFrom,
        to: busTo,
        date: busDate,
        preference: busPref,
        passengers: busPax,
      });
    }
    if (activeTab === "hotels") {
      return buildHotelBookingLinks({
        destination: hotelDest,
        checkIn,
        checkOut,
        guests: hotelGuests,
        rooms: hotelRooms,
        stayType,
      });
    }
    return buildFlightBookingLinks({
      fromRaw: flightFrom,
      toRaw: flightTo,
      departDate: flightDepart,
      returnDate: tripType === "roundtrip" ? flightReturn : undefined,
      tripType,
      passengers: flightPax,
      cabin: flightCabin,
    });
  }, [
    activeTab,
    railFrom,
    railTo,
    railDate,
    railClass,
    railPax,
    busFrom,
    busTo,
    busDate,
    busPref,
    busPax,
    hotelDest,
    checkIn,
    checkOut,
    hotelGuests,
    hotelRooms,
    stayType,
    flightFrom,
    flightTo,
    flightDepart,
    flightReturn,
    tripType,
    flightPax,
    flightCabin,
  ]);

  if (!isOpen) return null;

  const getCurrentSummary = (): {
    valid: boolean;
    title: string;
    date: string;
    endDate?: string;
    alarmLabel: string;
    guidePrompt: string;
  } => {
    if (activeTab === "railways") {
      return {
        valid: Boolean(railFrom.trim() && railTo.trim()),
        title: `${railFrom.trim()} → ${railTo.trim()}`,
        date: railDate,
        alarmLabel: `Train boarding reminder: ${railFrom} → ${railTo}`,
        guidePrompt: `Give a crisp, practical train booking guide for traveling by railway from ${railFrom} to ${railTo} on ${railDate} (${railClass} class, ${railPax} passenger(s)). Include: popular trains on this route, typical duration, major stations, and Tatkal/booking tips. Do not invent fake live seat numbers.`,
      };
    }
    if (activeTab === "bus") {
      return {
        valid: Boolean(busFrom.trim() && busTo.trim()),
        title: `${busFrom.trim()} → ${busTo.trim()}`,
        date: busDate,
        alarmLabel: `Bus boarding reminder: ${busFrom} → ${busTo}`,
        guidePrompt: `Give a crisp, practical intercity bus travel guide from ${busFrom} to ${busTo} on ${busDate} (${busPref.replace("_", " ")}, ${busPax} seat(s)). Include: major operators (private Volvo/AC sleeper and RTC), typical travel duration, common boarding points, and booking tips.`,
      };
    }
    if (activeTab === "hotels") {
      return {
        valid: Boolean(hotelDest.trim()),
        title: hotelDest.trim(),
        date: checkIn,
        endDate: checkOut,
        alarmLabel: `Hotel check-in reminder: ${hotelDest}`,
        guidePrompt: `Give a crisp, practical hotel stay guide for ${hotelDest} from ${checkIn} to ${checkOut} (${hotelGuests} guest(s), ${hotelRooms} room(s), type: ${stayType}). Include: best neighborhoods/areas to stay, tips for budget vs mid-range vs luxury, and smart booking/cancellation advice.`,
      };
    }
    return {
      valid: Boolean(flightFrom.trim() && flightTo.trim()),
      title: `${flightFrom.trim()} → ${flightTo.trim()}`,
      date: flightDepart,
      endDate: tripType === "roundtrip" ? flightReturn : undefined,
      alarmLabel: `Flight check-in reminder: ${flightFrom} → ${flightTo}`,
      guidePrompt: `Give a crisp, practical flight booking guide from ${flightFrom} to ${flightTo} on ${flightDepart}${
        tripType === "roundtrip" ? ` returning ${flightReturn}` : " (one-way)"
      } for ${flightPax} passenger(s) in ${flightCabin} class. Include: major airlines (nonstop vs 1-stop), typical flight duration, and fare/baggage tips. Do not invent exact live seat prices.`,
    };
  };

  const recordRecent = () => {
    const info = getCurrentSummary();
    if (!info.valid) return;
    const item: RecentBookingItem = {
      id: `bk-${Date.now()}`,
      tab: activeTab,
      label: info.title,
      sublabel: `${info.date}${info.endDate ? ` – ${info.endDate}` : ""}`,
      from:
        activeTab === "flights"
          ? flightFrom.trim()
          : activeTab === "railways"
            ? railFrom.trim()
            : activeTab === "bus"
              ? busFrom.trim()
              : undefined,
      to:
        activeTab === "flights"
          ? flightTo.trim()
          : activeTab === "railways"
            ? railTo.trim()
            : activeTab === "bus"
              ? busTo.trim()
              : undefined,
      destination: activeTab === "hotels" ? hotelDest.trim() : undefined,
      date: info.date,
      endDate: info.endDate,
      savedAt: Date.now(),
    };
    setRecentItems((prev) => {
      const deduped = prev.filter(
        (r) => !(r.tab === item.tab && r.label.toLowerCase() === item.label.toLowerCase() && r.date === item.date)
      );
      return [item, ...deduped].slice(0, 6);
    });
  };

  const handleOpenPortal = (portal: BookingPortalLink) => {
    const info = getCurrentSummary();
    if (!info.valid) {
      setFormError(
        activeTab === "hotels"
          ? "Please enter a destination city or area."
          : "Please enter both origin and destination."
      );
      return;
    }
    setFormError(null);
    recordRecent();
    openLink(portal.url, `${portal.name} · ${info.title}`);
  };

  const handleFetchGuide = async () => {
    const info = getCurrentSummary();
    if (!info.valid) {
      setFormError(
        activeTab === "hotels"
          ? "Please enter a destination city or area."
          : "Please enter both origin and destination."
      );
      return;
    }
    setFormError(null);
    recordRecent();
    guideAbortRef.current?.abort();
    const controller = new AbortController();
    guideAbortRef.current = controller;
    setGuideLoading(true);
    setGuideText("");
    setGuideLabel(info.title);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: "gemini-3.5-flash-lite",
          useSearch: true,
          useMcp: false,
          messages: [{ role: "user", text: info.guidePrompt }],
        }),
      });
      if (!res.ok || !res.body) throw new Error("Unable to load guide.");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let acc = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split("\n\n");
        buffer = blocks.pop() ?? "";
        for (const block of blocks) {
          const line = block.split("\n").find((l) => l.startsWith("data: "));
          if (!line) continue;
          try {
            const evt = JSON.parse(line.slice(6)) as { type?: string; text?: string };
            if (evt.type === "delta" && evt.text) {
              acc += evt.text;
              setGuideText(acc);
            }
          } catch {
            // ignore chunk error
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setFormError("Could not load live guide right now. You can still use the booking sites below.");
      }
    } finally {
      if (guideAbortRef.current === controller) {
        setGuideLoading(false);
      }
    }
  };

  const handleSaveReminder = () => {
    if (!onCreateAlarm) return;
    const info = getCurrentSummary();
    if (!info.valid) return;
    onCreateAlarm({
      label: info.alarmLabel,
      time: "08:00",
      date: info.date,
      repeatDaily: false,
      enabled: true,
      tone: "chime",
    });
    setReminderSaved(true);
    setTimeout(() => setReminderSaved(false), 3000);
  };

  const handleApplyRecent = (item: RecentBookingItem) => {
    setActiveTab(item.tab);
    if (item.tab === "flights") {
      if (item.from) setFlightFrom(item.from);
      if (item.to) setFlightTo(item.to);
      setFlightDepart(item.date);
      if (item.endDate) {
        setTripType("roundtrip");
        setFlightReturn(item.endDate);
      }
    } else if (item.tab === "railways") {
      if (item.from) setRailFrom(item.from);
      if (item.to) setRailTo(item.to);
      setRailDate(item.date);
    } else if (item.tab === "bus") {
      if (item.from) setBusFrom(item.from);
      if (item.to) setBusTo(item.to);
      setBusDate(item.date);
    } else if (item.tab === "hotels") {
      if (item.destination) setHotelDest(item.destination);
      setCheckIn(item.date);
      if (item.endDate) setCheckOut(item.endDate);
    }
    setFormError(null);
  };

  const renderAirportDropdown = (
    suggestions: AirportInfo[],
    onPick: (a: AirportInfo) => void
  ) => (
    <ul className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 max-h-56 overflow-y-auto rounded-xl border border-line bg-surface shadow-xl py-1">
      {suggestions.map((a) => (
        <li key={a.code}>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(a);
            }}
            className="w-full px-3 py-2 text-left text-xs hover:bg-surface-hover transition cursor-pointer flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <span className="font-semibold text-ink-strong">{a.city}</span>{" "}
              <span className="text-ink-muted truncate">· {a.country}</span>
              <div className="text-[11px] text-ink-muted truncate">{a.name}</div>
            </div>
            <span className="font-mono text-xs font-bold text-accent-text shrink-0">{a.code}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  const renderCityDropdown = (suggestions: string[], onPick: (city: string) => void) => (
    <ul className="absolute left-0 right-0 top-[calc(100%+4px)] z-20 max-h-52 overflow-y-auto rounded-xl border border-line bg-surface shadow-xl py-1">
      {suggestions.map((city) => (
        <li key={city}>
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(city);
            }}
            className="w-full px-3 py-2 text-left text-xs font-medium text-ink-strong hover:bg-surface-hover transition cursor-pointer flex items-center gap-2"
          >
            <MapPin className="w-3.5 h-3.5 text-ink-muted shrink-0" />
            <span>{city}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="flex flex-col w-full max-w-4xl max-h-[92vh] rounded-2xl border border-line bg-surface shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line px-5 py-4 bg-surface-raised">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
              <Ticket className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="booking-modal-title"
                className="font-display text-base font-semibold text-ink-strong truncate"
              >
                Travel Booking
              </h2>
              <p className="text-xs text-ink-muted truncate">
                Railways, Bus, Flights &amp; Hotels — compare live fares &amp; book directly
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Booking window"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs: Railways | Bus | Flights | Hotels */}
        <div className="flex items-center gap-1.5 border-b border-line px-4 sm:px-5 py-2.5 bg-surface overflow-x-auto no-scrollbar">
          {TAB_ITEMS.map((t) => {
            const selected = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setActiveTab(t.id);
                  setFormError(null);
                  setGuideText("");
                  setReminderSaved(false);
                }}
                className={`min-h-[38px] flex items-center gap-2 rounded-xl px-4 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                  selected
                    ? "bg-accent text-white shadow-xs"
                    : "text-ink-muted hover:bg-surface-hover hover:text-ink-strong"
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
          {/* Dynamic Form Panel */}
          <div className="rounded-2xl border border-line bg-surface-raised/50 p-4 space-y-4">
            {/* RAILWAYS FORM */}
            {activeTab === "railways" && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
                  <div className="relative">
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      From station / city
                    </label>
                    <input
                      type="text"
                      value={railFrom}
                      onFocus={() => setShowRailFromMenu(true)}
                      onBlur={() => setTimeout(() => setShowRailFromMenu(false), 160)}
                      onChange={(e) => {
                        setRailFrom(e.target.value);
                        setShowRailFromMenu(true);
                      }}
                      placeholder="e.g. New Delhi"
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong focus:border-accent focus:outline-none"
                    />
                    {showRailFromMenu &&
                      railFromSuggestions.length > 0 &&
                      renderCityDropdown(railFromSuggestions, (c) => {
                        setRailFrom(c);
                        setShowRailFromMenu(false);
                      })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const tmp = railFrom;
                      setRailFrom(railTo);
                      setRailTo(tmp);
                    }}
                    aria-label="Swap stations"
                    className="min-h-[42px] min-w-[42px] mx-auto flex items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:text-accent-text active:scale-[0.96] transition cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>

                  <div className="relative">
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      To station / city
                    </label>
                    <input
                      type="text"
                      value={railTo}
                      onFocus={() => setShowRailToMenu(true)}
                      onBlur={() => setTimeout(() => setShowRailToMenu(false), 160)}
                      onChange={(e) => {
                        setRailTo(e.target.value);
                        setShowRailToMenu(true);
                      }}
                      placeholder="e.g. Jaipur"
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong focus:border-accent focus:outline-none"
                    />
                    {showRailToMenu &&
                      railToSuggestions.length > 0 &&
                      renderCityDropdown(railToSuggestions, (c) => {
                        setRailTo(c);
                        setShowRailToMenu(false);
                      })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Journey date
                    </label>
                    <input
                      type="date"
                      value={railDate}
                      onChange={(e) => setRailDate(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Class
                    </label>
                    <select
                      value={railClass}
                      onChange={(e) => setRailClass(e.target.value as RailClass)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none cursor-pointer"
                    >
                      <option value="SL">Sleeper (SL)</option>
                      <option value="3A">AC 3 Tier (3A)</option>
                      <option value="2A">AC 2 Tier (2A)</option>
                      <option value="1A">AC First Class (1A)</option>
                      <option value="CC">Chair Car (CC)</option>
                      <option value="EC">Exec Chair Car (EC)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Passengers
                    </label>
                    <div className="flex items-center justify-between min-h-[42px] rounded-xl border border-line bg-surface px-2">
                      <button
                        type="button"
                        onClick={() => setRailPax((p) => Math.max(1, p - 1))}
                        className="h-8 w-8 rounded-lg hover:bg-surface-hover text-sm font-semibold text-ink-strong cursor-pointer"
                      >
                        −
                      </button>
                      <span className="text-xs font-semibold text-ink-strong tabular-nums">
                        {railPax} {railPax === 1 ? "Passenger" : "Passengers"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRailPax((p) => Math.min(6, p + 1))}
                        className="h-8 w-8 rounded-lg hover:bg-surface-hover text-sm font-semibold text-ink-strong cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* BUS FORM */}
            {activeTab === "bus" && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
                  <div className="relative">
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      From city
                    </label>
                    <input
                      type="text"
                      value={busFrom}
                      onFocus={() => setShowBusFromMenu(true)}
                      onBlur={() => setTimeout(() => setShowBusFromMenu(false), 160)}
                      onChange={(e) => {
                        setBusFrom(e.target.value);
                        setShowBusFromMenu(true);
                      }}
                      placeholder="e.g. Mumbai"
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong focus:border-accent focus:outline-none"
                    />
                    {showBusFromMenu &&
                      busFromSuggestions.length > 0 &&
                      renderCityDropdown(busFromSuggestions, (c) => {
                        setBusFrom(c);
                        setShowBusFromMenu(false);
                      })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const tmp = busFrom;
                      setBusFrom(busTo);
                      setBusTo(tmp);
                    }}
                    aria-label="Swap bus cities"
                    className="min-h-[42px] min-w-[42px] mx-auto flex items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:text-accent-text active:scale-[0.96] transition cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>

                  <div className="relative">
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      To city
                    </label>
                    <input
                      type="text"
                      value={busTo}
                      onFocus={() => setShowBusToMenu(true)}
                      onBlur={() => setTimeout(() => setShowBusToMenu(false), 160)}
                      onChange={(e) => {
                        setBusTo(e.target.value);
                        setShowBusToMenu(true);
                      }}
                      placeholder="e.g. Pune"
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong focus:border-accent focus:outline-none"
                    />
                    {showBusToMenu &&
                      busToSuggestions.length > 0 &&
                      renderCityDropdown(busToSuggestions, (c) => {
                        setBusTo(c);
                        setShowBusToMenu(false);
                      })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Travel date
                    </label>
                    <input
                      type="date"
                      value={busDate}
                      onChange={(e) => setBusDate(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none tabular-nums"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Seat preference
                    </label>
                    <select
                      value={busPref}
                      onChange={(e) => setBusPref(e.target.value as BusPreference)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none cursor-pointer"
                    >
                      <option value="any">Any bus</option>
                      <option value="ac_sleeper">AC Sleeper</option>
                      <option value="ac_seater">AC Seater / Volvo</option>
                      <option value="non_ac">Non-AC</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Seats
                    </label>
                    <div className="flex items-center justify-between min-h-[42px] rounded-xl border border-line bg-surface px-2">
                      <button
                        type="button"
                        onClick={() => setBusPax((p) => Math.max(1, p - 1))}
                        className="h-8 w-8 rounded-lg hover:bg-surface-hover text-sm font-semibold text-ink-strong cursor-pointer"
                      >
                        −
                      </button>
                      <span className="text-xs font-semibold text-ink-strong tabular-nums">
                        {busPax} {busPax === 1 ? "Seat" : "Seats"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setBusPax((p) => Math.min(8, p + 1))}
                        className="h-8 w-8 rounded-lg hover:bg-surface-hover text-sm font-semibold text-ink-strong cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* FLIGHTS FORM */}
            {activeTab === "flights" && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded-xl bg-surface p-0.5 border border-line">
                    <button
                      type="button"
                      onClick={() => setTripType("oneway")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        tripType === "oneway"
                          ? "bg-accent text-white shadow-xs"
                          : "text-ink-muted hover:text-ink-strong"
                      }`}
                    >
                      One-way
                    </button>
                    <button
                      type="button"
                      onClick={() => setTripType("roundtrip")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                        tripType === "roundtrip"
                          ? "bg-accent text-white shadow-xs"
                          : "text-ink-muted hover:text-ink-strong"
                      }`}
                    >
                      Round-trip
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
                  <div className="relative">
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      From (city or airport code)
                    </label>
                    <input
                      type="text"
                      value={flightFrom}
                      onFocus={() => setShowFlightFromMenu(true)}
                      onBlur={() => setTimeout(() => setShowFlightFromMenu(false), 160)}
                      onChange={(e) => {
                        setFlightFrom(e.target.value);
                        setShowFlightFromMenu(true);
                      }}
                      placeholder="e.g. Mumbai or BOM"
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong focus:border-accent focus:outline-none"
                    />
                    {showFlightFromMenu &&
                      airportFromSuggestions.length > 0 &&
                      renderAirportDropdown(airportFromSuggestions, (a) => {
                        setFlightFrom(`${a.city} (${a.code})`);
                        setShowFlightFromMenu(false);
                      })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const tmp = flightFrom;
                      setFlightFrom(flightTo);
                      setFlightTo(tmp);
                    }}
                    aria-label="Swap airports"
                    className="min-h-[42px] min-w-[42px] mx-auto flex items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:text-accent-text active:scale-[0.96] transition cursor-pointer"
                  >
                    <ArrowLeftRight className="w-4 h-4" />
                  </button>

                  <div className="relative">
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      To (city or airport code)
                    </label>
                    <input
                      type="text"
                      value={flightTo}
                      onFocus={() => setShowFlightToMenu(true)}
                      onBlur={() => setTimeout(() => setShowFlightToMenu(false), 160)}
                      onChange={(e) => {
                        setFlightTo(e.target.value);
                        setShowFlightToMenu(true);
                      }}
                      placeholder="e.g. Dubai or DXB"
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-sm text-ink-strong focus:border-accent focus:outline-none"
                    />
                    {showFlightToMenu &&
                      airportToSuggestions.length > 0 &&
                      renderAirportDropdown(airportToSuggestions, (a) => {
                        setFlightTo(`${a.city} (${a.code})`);
                        setShowFlightToMenu(false);
                      })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Departure
                    </label>
                    <input
                      type="date"
                      value={flightDepart}
                      onChange={(e) => setFlightDepart(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none tabular-nums"
                    />
                  </div>
                  {tripType === "roundtrip" && (
                    <div>
                      <label className="block text-xs font-medium text-ink-muted mb-1">
                        Return
                      </label>
                      <input
                        type="date"
                        value={flightReturn}
                        min={flightDepart}
                        onChange={(e) => setFlightReturn(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none tabular-nums"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Passengers
                    </label>
                    <div className="flex items-center justify-between min-h-[42px] rounded-xl border border-line bg-surface px-2">
                      <button
                        type="button"
                        onClick={() => setFlightPax((p) => Math.max(1, p - 1))}
                        className="h-8 w-8 rounded-lg hover:bg-surface-hover text-sm font-semibold text-ink-strong cursor-pointer"
                      >
                        −
                      </button>
                      <span className="flex items-center gap-1 text-xs font-semibold text-ink-strong tabular-nums">
                        <Users className="w-3.5 h-3.5 text-ink-muted" />
                        {flightPax}
                      </span>
                      <button
                        type="button"
                        onClick={() => setFlightPax((p) => Math.min(9, p + 1))}
                        className="h-8 w-8 rounded-lg hover:bg-surface-hover text-sm font-semibold text-ink-strong cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Cabin
                    </label>
                    <select
                      value={flightCabin}
                      onChange={(e) => setFlightCabin(e.target.value as FlightCabin)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none cursor-pointer"
                    >
                      <option value="economy">Economy</option>
                      <option value="premium">Premium Economy</option>
                      <option value="business">Business</option>
                      <option value="first">First Class</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {/* HOTELS FORM */}
            {activeTab === "hotels" && (
              <>
                <div className="relative">
                  <label className="block text-xs font-medium text-ink-muted mb-1">
                    Destination city or area
                  </label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-accent-text" />
                    <input
                      type="text"
                      value={hotelDest}
                      onFocus={() => setShowHotelMenu(true)}
                      onBlur={() => setTimeout(() => setShowHotelMenu(false), 160)}
                      onChange={(e) => {
                        setHotelDest(e.target.value);
                        setShowHotelMenu(true);
                      }}
                      placeholder="e.g. Goa, Jaipur, Dubai"
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface pl-9 pr-3 text-sm text-ink-strong focus:border-accent focus:outline-none"
                    />
                  </div>
                  {showHotelMenu &&
                    hotelSuggestions.length > 0 &&
                    renderCityDropdown(hotelSuggestions, (c) => {
                      setHotelDest(c);
                      setShowHotelMenu(false);
                    })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Check-in
                    </label>
                    <input
                      type="date"
                      value={checkIn}
                      onChange={(e) => setCheckIn(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Check-out
                    </label>
                    <input
                      type="date"
                      value={checkOut}
                      min={checkIn}
                      onChange={(e) => setCheckOut(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Guests &amp; rooms
                    </label>
                    <div className="flex items-center justify-between min-h-[42px] rounded-xl border border-line bg-surface px-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setHotelGuests((g) => Math.max(1, g - 1))}
                        aria-label="Decrease guests"
                        className="h-7 w-7 rounded-lg hover:bg-surface-hover text-xs font-semibold text-ink-strong cursor-pointer"
                      >
                        −
                      </button>
                      <span className="text-[11px] font-semibold text-ink-strong tabular-nums whitespace-nowrap">
                        {hotelGuests}G · {hotelRooms}R
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = Math.min(12, hotelGuests + 1);
                          setHotelGuests(next);
                          if (next > hotelRooms * 3) setHotelRooms((r) => Math.min(6, r + 1));
                        }}
                        aria-label="Increase guests"
                        className="h-7 w-7 rounded-lg hover:bg-surface-hover text-xs font-semibold text-ink-strong cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-ink-muted mb-1">
                      Property type
                    </label>
                    <select
                      value={stayType}
                      onChange={(e) => setStayType(e.target.value as StayType)}
                      className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none cursor-pointer"
                    >
                      <option value="any">Any stay</option>
                      <option value="hotel">Hotel</option>
                      <option value="resort">Resort</option>
                      <option value="apartment">Apartment / Villa</option>
                      <option value="hostel">Hostel</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {formError && (
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-400">
                {formError}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleFetchGuide()}
                disabled={guideLoading}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-accent px-4 text-xs font-semibold text-white hover:bg-accent-hover active:scale-[0.98] disabled:opacity-60 transition cursor-pointer"
              >
                {guideLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  Get{" "}
                  {activeTab === "railways"
                    ? "Train"
                    : activeTab === "bus"
                      ? "Bus"
                      : activeTab === "hotels"
                        ? "Stay"
                        : "Route"}{" "}
                  Guide
                </span>
              </button>

              {onCreateAlarm && (
                <button
                  type="button"
                  onClick={handleSaveReminder}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-xs font-medium text-ink-strong hover:bg-surface-hover active:scale-[0.98] transition cursor-pointer"
                >
                  {reminderSaved ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-500" />
                      <span>Reminder Added</span>
                    </>
                  ) : (
                    <>
                      <AlarmClock className="w-4 h-4 text-accent-text" />
                      <span>Set Reminder Alarm</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Booking Portals Grid */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink-strong">
                {activeTab === "railways"
                  ? "Book railway tickets"
                  : activeTab === "bus"
                    ? "Book bus tickets"
                    : activeTab === "hotels"
                      ? "Compare & book hotels"
                      : "Compare live fares & book flight"}
              </h3>
              <span className="text-xs text-ink-muted">
                Opens in Rk Ai · Payment completes securely on the booking site
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {portalLinks.map((portal) => (
                <button
                  key={portal.id}
                  type="button"
                  onClick={() => handleOpenPortal(portal)}
                  className="group text-left rounded-2xl border border-line bg-surface p-3.5 hover:border-accent-line hover:bg-surface-hover/60 active:scale-[0.99] transition cursor-pointer flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-ink-strong group-hover:text-accent-text transition-colors">
                        {portal.name}
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-ink-muted group-hover:text-accent-text shrink-0" />
                    </div>
                    <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                      {portal.description}
                    </p>
                  </div>
                  <div className="text-[11px] font-medium text-accent-text">
                    {portal.accentLabel} →
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Live AI Guide */}
          {(guideLoading || guideText) && (
            <div className="rounded-2xl border border-accent-line bg-surface p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-accent-text">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Guide · {guideLabel}</span>
                  {guideLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                </div>
                {onSendToChat && guideText && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendToChat(`Help me plan details for my ${activeTab} booking: ${guideLabel}`);
                      onClose();
                    }}
                    className="text-xs font-medium text-accent-text hover:underline cursor-pointer"
                  >
                    Continue in Chat →
                  </button>
                )}
              </div>
              <div className="text-sm text-ink leading-relaxed whitespace-pre-wrap">
                {guideText || "Looking up routes, operators & booking tips..."}
              </div>
            </div>
          )}

          {/* Recent Saved Bookings */}
          {recentItems.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <History className="w-3.5 h-3.5" />
                <span>Recent booking searches</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {recentItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2 hover:border-accent-line transition"
                  >
                    <button
                      type="button"
                      onClick={() => handleApplyRecent(item)}
                      className="text-left min-w-0 flex-1 cursor-pointer flex items-center gap-2.5"
                    >
                      <span className="text-accent-text shrink-0">
                        {item.tab === "railways" ? (
                          <TrainFront className="w-4 h-4" />
                        ) : item.tab === "bus" ? (
                          <Bus className="w-4 h-4" />
                        ) : item.tab === "hotels" ? (
                          <BedDouble className="w-4 h-4" />
                        ) : (
                          <Plane className="w-4 h-4" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-ink-strong truncate">
                          {item.label}
                        </div>
                        <div className="text-[11px] text-ink-muted tabular-nums flex items-center gap-1">
                          <Calendar className="w-3 h-3 shrink-0" />
                          <span>{item.sublabel}</span>
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRecentItems((prev) => prev.filter((r) => r.id !== item.id))
                      }
                      aria-label="Remove saved search"
                      className="p-1.5 rounded-lg text-ink-muted hover:text-rose-500 hover:bg-surface-hover cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-line bg-surface-raised px-5 py-3 flex items-center justify-between gap-3 text-xs text-ink-muted">
          <span className="truncate">
            All tickets &amp; stays are booked securely on the official provider websites.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-4 rounded-xl border border-line bg-surface font-medium text-ink hover:bg-surface-hover transition cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
