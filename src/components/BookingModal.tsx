import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock,
  ArrowLeft,
  ArrowLeftRight,
  BedDouble,
  Briefcase,
  Bus,
  Calendar,
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  History,
  Loader2,
  MapPin,
  Plane,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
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
import {
  calculateNights,
  exportBookingTicketPDF,
  formatINR,
  generateBookingPnr,
  generateBusOptions,
  generateFlightOptions,
  generateHotelOptions,
  generateRailOptions,
  loadSavedBookings,
  persistSavedBookings,
  type BookingOptionItem,
  type BookingRecord,
  type FareOption,
  type TravelerInput,
} from "../utils/bookingInventory";
import type { AlarmItem } from "../types/chat";
import { BookingSeatPicker } from "./BookingSeatPicker";
import { BookingTicketCard } from "./BookingTicketCard";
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

type BookingMode = "book" | "my_bookings";
type BookingStep = "search" | "select" | "details" | "ticket";
type SortBy = "price" | "duration" | "earliest" | "rating";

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

const QUICK_ROUTES: Record<BookingTab, Array<{ label: string; from?: string; to?: string; dest?: string }>> = {
  railways: [
    { label: "Delhi → Jaipur", from: "New Delhi", to: "Jaipur" },
    { label: "Mumbai → Ahmedabad", from: "Mumbai", to: "Ahmedabad" },
    { label: "Bengaluru → Chennai", from: "Bengaluru", to: "Chennai" },
  ],
  bus: [
    { label: "Mumbai → Pune", from: "Mumbai", to: "Pune" },
    { label: "Bengaluru → Goa", from: "Bengaluru", to: "Goa" },
    { label: "Delhi → Manali", from: "New Delhi", to: "Manali" },
  ],
  flights: [
    { label: "DEL → BOM", from: "New Delhi (DEL)", to: "Mumbai (BOM)" },
    { label: "BLR → GOI", from: "Bengaluru (BLR)", to: "Goa (GOI)" },
    { label: "DEL → DXB", from: "New Delhi (DEL)", to: "Dubai (DXB)" },
  ],
  hotels: [
    { label: "Goa", dest: "Goa" },
    { label: "Jaipur", dest: "Jaipur" },
    { label: "Dubai", dest: "Dubai" },
  ],
};

function parseTimeToMins(t: string): number {
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  prefill,
  onCreateAlarm,
  onSendToChat,
}) => {
  const { openLink } = useInAppBrowser();
  const [mode, setMode] = useState<BookingMode>("book");
  const [step, setStep] = useState<BookingStep>("search");
  const [activeTab, setActiveTab] = useState<BookingTab>("flights");

  // Flight state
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

  // Selection & Checkout state
  const [results, setResults] = useState<BookingOptionItem[]>([]);
  const [sortBy, setSortBy] = useState<SortBy>("price");
  const [filterFlag, setFilterFlag] = useState<"all" | "primary" | "refundable" | "top">("all");
  const [selectedOption, setSelectedOption] = useState<BookingOptionItem | null>(null);
  const [selectedFare, setSelectedFare] = useState<FareOption | null>(null);
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [boardingPoint, setBoardingPoint] = useState("");
  const [droppingPoint, setDroppingPoint] = useState("");
  const [travelers, setTravelers] = useState<TravelerInput[]>([
    { fullName: "", age: "", gender: "Male" },
  ]);
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [specialRequest, setSpecialRequest] = useState("");
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<string | null>(null);
  const [promoMsg, setPromoMsg] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRecord | null>(null);

  // Saved bookings & My Bookings state
  const [savedBookings, setSavedBookings] = useState<BookingRecord[]>(loadSavedBookings);
  const [bookingFilter, setBookingFilter] = useState<"all" | "confirmed" | "cancelled">("all");
  const [viewingTicket, setViewingTicket] = useState<BookingRecord | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  // Guide, recents, alarms, validation
  const [recentItems, setRecentItems] = useState<RecentBookingItem[]>(loadRecentBookings);
  const [guideText, setGuideText] = useState("");
  const [guideLoading, setGuideLoading] = useState(false);
  const [guideLabel, setGuideLabel] = useState("");
  const [reminderSavedId, setReminderSavedId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showOfficialOnSearch, setShowOfficialOnSearch] = useState(false);

  const guideAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (prefill) {
      setMode("book");
      setStep("search");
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
    setFormError(null);
    setReminderSavedId(null);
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
      localStorage.setItem(STORAGE_BOOKING_KEY, JSON.stringify(recentItems.slice(0, 6)));
    } catch {
      // ignore storage error
    }
  }, [recentItems]);

  useEffect(() => {
    persistSavedBookings(savedBookings);
  }, [savedBookings]);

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

  const filteredResults = useMemo(() => {
    let list = [...results];
    if (filterFlag === "primary") {
      list = list.filter((r) =>
        activeTab === "flights"
          ? r.isNonstop
          : activeTab === "hotels"
            ? (r.stars ?? 0) >= 4
            : r.isAc
      );
    } else if (filterFlag === "refundable") {
      list = list.filter((r) => r.refundable);
    } else if (filterFlag === "top") {
      list = list.filter((r) => r.rating >= 4.5);
    }

    if (sortBy === "price") list.sort((a, b) => a.basePrice - b.basePrice);
    else if (sortBy === "duration") list.sort((a, b) => a.durationMins - b.durationMins);
    else if (sortBy === "earliest")
      list.sort((a, b) => parseTimeToMins(a.departTime) - parseTimeToMins(b.departTime));
    else if (sortBy === "rating") list.sort((a, b) => b.rating - a.rating);
    return list;
  }, [results, filterFlag, sortBy, activeTab]);

  const activePaxCount =
    activeTab === "railways"
      ? railPax
      : activeTab === "bus"
        ? busPax
        : activeTab === "flights"
          ? flightPax
          : hotelGuests;

  const fareMath = useMemo(() => {
    if (!selectedOption || !selectedFare) {
      return { baseTotal: 0, taxes: 0, discount: 0, grandTotal: 0, nights: 1 };
    }
    const nights = activeTab === "hotels" ? calculateNights(checkIn, checkOut) : 1;
    const roundMult = activeTab === "flights" && tripType === "roundtrip" ? 1.85 : 1;
    const baseTotal =
      activeTab === "hotels"
        ? Math.round(selectedFare.price * nights * hotelRooms)
        : Math.round(selectedFare.price * activePaxCount * roundMult);
    const taxRate = activeTab === "hotels" ? 0.12 : activeTab === "flights" ? 0.12 : 0.05;
    const taxes = Math.round(baseTotal * taxRate);
    let discount = 0;
    if (appliedPromo === "RKTRAVEL") {
      discount = Math.min(500, Math.round(baseTotal * 0.1));
    } else if (appliedPromo === "FIRSTTRIP") {
      discount = Math.min(250, Math.round(baseTotal * 0.25));
    }
    return {
      baseTotal,
      taxes,
      discount,
      grandTotal: Math.max(0, baseTotal + taxes - discount),
      nights,
    };
  }, [
    selectedOption,
    selectedFare,
    activeTab,
    checkIn,
    checkOut,
    hotelRooms,
    activePaxCount,
    tripType,
    appliedPromo,
  ]);

  const upcomingCount = useMemo(
    () => savedBookings.filter((b) => b.status === "confirmed").length,
    [savedBookings]
  );

  const visibleBookings = useMemo(() => {
    if (bookingFilter === "all") return savedBookings;
    return savedBookings.filter((b) => b.status === bookingFilter);
  }, [savedBookings, bookingFilter]);

  if (!isOpen) return null;

  const getCurrentSummary = () => {
    if (activeTab === "railways") {
      return {
        valid: Boolean(railFrom.trim() && railTo.trim()),
        title: `${railFrom.trim()} → ${railTo.trim()}`,
        from: railFrom.trim(),
        to: railTo.trim(),
        date: railDate,
        endDate: undefined as string | undefined,
        alarmLabel: `Train boarding reminder: ${railFrom} → ${railTo}`,
        guidePrompt: `Give a crisp, practical train booking guide for traveling by railway from ${railFrom} to ${railTo} on ${railDate} (${railClass} class, ${railPax} passenger(s)). Include: popular trains, typical duration, major stations, and Tatkal/booking tips. Do not invent fake live seat numbers.`,
      };
    }
    if (activeTab === "bus") {
      return {
        valid: Boolean(busFrom.trim() && busTo.trim()),
        title: `${busFrom.trim()} → ${busTo.trim()}`,
        from: busFrom.trim(),
        to: busTo.trim(),
        date: busDate,
        endDate: undefined as string | undefined,
        alarmLabel: `Bus boarding reminder: ${busFrom} → ${busTo}`,
        guidePrompt: `Give a crisp, practical intercity bus travel guide from ${busFrom} to ${busTo} on ${busDate} (${busPref.replace("_", " ")}, ${busPax} seat(s)). Include: major operators, typical duration, common boarding points, and booking tips.`,
      };
    }
    if (activeTab === "hotels") {
      return {
        valid: Boolean(hotelDest.trim()),
        title: hotelDest.trim(),
        from: undefined as string | undefined,
        to: undefined as string | undefined,
        date: checkIn,
        endDate: checkOut,
        alarmLabel: `Hotel check-in reminder: ${hotelDest}`,
        guidePrompt: `Give a crisp, practical hotel stay guide for ${hotelDest} from ${checkIn} to ${checkOut} (${hotelGuests} guest(s), ${hotelRooms} room(s), type: ${stayType}). Include: best neighborhoods/areas, budget vs luxury tips, and cancellation advice.`,
      };
    }
    return {
      valid: Boolean(flightFrom.trim() && flightTo.trim()),
      title: `${flightFrom.trim()} → ${flightTo.trim()}`,
      from: flightFrom.trim(),
      to: flightTo.trim(),
      date: flightDepart,
      endDate: tripType === "roundtrip" ? flightReturn : undefined,
      alarmLabel: `Flight check-in reminder: ${flightFrom} → ${flightTo}`,
      guidePrompt: `Give a crisp, practical flight booking guide from ${flightFrom} to ${flightTo} on ${flightDepart}${
        tripType === "roundtrip" ? ` returning ${flightReturn}` : " (one-way)"
      } for ${flightPax} passenger(s) in ${flightCabin} class. Include: major airlines, typical flight duration, and fare/baggage tips.`,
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
      from: info.from,
      to: info.to,
      destination: activeTab === "hotels" ? hotelDest.trim() : undefined,
      date: info.date,
      endDate: info.endDate,
      savedAt: Date.now(),
    };
    setRecentItems((prev) => {
      const deduped = prev.filter(
        (r) =>
          !(
            r.tab === item.tab &&
            r.label.toLowerCase() === item.label.toLowerCase() &&
            r.date === item.date
          )
      );
      return [item, ...deduped].slice(0, 6);
    });
  };

  const handleSearchOptions = () => {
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

    let generated: BookingOptionItem[] = [];
    if (activeTab === "railways") {
      generated = generateRailOptions({ from: railFrom, to: railTo, date: railDate, railClass });
    } else if (activeTab === "bus") {
      generated = generateBusOptions({ from: busFrom, to: busTo, date: busDate, preference: busPref });
    } else if (activeTab === "hotels") {
      generated = generateHotelOptions({ destination: hotelDest, checkIn, checkOut, stayType });
    } else {
      generated = generateFlightOptions({
        from: flightFrom,
        to: flightTo,
        date: flightDepart,
        cabin: flightCabin,
      });
    }

    setResults(generated);
    setSelectedOption(null);
    setSelectedFare(null);
    setSelectedSeats([]);
    setFilterFlag("all");
    setSortBy("price");
    setStep("select");
  };

  const handleExpandOption = (option: BookingOptionItem) => {
    if (selectedOption?.id === option.id) {
      return;
    }
    setSelectedOption(option);
    const defaultFare =
      activeTab === "railways"
        ? option.fareOptions.find((f) => f.id === railClass) ?? option.fareOptions[0]
        : option.fareOptions[0];
    setSelectedFare(defaultFare);
    setSelectedSeats(
      option.seatLayout === "rail_berth" ? ["Lower Berth"] : []
    );
    setBoardingPoint(option.boardingPoints?.[0] ?? "");
    setDroppingPoint(option.droppingPoints?.[0] ?? "");
    setFormError(null);
  };

  const handleProceedToDetails = () => {
    if (!selectedOption || !selectedFare) {
      setFormError("Please choose a fare / room option first.");
      return;
    }
    const needCount = activeTab === "hotels" ? 1 : activePaxCount;
    setTravelers((prev) => {
      const next = [...prev];
      while (next.length < needCount) {
        next.push({ fullName: "", age: "", gender: "Male" });
      }
      return next.slice(0, needCount);
    });
    setFormError(null);
    setStep("details");
  };

  const handleApplyPromo = () => {
    const code = promoInput.trim().toUpperCase();
    if (code === "RKTRAVEL") {
      setAppliedPromo("RKTRAVEL");
      setPromoMsg("RKTRAVEL applied — 10% off (up to ₹500)");
    } else if (code === "FIRSTTRIP") {
      setAppliedPromo("FIRSTTRIP");
      setPromoMsg("FIRSTTRIP applied — up to ₹250 off");
    } else {
      setAppliedPromo(null);
      setPromoMsg("Try RKTRAVEL or FIRSTTRIP");
    }
  };

  const handleConfirmBooking = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOption || !selectedFare) return;

    const primaryName = travelers[0]?.fullName.trim();
    if (!primaryName) {
      setFormError("Please enter the primary traveler / guest full name.");
      return;
    }
    if (!contactEmail.trim() || !contactEmail.includes("@")) {
      setFormError("Please enter a valid contact email for the e-ticket.");
      return;
    }
    if (contactPhone.trim().length < 7) {
      setFormError("Please enter a valid contact phone number.");
      return;
    }

    setFormError(null);
    const info = getCurrentSummary();
    const officialUrl = portalLinks[0]?.url || "https://www.google.com/travel/";
    const record: BookingRecord = {
      id: `bkrec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pnr: generateBookingPnr(activeTab),
      tab: activeTab,
      status: "confirmed",
      provider: selectedOption.provider,
      code: selectedOption.code,
      title: selectedOption.title,
      routeLabel:
        activeTab === "hotels"
          ? `${hotelDest.trim()} (${calculateNights(checkIn, checkOut)} night(s))`
          : `${selectedOption.fromLabel} → ${selectedOption.toLabel}`,
      from: activeTab === "hotels" ? undefined : selectedOption.fromLabel,
      to: activeTab === "hotels" ? undefined : selectedOption.toLabel,
      destination: activeTab === "hotels" ? hotelDest.trim() : undefined,
      date: info.date,
      endDate: info.endDate,
      departTime: selectedOption.departTime,
      arriveTime: selectedOption.arriveTime,
      duration: selectedOption.duration,
      fareLabel: selectedFare.label,
      selectedSeats,
      boardingPoint: boardingPoint || undefined,
      droppingPoint: droppingPoint || undefined,
      travelers: travelers.map((t) => ({
        fullName: t.fullName.trim() || "Guest",
        age: t.age.trim(),
        gender: t.gender,
      })),
      guestsCount: activePaxCount,
      roomsCount: activeTab === "hotels" ? hotelRooms : undefined,
      contactEmail: contactEmail.trim(),
      contactPhone: contactPhone.trim(),
      specialRequest: specialRequest.trim() || undefined,
      baseTotal: fareMath.baseTotal,
      taxes: fareMath.taxes,
      discount: fareMath.discount,
      promoCode: appliedPromo ?? undefined,
      grandTotal: fareMath.grandTotal,
      officialUrl,
      bookedAt: Date.now(),
    };

    setSavedBookings((prev) => [record, ...prev]);
    setConfirmedBooking(record);
    setStep("ticket");
  };

  const handleSaveReminderForBooking = (booking: BookingRecord) => {
    if (!onCreateAlarm) return;
    const prefix =
      booking.tab === "hotels"
        ? "Hotel check-in"
        : booking.tab === "railways"
          ? "Train boarding"
          : booking.tab === "bus"
            ? "Bus boarding"
            : "Flight check-in";
    onCreateAlarm({
      label: `${prefix} (${booking.pnr}): ${booking.title}`,
      time: "08:00",
      date: booking.date,
      repeatDaily: false,
      enabled: true,
      tone: "chime",
    });
    setReminderSavedId(booking.id);
    setTimeout(() => setReminderSavedId(null), 3000);
  };

  const handleSaveSearchReminder = () => {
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
    setReminderSavedId("search");
    setTimeout(() => setReminderSavedId(null), 3000);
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
        setFormError("Could not load live guide right now.");
      }
    } finally {
      if (guideAbortRef.current === controller) {
        setGuideLoading(false);
      }
    }
  };

  const handleApplyRecent = (item: RecentBookingItem) => {
    setActiveTab(item.tab);
    setStep("search");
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

  const handleCancelBooking = (id: string) => {
    setSavedBookings((prev) =>
      prev.map((b) => (b.id === id ? { ...b, status: "cancelled" } : b))
    );
    setConfirmCancelId(null);
    if (viewingTicket?.id === id) {
      setViewingTicket((curr) => (curr ? { ...curr, status: "cancelled" } : null));
    }
    if (confirmedBooking?.id === id) {
      setConfirmedBooking((curr) => (curr ? { ...curr, status: "cancelled" } : null));
    }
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

  const stepOrder: Array<{ id: BookingStep; label: string }> = [
    { id: "search", label: "Search" },
    { id: "select", label: "Select" },
    { id: "details", label: "Details" },
    { id: "ticket", label: "E-Ticket" },
  ];
  const currentStepIdx = stepOrder.findIndex((s) => s.id === step);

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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 sm:px-5 py-3.5 bg-surface-raised">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
              <Ticket className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="booking-modal-title"
                className="font-display text-base font-semibold text-ink-strong truncate"
              >
                Travel Booking Hub
              </h2>
              <p className="text-[11px] text-ink-muted truncate">
                Search, pick seats/rooms &amp; generate e-tickets in-app (demo fares)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center rounded-xl border border-line bg-surface p-0.5">
              <button
                type="button"
                onClick={() => {
                  setMode("book");
                  setViewingTicket(null);
                }}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  mode === "book"
                    ? "bg-accent text-white shadow-xs"
                    : "text-ink-muted hover:text-ink-strong"
                }`}
              >
                Book Trip
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("my_bookings");
                  setViewingTicket(null);
                  setConfirmCancelId(null);
                }}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                  mode === "my_bookings"
                    ? "bg-accent text-white shadow-xs"
                    : "text-ink-muted hover:text-ink-strong"
                }`}
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>My Bookings</span>
                {upcomingCount > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                      mode === "my_bookings"
                        ? "bg-white/20 text-white"
                        : "bg-accent-soft text-accent-text"
                    }`}
                  >
                    {upcomingCount}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Booking window"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-muted hover:bg-surface-hover cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Category Tabs + Step Bar (when in Book Trip mode) */}
        {mode === "book" && (
          <div className="border-b border-line bg-surface px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {TAB_ITEMS.map((t) => {
                const selected = activeTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(t.id);
                      setStep("search");
                      setFormError(null);
                      setGuideText("");
                      setSelectedOption(null);
                      setSelectedFare(null);
                    }}
                    className={`min-h-[36px] flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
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

            {/* Step Indicator */}
            <div className="hidden md:flex items-center gap-1.5 text-[11px]">
              {stepOrder.map((s, idx) => {
                const active = idx === currentStepIdx;
                const done = idx < currentStepIdx;
                return (
                  <React.Fragment key={s.id}>
                    <button
                      type="button"
                      disabled={!done && !active}
                      onClick={() => {
                        if (done) setStep(s.id);
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-medium transition ${
                        active
                          ? "bg-accent-soft text-accent-text font-semibold"
                          : done
                            ? "text-emerald-600 dark:text-emerald-400 hover:bg-surface-hover cursor-pointer"
                            : "text-ink-muted/60 cursor-default"
                      }`}
                    >
                      <span className="tabular-nums">{idx + 1}.</span>
                      <span>{s.label}</span>
                    </button>
                    {idx < stepOrder.length - 1 && (
                      <ChevronRight className="w-3 h-3 text-ink-muted/40" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Scrollable Area */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
          {/* ================================================================ */}
          {/* MODE: MY BOOKINGS                                                */}
          {/* ================================================================ */}
          {mode === "my_bookings" ? (
            viewingTicket ? (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => setViewingTicket(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-text hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to My Bookings
                </button>
                <BookingTicketCard
                  booking={viewingTicket}
                  onSetAlarm={
                    onCreateAlarm
                      ? () => handleSaveReminderForBooking(viewingTicket)
                      : undefined
                  }
                  alarmSaved={reminderSavedId === viewingTicket.id}
                  onOpenOfficialSite={() =>
                    openLink(viewingTicket.officialUrl, `${viewingTicket.provider} Checkout`)
                  }
                  onCancel={() => handleCancelBooking(viewingTicket.id)}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(["all", "confirmed", "cancelled"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setBookingFilter(f)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition cursor-pointer ${
                          bookingFilter === f
                            ? "bg-accent text-white"
                            : "border border-line bg-surface text-ink-muted hover:text-ink-strong"
                        }`}
                      >
                        {f === "confirmed" ? "Upcoming" : f}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("book");
                      setStep("search");
                    }}
                    className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-accent-soft border border-accent-line px-3 text-xs font-semibold text-accent-text hover:opacity-90 cursor-pointer"
                  >
                    + New Booking
                  </button>
                </div>

                {visibleBookings.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-line bg-surface-raised/40 p-10 text-center space-y-2">
                    <Briefcase className="w-8 h-8 mx-auto text-ink-muted/60" />
                    <div className="text-sm font-semibold text-ink-strong">No bookings found</div>
                    <p className="text-xs text-ink-muted max-w-sm mx-auto">
                      Search trains, buses, flights, or hotels in the <strong>Book Trip</strong> tab to create an in-app reservation and downloadable e-ticket.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleBookings.map((b) => {
                      const Icon =
                        b.tab === "railways"
                          ? TrainFront
                          : b.tab === "bus"
                            ? Bus
                            : b.tab === "hotels"
                              ? BedDouble
                              : Plane;
                      const isCancelled = b.status === "cancelled";
                      return (
                        <div
                          key={b.id}
                          className="rounded-2xl border border-line bg-surface p-4 space-y-3 hover:border-accent-line transition"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent-soft text-accent-text shrink-0">
                                <Icon className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-semibold text-ink-strong truncate">
                                    {b.title}
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                      isCancelled
                                        ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                                        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                    }`}
                                  >
                                    {isCancelled ? "Cancelled" : "Confirmed"}
                                  </span>
                                </div>
                                <div className="text-xs text-ink-muted mt-0.5">
                                  {b.routeLabel} · {b.date}
                                  {b.endDate ? ` – ${b.endDate}` : ""} · {b.fareLabel}
                                </div>
                                <div className="text-[11px] font-mono text-ink-muted mt-0.5">
                                  PNR: <strong className="text-ink-strong">{b.pnr}</strong>
                                  {b.selectedSeats.length > 0 && ` · Seats: ${b.selectedSeats.join(", ")}`}
                                </div>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-sm font-bold text-ink-strong tabular-nums">
                                {formatINR(b.grandTotal)}
                              </div>
                              <div className="text-[10px] text-ink-muted">Demo fare</div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-line">
                            <button
                              type="button"
                              onClick={() => setViewingTicket(b)}
                              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-semibold text-white hover:bg-accent-hover cursor-pointer"
                            >
                              <Ticket className="w-3.5 h-3.5" />
                              View Ticket
                            </button>
                            <button
                              type="button"
                              onClick={() => exportBookingTicketPDF(b)}
                              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink-strong hover:bg-surface-hover cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5 text-accent-text" />
                              PDF
                            </button>
                            {!isCancelled && onCreateAlarm && (
                              <button
                                type="button"
                                onClick={() => handleSaveReminderForBooking(b)}
                                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-raised px-3 text-xs font-medium text-ink-strong hover:bg-surface-hover cursor-pointer"
                              >
                                <AlarmClock className="w-3.5 h-3.5 text-accent-text" />
                                {reminderSavedId === b.id ? "Saved!" : "Alarm"}
                              </button>
                            )}
                            {!isCancelled && (
                              <button
                                type="button"
                                onClick={() => openLink(b.officialUrl, `${b.provider} Official`)}
                                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-accent-line bg-accent-soft px-3 text-xs font-semibold text-accent-text hover:opacity-90 cursor-pointer"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Official Site
                              </button>
                            )}

                            {!isCancelled &&
                              (confirmCancelId === b.id ? (
                                <div className="ml-auto flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleCancelBooking(b.id)}
                                    className="min-h-[32px] px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Confirm Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelId(null)}
                                    className="min-h-[32px] px-2.5 rounded-lg border border-line text-[11px] text-ink-muted cursor-pointer"
                                  >
                                    Keep
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelId(b.id)}
                                  className="ml-auto min-h-[34px] px-3 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )
          ) : step === "search" ? (
            /* ================================================================ */
            /* STEP 1: SEARCH                                                   */
            /* ================================================================ */
            <>
              <div className="rounded-2xl border border-line bg-surface-raised/50 p-4 space-y-4">
                {/* Popular quick routes */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-ink-muted mr-1">Popular:</span>
                  {QUICK_ROUTES[activeTab].map((r) => (
                    <button
                      key={r.label}
                      type="button"
                      onClick={() => {
                        if (activeTab === "railways" && r.from && r.to) {
                          setRailFrom(r.from);
                          setRailTo(r.to);
                        } else if (activeTab === "bus" && r.from && r.to) {
                          setBusFrom(r.from);
                          setBusTo(r.to);
                        } else if (activeTab === "flights" && r.from && r.to) {
                          setFlightFrom(r.from);
                          setFlightTo(r.to);
                        } else if (activeTab === "hotels" && r.dest) {
                          setHotelDest(r.dest);
                        }
                      }}
                      className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent-line hover:text-accent-text transition cursor-pointer"
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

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
                        className="min-h-[42px] min-w-[42px] mx-auto flex items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:text-accent-text transition cursor-pointer"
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
                          Travel class
                        </label>
                        <select
                          value={railClass}
                          onChange={(e) => setRailClass(e.target.value as RailClass)}
                          className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none"
                        >
                          <option value="SL">Sleeper (SL)</option>
                          <option value="3A">AC 3 Tier (3A)</option>
                          <option value="2A">AC 2 Tier (2A)</option>
                          <option value="1A">AC First Class (1A)</option>
                          <option value="CC">AC Chair Car (CC)</option>
                          <option value="EC">Exec. Chair Car (EC)</option>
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
                          <span className="flex items-center gap-1 text-xs font-semibold text-ink-strong tabular-nums">
                            <Users className="w-3.5 h-3.5 text-ink-muted" />
                            {railPax}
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
                          Leaving from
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
                        className="min-h-[42px] min-w-[42px] mx-auto flex items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:text-accent-text transition cursor-pointer"
                      >
                        <ArrowLeftRight className="w-4 h-4" />
                      </button>
                      <div className="relative">
                        <label className="block text-xs font-medium text-ink-muted mb-1">
                          Going to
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
                          Bus preference
                        </label>
                        <select
                          value={busPref}
                          onChange={(e) => setBusPref(e.target.value as BusPreference)}
                          className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none"
                        >
                          <option value="any">Any bus</option>
                          <option value="ac_sleeper">AC Sleeper</option>
                          <option value="ac_seater">AC Seater</option>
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
                          <span className="flex items-center gap-1 text-xs font-semibold text-ink-strong tabular-nums">
                            <Users className="w-3.5 h-3.5 text-ink-muted" />
                            {busPax}
                          </span>
                          <button
                            type="button"
                            onClick={() => setBusPax((p) => Math.min(6, p + 1))}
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
                    <div className="flex items-center gap-1.5 rounded-xl bg-surface p-0.5 border border-line w-fit">
                      <button
                        type="button"
                        onClick={() => setTripType("oneway")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          tripType === "oneway" ? "bg-accent text-white" : "text-ink-muted hover:text-ink-strong"
                        }`}
                      >
                        One-way
                      </button>
                      <button
                        type="button"
                        onClick={() => setTripType("roundtrip")}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          tripType === "roundtrip" ? "bg-accent text-white" : "text-ink-muted hover:text-ink-strong"
                        }`}
                      >
                        Round-trip
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
                      <div className="relative">
                        <label className="block text-xs font-medium text-ink-muted mb-1">
                          From (city or airport)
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
                        className="min-h-[42px] min-w-[42px] mx-auto flex items-center justify-center rounded-xl border border-line bg-surface text-ink-muted hover:text-accent-text transition cursor-pointer"
                      >
                        <ArrowLeftRight className="w-4 h-4" />
                      </button>
                      <div className="relative">
                        <label className="block text-xs font-medium text-ink-muted mb-1">
                          To (city or airport)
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
                          className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none"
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
                          className="w-full min-h-[42px] rounded-xl border border-line bg-surface px-3 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none"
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

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleSearchOptions}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-accent px-5 text-xs sm:text-sm font-semibold text-white hover:bg-accent-hover active:scale-[0.98] transition cursor-pointer shadow-xs"
                  >
                    <Search className="w-4 h-4" />
                    <span>
                      Search &amp; Book{" "}
                      {activeTab === "railways"
                        ? "Trains"
                        : activeTab === "bus"
                          ? "Buses"
                          : activeTab === "hotels"
                            ? "Hotels"
                            : "Flights"}{" "}
                      in App
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleFetchGuide()}
                    disabled={guideLoading}
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-accent-line bg-accent-soft px-3.5 text-xs font-semibold text-accent-text hover:opacity-90 disabled:opacity-60 transition cursor-pointer"
                  >
                    {guideLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>AI Guide</span>
                  </button>

                  {onCreateAlarm && (
                    <button
                      type="button"
                      onClick={handleSaveSearchReminder}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-xs font-medium text-ink-strong hover:bg-surface-hover transition cursor-pointer"
                    >
                      {reminderSavedId === "search" ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-500" />
                          <span>Alarm Added</span>
                        </>
                      ) : (
                        <>
                          <AlarmClock className="w-4 h-4 text-accent-text" />
                          <span>Set Reminder</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Honest In-App vs Official Checkout Notice */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised/40 px-3.5 py-2.5 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-accent-text shrink-0" />
                  In-app booking uses sample fares &amp; saves your e-ticket locally. No real payment is charged.
                </span>
                <button
                  type="button"
                  onClick={() => setShowOfficialOnSearch((v) => !v)}
                  className="text-accent-text font-semibold hover:underline cursor-pointer whitespace-nowrap"
                >
                  {showOfficialOnSearch ? "Hide official sites" : "Compare official sites"}
                </button>
              </div>

              {showOfficialOnSearch && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {portalLinks.map((portal) => (
                    <button
                      key={portal.id}
                      type="button"
                      onClick={() => handleOpenPortal(portal)}
                      className="group text-left rounded-2xl border border-line bg-surface p-3.5 hover:border-accent-line hover:bg-surface-hover/60 transition cursor-pointer flex flex-col justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-ink-strong group-hover:text-accent-text">
                            {portal.name}
                          </span>
                          <ExternalLink className="w-3.5 h-3.5 text-ink-muted group-hover:text-accent-text shrink-0" />
                        </div>
                        <p className="text-xs text-ink-muted mt-1">{portal.description}</p>
                      </div>
                      <div className="text-[11px] font-medium text-accent-text">
                        {portal.accentLabel} →
                      </div>
                    </button>
                  ))}
                </div>
              )}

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

              {/* Recent Searches */}
              {recentItems.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                    <History className="w-3.5 h-3.5" />
                    <span>Recent searches</span>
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
            </>
          ) : step === "select" ? (
            /* ================================================================ */
            /* STEP 2: SELECT OPTION + FARE / SEAT / ROOM                       */
            /* ================================================================ */
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setStep("search")}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-text hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Modify Search
                </button>
                <div className="text-xs text-ink-muted">
                  <strong className="text-ink-strong">{getCurrentSummary().title}</strong> ·{" "}
                  {getCurrentSummary().date}
                  {activeTab === "hotels" ? ` (${calculateNights(checkIn, checkOut)} nights)` : ""} ·{" "}
                  <span className="text-accent-text font-medium">{filteredResults.length} options</span>
                </div>
              </div>

              {/* Filters & Sort */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-raised/60 p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: "all", label: "All" },
                    {
                      id: "primary",
                      label:
                        activeTab === "flights"
                          ? "Nonstop"
                          : activeTab === "hotels"
                            ? "4★ & Above"
                            : "AC Only",
                    },
                    { id: "refundable", label: "Free Cancel / Refund" },
                    { id: "top", label: "Top Rated 4.5+" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFilterFlag(f.id as typeof filterFlag)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                        filterFlag === f.id
                          ? "bg-accent text-white"
                          : "bg-surface border border-line text-ink-muted hover:text-ink-strong"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  aria-label="Sort results"
                  className="min-h-[32px] rounded-lg border border-line bg-surface px-2.5 text-xs font-medium text-ink-strong focus:border-accent focus:outline-none"
                >
                  <option value="price">Sort: Lowest Price</option>
                  <option value="duration">Sort: Fastest / Shortest</option>
                  <option value="earliest">Sort: Earliest Departure</option>
                  <option value="rating">Sort: Highest Rated</option>
                </select>
              </div>

              {filteredResults.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-ink-muted">
                  No options match this filter. Try selecting <strong>All</strong>.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredResults.map((opt) => {
                    const isExpanded = selectedOption?.id === opt.id;
                    return (
                      <div
                        key={opt.id}
                        className={`rounded-2xl border transition overflow-hidden ${
                          isExpanded
                            ? "border-accent bg-surface shadow-md"
                            : "border-line bg-surface hover:border-accent-line"
                        }`}
                      >
                        {/* Card Summary Row */}
                        <button
                          type="button"
                          onClick={() => handleExpandOption(opt)}
                          className="w-full p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-ink-strong truncate">
                                {opt.title}
                              </span>
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                                <Star className="w-3 h-3 fill-current" />
                                {opt.rating.toFixed(1)}
                              </span>
                              {opt.badges.slice(0, 2).map((b) => (
                                <span
                                  key={b}
                                  className="rounded-md bg-accent-soft px-2 py-0.5 text-[10px] font-semibold text-accent-text"
                                >
                                  {b}
                                </span>
                              ))}
                            </div>
                            <div className="text-xs text-ink-muted">{opt.subtitle}</div>
                            {activeTab !== "hotels" ? (
                              <div className="flex items-center gap-3 text-xs pt-0.5">
                                <span className="font-mono font-bold text-ink-strong text-sm tabular-nums">
                                  {opt.departTime}
                                </span>
                                <span className="text-ink-muted">
                                  —— {opt.duration}
                                  {opt.stopsLabel ? ` · ${opt.stopsLabel}` : ""} ——
                                </span>
                                <span className="font-mono font-bold text-ink-strong text-sm tabular-nums">
                                  {opt.arriveTime}
                                </span>
                              </div>
                            ) : (
                              <div className="flex flex-wrap gap-1.5 pt-0.5">
                                {opt.amenities.slice(0, 4).map((am) => (
                                  <span
                                    key={am}
                                    className="text-[11px] text-ink-muted bg-surface-raised rounded-md px-2 py-0.5"
                                  >
                                    {am}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-line">
                            <div className="text-right">
                              <div className="text-base font-bold text-ink-strong tabular-nums">
                                {formatINR(opt.basePrice)}
                              </div>
                              <div className="text-[10px] text-ink-muted">
                                {activeTab === "hotels" ? "per night · est." : "per traveler · est."}
                              </div>
                            </div>
                            <span
                              className={`min-h-[34px] inline-flex items-center px-3.5 rounded-xl text-xs font-semibold transition ${
                                isExpanded
                                  ? "bg-accent text-white"
                                  : "bg-accent-soft text-accent-text"
                              }`}
                            >
                              {isExpanded ? "Selected" : "Select"}
                            </span>
                          </div>
                        </button>

                        {/* Expanded Fare, Room & Seat Picker */}
                        {isExpanded && (
                          <div className="border-t border-line bg-surface-raised/35 p-4 space-y-4">
                            <div className="space-y-2">
                              <div className="text-xs font-semibold text-ink-strong">
                                {activeTab === "hotels"
                                  ? "Choose Room Type"
                                  : activeTab === "railways"
                                    ? "Choose Coach Class"
                                    : "Choose Fare Option"}
                              </div>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                {opt.fareOptions.map((fare) => {
                                  const active = selectedFare?.id === fare.id;
                                  return (
                                    <button
                                      key={fare.id}
                                      type="button"
                                      onClick={() => setSelectedFare(fare)}
                                      className={`text-left rounded-xl border p-3 transition cursor-pointer flex flex-col justify-between gap-2 ${
                                        active
                                          ? "border-accent bg-accent-soft/50 shadow-xs"
                                          : "border-line bg-surface hover:border-accent-line"
                                      }`}
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-xs font-bold text-ink-strong">
                                            {fare.label}
                                          </span>
                                          {fare.badge && (
                                            <span className="text-[10px] font-semibold text-accent-text">
                                              {fare.badge}
                                            </span>
                                          )}
                                        </div>
                                        <div className="text-[11px] text-ink-muted mt-0.5">
                                          {fare.subtitle}
                                        </div>
                                        <ul className="mt-1.5 space-y-0.5 text-[11px] text-ink">
                                          {fare.perks.map((p) => (
                                            <li key={p}>• {p}</li>
                                          ))}
                                        </ul>
                                      </div>
                                      <div className="flex items-baseline justify-between pt-2 border-t border-line">
                                        <span className="text-sm font-bold text-ink-strong tabular-nums">
                                          {formatINR(fare.price)}
                                        </span>
                                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                          {fare.availabilityLabel}
                                        </span>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Boarding/Dropping Points for Bus */}
                            {opt.boardingPoints && opt.droppingPoints && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[11px] font-medium text-ink-muted mb-1">
                                    Boarding point
                                  </label>
                                  <select
                                    value={boardingPoint}
                                    onChange={(e) => setBoardingPoint(e.target.value)}
                                    className="w-full min-h-[38px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                                  >
                                    {opt.boardingPoints.map((pt) => (
                                      <option key={pt} value={pt}>
                                        {pt}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-ink-muted mb-1">
                                    Dropping point
                                  </label>
                                  <select
                                    value={droppingPoint}
                                    onChange={(e) => setDroppingPoint(e.target.value)}
                                    className="w-full min-h-[38px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                                  >
                                    {opt.droppingPoints.map((pt) => (
                                      <option key={pt} value={pt}>
                                        {pt}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            )}

                            {/* Interactive Seat / Berth Picker */}
                            {opt.seatLayout && (
                              <BookingSeatPicker
                                layout={opt.seatLayout}
                                takenSeats={opt.takenSeats}
                                maxSeats={activePaxCount}
                                selectedSeats={selectedSeats}
                                onChange={setSelectedSeats}
                              />
                            )}

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
                              <div className="text-xs text-ink-muted">
                                Estimated subtotal:{" "}
                                <strong className="text-base text-ink-strong tabular-nums">
                                  {formatINR(fareMath.baseTotal)}
                                </strong>{" "}
                                <span className="text-[11px]">(+ est. taxes)</span>
                              </div>
                              <button
                                type="button"
                                onClick={handleProceedToDetails}
                                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 text-xs font-semibold text-white hover:bg-accent-hover transition cursor-pointer"
                              >
                                <span>Continue to Details</span>
                                <ChevronRight className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Subtle link to official booking sites from results */}
              <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span>Want to check live carrier pricing too?</span>
                <div className="flex flex-wrap gap-1.5">
                  {portalLinks.slice(0, 3).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleOpenPortal(p)}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-accent-line hover:text-accent-text cursor-pointer"
                    >
                      {p.name}
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : step === "details" && selectedOption && selectedFare ? (
            /* ================================================================ */
            /* STEP 3: TRAVELER DETAILS & CONFIRM                               */
            /* ================================================================ */
            <form onSubmit={handleConfirmBooking} className="space-y-4">
              <button
                type="button"
                onClick={() => setStep("select")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-text hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Selection
              </button>

              <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4 items-start">
                {/* Left Column: Travelers + Contact */}
                <div className="space-y-4">
                  <div className="rounded-2xl border border-line bg-surface-raised/40 p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-ink-strong">
                      {activeTab === "hotels" ? "Primary Guest Details" : "Passenger Details"}
                    </h3>

                    {travelers.map((tr, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-1 sm:grid-cols-[1fr_80px_110px] gap-2.5 pb-3 border-b border-line last:border-b-0 last:pb-0"
                      >
                        <div>
                          <label className="block text-[11px] text-ink-muted mb-1">
                            {idx === 0 ? "Full name *" : `Passenger ${idx + 1} name`}
                          </label>
                          <input
                            type="text"
                            required={idx === 0}
                            value={tr.fullName}
                            onChange={(e) => {
                              const v = e.target.value;
                              setTravelers((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, fullName: v } : item))
                              );
                            }}
                            placeholder="As on government ID"
                            className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-ink-muted mb-1">Age</label>
                          <input
                            type="number"
                            min={1}
                            max={120}
                            value={tr.age}
                            onChange={(e) => {
                              const v = e.target.value;
                              setTravelers((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, age: v } : item))
                              );
                            }}
                            placeholder="28"
                            className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-2.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-ink-muted mb-1">Gender</label>
                          <select
                            value={tr.gender}
                            onChange={(e) => {
                              const v = e.target.value as TravelerInput["gender"];
                              setTravelers((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, gender: v } : item))
                              );
                            }}
                            className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-2.5 text-xs text-ink-strong focus:border-accent focus:outline-none"
                          >
                            <option value="Male">Male</option>
                            <option value="Female">Female</option>
                            <option value="Other">Other</option>
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-2xl border border-line bg-surface-raised/40 p-4 space-y-3">
                    <h3 className="text-sm font-semibold text-ink-strong">Contact &amp; Preferences</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] text-ink-muted mb-1">Email address *</label>
                        <input
                          type="email"
                          required
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          placeholder="you@example.com"
                          className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-ink-muted mb-1">Phone number *</label>
                        <input
                          type="tel"
                          required
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-ink-muted mb-1">
                        Special request (optional)
                      </label>
                      <input
                        type="text"
                        value={specialRequest}
                        onChange={(e) => setSpecialRequest(e.target.value)}
                        placeholder={
                          activeTab === "hotels"
                            ? "e.g. Late check-in, quiet floor"
                            : "e.g. Vegetarian meal, wheelchair assistance"
                        }
                        className="w-full min-h-[40px] rounded-xl border border-line bg-surface px-3 text-xs text-ink-strong focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Right Column: Summary + Promo + Confirm */}
                <div className="rounded-2xl border border-line bg-surface-raised/60 p-4 space-y-3.5 lg:sticky lg:top-0">
                  <div>
                    <div className="text-xs font-bold text-ink-strong">{selectedOption.title}</div>
                    <div className="text-[11px] text-ink-muted mt-0.5">
                      {selectedFare.label} · {getCurrentSummary().date}
                    </div>
                    {selectedSeats.length > 0 && (
                      <div className="text-[11px] text-accent-text font-medium mt-0.5">
                        Seats: {selectedSeats.join(", ")}
                      </div>
                    )}
                  </div>

                  {/* Promo Code */}
                  <div className="space-y-1.5 pt-2 border-t border-line">
                    <label className="text-[11px] font-medium text-ink-muted flex items-center gap-1">
                      <Tag className="w-3 h-3" /> Promo code
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                        placeholder="RKTRAVEL"
                        className="flex-1 min-h-[36px] rounded-lg border border-line bg-surface px-2.5 text-xs uppercase text-ink-strong focus:border-accent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        className="min-h-[36px] px-3 rounded-lg border border-accent-line bg-accent-soft text-xs font-semibold text-accent-text cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                    {promoMsg && (
                      <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                        {promoMsg}
                      </div>
                    )}
                  </div>

                  {/* Price Breakdown */}
                  <div className="space-y-1.5 pt-2 border-t border-line text-xs">
                    <div className="flex justify-between text-ink-muted">
                      <span>
                        Base fare{" "}
                        {activeTab === "hotels"
                          ? `(${fareMath.nights}n × ${hotelRooms}r)`
                          : `(${activePaxCount} pax)`}
                      </span>
                      <span className="tabular-nums">{formatINR(fareMath.baseTotal)}</span>
                    </div>
                    <div className="flex justify-between text-ink-muted">
                      <span>Est. taxes &amp; fees</span>
                      <span className="tabular-nums">{formatINR(fareMath.taxes)}</span>
                    </div>
                    {fareMath.discount > 0 && (
                      <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-medium">
                        <span>Promo ({appliedPromo})</span>
                        <span className="tabular-nums">−{formatINR(fareMath.discount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold text-ink-strong pt-2 border-t border-line">
                      <span>Total Est.</span>
                      <span className="tabular-nums text-accent-text">
                        {formatINR(fareMath.grandTotal)}
                      </span>
                    </div>
                  </div>

                  {/* Honest Demo Checkout Banner */}
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-300 leading-snug">
                    <strong>Demo reservation:</strong> Saves your itinerary &amp; PDF ticket inside Rk Ai. No card/UPI details needed and no real money is charged.
                  </div>

                  {formError && (
                    <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-600 dark:text-rose-400">
                      {formError}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full min-h-[44px] rounded-xl bg-accent text-xs sm:text-sm font-semibold text-white hover:bg-accent-hover active:scale-[0.98] transition cursor-pointer shadow-xs"
                  >
                    Confirm Booking in App
                  </button>
                </div>
              </div>
            </form>
          ) : step === "ticket" && confirmedBooking ? (
            /* ================================================================ */
            /* STEP 4: CONFIRMED E-TICKET / VOUCHER                             */
            /* ================================================================ */
            <div className="space-y-4">
              <BookingTicketCard
                booking={confirmedBooking}
                onSetAlarm={
                  onCreateAlarm
                    ? () => handleSaveReminderForBooking(confirmedBooking)
                    : undefined
                }
                alarmSaved={reminderSavedId === confirmedBooking.id}
                onOpenOfficialSite={() =>
                  openLink(confirmedBooking.officialUrl, `${confirmedBooking.provider} Official`)
                }
                onCancel={() => handleCancelBooking(confirmedBooking.id)}
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode("my_bookings");
                    setViewingTicket(null);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 text-xs font-semibold text-ink-strong hover:bg-surface-hover cursor-pointer"
                >
                  <Briefcase className="w-4 h-4 text-accent-text" />
                  View All in My Bookings
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStep("search");
                    setSelectedOption(null);
                    setSelectedFare(null);
                    setSelectedSeats([]);
                    setAppliedPromo(null);
                    setPromoInput("");
                    setPromoMsg(null);
                  }}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-accent-soft border border-accent-line px-4 text-xs font-semibold text-accent-text hover:opacity-90 cursor-pointer"
                >
                  Book Another Trip
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="border-t border-line bg-surface-raised px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-[11px] text-ink-muted">
          <span className="truncate">
            In-app itineraries use sample fares; finish live ticket payments on official provider websites.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[34px] px-4 rounded-xl border border-line bg-surface font-medium text-ink hover:bg-surface-hover transition cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
