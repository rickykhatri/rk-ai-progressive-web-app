import { jsPDF } from "jspdf";
import type { BookingTab, BusPreference, RailClass, StayType } from "../data/bookingData";
import type { FlightCabin } from "../data/airports";

export type BookingStatus = "confirmed" | "cancelled";

export interface FareOption {
  id: string;
  label: string;
  subtitle: string;
  price: number; // per traveler or per night in INR
  badge?: string;
  perks: string[];
  availabilityLabel: string;
  refundable: boolean;
}

export interface BookingOptionItem {
  id: string;
  tab: BookingTab;
  provider: string;
  code: string; // Train #, Bus ID, Flight #, or Hotel ID
  title: string;
  subtitle: string;
  fromLabel: string;
  toLabel: string;
  departTime: string;
  arriveTime: string;
  duration: string;
  durationMins: number;
  stopsLabel?: string;
  rating: number;
  reviewsCount: number;
  basePrice: number;
  badges: string[];
  amenities: string[];
  boardingPoints?: string[];
  droppingPoints?: string[];
  neighborhood?: string;
  stars?: number;
  refundable: boolean;
  isAc?: boolean;
  isNonstop?: boolean;
  isConfirmedSeat?: boolean;
  seatLayout?: "flight" | "bus_sleeper" | "bus_seater" | "rail_berth";
  takenSeats?: string[];
  fareOptions: FareOption[];
}

export interface TravelerInput {
  fullName: string;
  age: string;
  gender: "Male" | "Female" | "Other";
}

export interface BookingRecord {
  id: string;
  pnr: string;
  tab: BookingTab;
  status: BookingStatus;
  provider: string;
  code: string;
  title: string;
  routeLabel: string;
  from?: string;
  to?: string;
  destination?: string;
  date: string;
  endDate?: string;
  departTime: string;
  arriveTime: string;
  duration: string;
  fareLabel: string;
  selectedSeats: string[];
  boardingPoint?: string;
  droppingPoint?: string;
  travelers: TravelerInput[];
  guestsCount: number;
  roomsCount?: number;
  contactEmail: string;
  contactPhone: string;
  specialRequest?: string;
  baseTotal: number;
  taxes: number;
  discount: number;
  promoCode?: string;
  grandTotal: number;
  officialUrl: string;
  bookedAt: number;
}

export const STORAGE_MY_BOOKINGS_KEY = "rk_ai_my_bookings_v1";

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seededRand(seed: number, step: number): number {
  const x = Math.sin(seed + step * 9973) * 10000;
  return x - Math.floor(x);
}

function formatTime(totalMins: number): string {
  const norm = ((totalMins % 1440) + 1440) % 1440;
  const hh = String(Math.floor(norm / 60)).padStart(2, "0");
  const mm = String(norm % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatDuration(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.max(0, Math.round(amount)));
}

export function calculateNights(checkIn: string, checkOut: string): number {
  const d1 = new Date(`${checkIn}T00:00:00`);
  const d2 = new Date(`${checkOut}T00:00:00`);
  if (Number.isNaN(d1.getTime()) || Number.isNaN(d2.getTime())) return 1;
  const diff = Math.round((d2.getTime() - d1.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(1, diff);
}

function pickTakenSeats(allSeatIds: string[], seed: number, ratio: number): string[] {
  const taken: string[] = [];
  allSeatIds.forEach((id, idx) => {
    if (seededRand(seed, idx + 40) < ratio) {
      taken.push(id);
    }
  });
  return taken;
}

export function buildSeatIds(layout: "flight" | "bus_sleeper" | "bus_seater"): string[] {
  if (layout === "flight") {
    const rows = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const cols = ["A", "B", "C", "D", "E", "F"];
    return rows.flatMap((r) => cols.map((c) => `${r}${c}`));
  }
  if (layout === "bus_sleeper") {
    const lower = [1, 2, 3, 4, 5].flatMap((r) => [`L${r}A`, `L${r}B`, `L${r}C`]);
    const upper = [1, 2, 3, 4, 5].flatMap((r) => [`U${r}A`, `U${r}B`, `U${r}C`]);
    return [...lower, ...upper];
  }
  return [1, 2, 3, 4, 5, 6, 7, 8].flatMap((r) => [`${r}A`, `${r}B`, `${r}C`, `${r}D`]);
}

function cityCode(city: string): string {
  const m = city.match(/\(([A-Z]{3})\)/);
  if (m) return m[1];
  const letters = city.replace(/[^a-zA-Z]/g, "").toUpperCase();
  return (letters.slice(0, 3) || "CTY").padEnd(3, "X");
}

function cleanCity(city: string): string {
  return city.replace(/\s*\([A-Z]{3}\)\s*/, "").trim() || city.trim();
}

export function generateRailOptions(params: {
  from: string;
  to: string;
  date: string;
  railClass: RailClass;
}): BookingOptionItem[] {
  const from = cleanCity(params.from || "New Delhi");
  const to = cleanCity(params.to || "Jaipur");
  const seed = hashSeed(`rail:${from}:${to}:${params.date}`);
  const fromCode = cityCode(from);
  const toCode = cityCode(to);

  const trains = [
    { name: "Vande Bharat Express", num: "22470", dep: 365, dur: 255, base: 980, rating: 4.8 },
    { name: "Shatabdi Express", num: "12015", dep: 430, dur: 280, base: 860, rating: 4.5 },
    { name: "Rajdhani Express", num: "12952", dep: 985, dur: 265, base: 1120, rating: 4.7 },
    { name: "Duronto Superfast", num: "12240", dep: 1140, dur: 315, base: 740, rating: 4.3 },
    { name: "Jan Shatabdi", num: "12066", dep: 745, dur: 330, base: 520, rating: 4.1 },
    { name: "Garib Rath AC", num: "12909", dep: 1320, dur: 350, base: 590, rating: 4.2 },
  ];

  const classMult: Record<RailClass, number> = {
    SL: 0.55,
    "3A": 1.0,
    "2A": 1.45,
    "1A": 2.35,
    CC: 1.05,
    EC: 1.9,
  };

  return trains.map((t, idx) => {
    const jitter = Math.round((seededRand(seed, idx) - 0.5) * 140);
    const durMins = t.dur + Math.round((seededRand(seed, idx + 12) - 0.5) * 35);
    const depMins = t.dep + Math.round((seededRand(seed, idx + 20) - 0.5) * 30);
    const base3A = Math.max(380, t.base + jitter);
    const availBase = Math.floor(seededRand(seed, idx + 30) * 65);
    const confirmed = availBase > 10;

    const fareOptions: FareOption[] = [
      {
        id: "SL",
        label: "Sleeper (SL)",
        subtitle: "Non-AC sleeper berth",
        price: Math.round(base3A * classMult.SL),
        availabilityLabel: confirmed ? `AVL ${availBase + 24}` : "WL 14",
        perks: ["3-tier open berth", "Budget friendly"],
        refundable: true,
      },
      {
        id: "3A",
        label: "AC 3 Tier (3A)",
        subtitle: "AC coach · Bedding included",
        price: Math.round(base3A * classMult["3A"]),
        badge: params.railClass === "3A" ? "Selected" : "Popular",
        availabilityLabel: confirmed ? `AVL ${availBase}` : "RAC 12",
        perks: ["Air conditioned", "Linen & blanket", "Reading light"],
        refundable: true,
      },
      {
        id: "2A",
        label: "AC 2 Tier (2A)",
        subtitle: "Extra space · Privacy curtains",
        price: Math.round(base3A * classMult["2A"]),
        availabilityLabel: availBase > 18 ? `AVL ${Math.max(4, Math.floor(availBase / 2))}` : "WL 6",
        perks: ["Fewer passengers", "Curtains", "Charging sockets"],
        refundable: true,
      },
      {
        id: "CC",
        label: "AC Chair Car (CC)",
        subtitle: "Daytime reclining seats",
        price: Math.round(base3A * classMult.CC),
        availabilityLabel: `AVL ${availBase + 16}`,
        perks: ["Wide window views", "Tray table"],
        refundable: true,
      },
    ];

    const selectedClassFare =
      fareOptions.find((f) => f.id === params.railClass)?.price ??
      Math.round(base3A * (classMult[params.railClass] ?? 1));

    return {
      id: `rail-${t.num}`,
      tab: "railways",
      provider: "Indian Railways",
      code: `#${t.num}`,
      title: t.name,
      subtitle: `${fromCode} → ${toCode} · Daily`,
      fromLabel: `${from} (${fromCode})`,
      toLabel: `${to} (${toCode})`,
      departTime: formatTime(depMins),
      arriveTime: formatTime(depMins + durMins),
      duration: formatDuration(durMins),
      durationMins: durMins,
      stopsLabel: idx <= 1 ? "2 stops" : "4–6 stops",
      rating: t.rating,
      reviewsCount: 180 + Math.floor(seededRand(seed, idx + 50) * 1400),
      basePrice: selectedClassFare,
      badges: idx === 0 ? ["Fastest", "Premium"] : confirmed ? ["Confirmed"] : ["Waitlist"],
      amenities: ["Pantry", "Charging", "E-Catering", "Clean Linen"],
      refundable: true,
      isAc: params.railClass !== "SL",
      isConfirmedSeat: confirmed,
      seatLayout: "rail_berth",
      fareOptions,
    };
  });
}

export function generateBusOptions(params: {
  from: string;
  to: string;
  date: string;
  preference: BusPreference;
}): BookingOptionItem[] {
  const from = cleanCity(params.from || "Mumbai");
  const to = cleanCity(params.to || "Pune");
  const seed = hashSeed(`bus:${from}:${to}:${params.date}`);

  const operators = [
    { name: "IntrCity SmartBus", type: "Volvo AC Sleeper (2+1)", dep: 1320, dur: 255, base: 799, rating: 4.7, sleeper: true, ac: true },
    { name: "Zingbus Maxx", type: "Bharat Benz AC Sleeper", dep: 1260, dur: 270, base: 850, rating: 4.6, sleeper: true, ac: true },
    { name: "Orange Travels", type: "Multi-Axle AC Semi-Sleeper", dep: 480, dur: 235, base: 560, rating: 4.4, sleeper: false, ac: true },
    { name: "VRL Travels", type: "AC Sleeper (2+1)", dep: 1365, dur: 280, base: 720, rating: 4.5, sleeper: true, ac: true },
    { name: "FlixBus Express", type: "AC Seater Coach (2+2)", dep: 630, dur: 225, base: 449, rating: 4.6, sleeper: false, ac: true },
    { name: "State RTC Deluxe", type: "Non-AC Pushback (2+2)", dep: 810, dur: 295, base: 310, rating: 3.9, sleeper: false, ac: false },
  ];

  const allSleeperIds = buildSeatIds("bus_sleeper");
  const allSeaterIds = buildSeatIds("bus_seater");

  return operators.map((op, idx) => {
    const jitter = Math.round((seededRand(seed, idx) - 0.5) * 140);
    const durMins = op.dur + Math.round((seededRand(seed, idx + 8) - 0.5) * 25);
    const price = Math.max(240, op.base + jitter);
    const layout = op.sleeper ? "bus_sleeper" : "bus_seater";
    const taken = pickTakenSeats(op.sleeper ? allSleeperIds : allSeaterIds, seed + idx * 17, 0.34);

    return {
      id: `bus-${idx}-${seed % 999}`,
      tab: "bus",
      provider: op.name,
      code: `${op.sleeper ? "SLP" : "STR"}-${200 + idx * 14}`,
      title: op.name,
      subtitle: op.type,
      fromLabel: from,
      toLabel: to,
      departTime: formatTime(op.dep),
      arriveTime: formatTime(op.dep + durMins),
      duration: formatDuration(durMins),
      durationMins: durMins,
      rating: op.rating,
      reviewsCount: 95 + Math.floor(seededRand(seed, idx + 44) * 980),
      basePrice: price,
      badges: idx === 0 ? ["Top Rated", "Live Tracking"] : op.ac ? ["AC", "Verified"] : ["Budget"],
      amenities: op.ac
        ? ["Live Tracking", "USB Charging", "Water Bottle", op.sleeper ? "Blanket" : "Wi-Fi"]
        : ["Live Tracking", "Luggage Bay"],
      boardingPoints: [
        `${from} Central Bus Stand`,
        `${from} Highway Bypass`,
        `${from} Metro Plaza`,
      ],
      droppingPoints: [
        `${to} Main Bus Terminal`,
        `${to} Railway Station Circle`,
        `${to} City Center`,
      ],
      refundable: idx !== 5,
      isAc: op.ac,
      isConfirmedSeat: true,
      seatLayout: layout,
      takenSeats: taken,
      fareOptions: [
        {
          id: "std",
          label: "Standard Seat",
          subtitle: "Free reschedule up to 6h before",
          price,
          availabilityLabel: `${(op.sleeper ? allSleeperIds.length : allSeaterIds.length) - taken.length} left`,
          perks: ["15kg luggage", "Instant e-ticket"],
          refundable: idx !== 5,
        },
        {
          id: "flex",
          label: "Flexi + Protection",
          subtitle: "Full refund on cancel + delay cover",
          price: price + 99,
          badge: "Recommended",
          availabilityLabel: "Instant confirm",
          perks: ["Free cancellation", "Priority boarding", "Travel cover"],
          refundable: true,
        },
      ],
    };
  });
}

export function generateFlightOptions(params: {
  from: string;
  to: string;
  date: string;
  cabin: FlightCabin;
}): BookingOptionItem[] {
  const fromCity = cleanCity(params.from || "New Delhi (DEL)");
  const toCity = cleanCity(params.to || "Mumbai (BOM)");
  const fromCode = cityCode(params.from || "DEL");
  const toCode = cityCode(params.to || "BOM");
  const seed = hashSeed(`flight:${fromCode}:${toCode}:${params.date}`);

  const cabinMult: Record<FlightCabin, number> = {
    economy: 1,
    premium: 1.55,
    business: 2.8,
    first: 4.1,
  };

  const airlines = [
    { name: "IndiGo", code: "6E-2142", dep: 380, dur: 135, nonstop: true, base: 4450, rating: 4.4 },
    { name: "Air India", code: "AI-806", dep: 485, dur: 145, nonstop: true, base: 5120, rating: 4.3 },
    { name: "Akasa Air", code: "QP-1305", dep: 690, dur: 140, nonstop: true, base: 4190, rating: 4.6 },
    { name: "Air India Express", code: "IX-1182", dep: 920, dur: 150, nonstop: true, base: 4320, rating: 4.2 },
    { name: "IndiGo", code: "6E-5084", dep: 1125, dur: 255, nonstop: false, base: 3890, rating: 4.1 },
    { name: "Air India", code: "AI-677", dep: 1290, dur: 140, nonstop: true, base: 4890, rating: 4.4 },
  ];

  const allFlightSeats = buildSeatIds("flight");

  return airlines.map((al, idx) => {
    const jitter = Math.round((seededRand(seed, idx) - 0.5) * 800);
    const mult = cabinMult[params.cabin] ?? 1;
    const baseFare = Math.max(2999, Math.round((al.base + jitter) * mult));
    const taken = pickTakenSeats(allFlightSeats, seed + idx * 13, 0.38);

    return {
      id: `flt-${al.code}-${idx}`,
      tab: "flights",
      provider: al.name,
      code: al.code,
      title: `${al.name} · ${al.code}`,
      subtitle: `${fromCode} → ${toCode} · ${al.nonstop ? "Nonstop" : "1 Stop (BLR)"}`,
      fromLabel: `${fromCity} (${fromCode})`,
      toLabel: `${toCity} (${toCode})`,
      departTime: formatTime(al.dep),
      arriveTime: formatTime(al.dep + al.dur),
      duration: formatDuration(al.dur),
      durationMins: al.dur,
      stopsLabel: al.nonstop ? "Nonstop" : "1 stop",
      rating: al.rating,
      reviewsCount: 240 + Math.floor(seededRand(seed, idx + 31) * 1800),
      basePrice: baseFare,
      badges: al.nonstop
        ? idx === 2
          ? ["Lowest Nonstop"]
          : ["Nonstop"]
        : ["1 Stop", "Value"],
      amenities: ["7kg Cabin", "15kg Check-in", params.cabin !== "economy" ? "Free Meal" : "Paid Meal"],
      refundable: idx === 1 || idx === 5,
      isNonstop: al.nonstop,
      isConfirmedSeat: true,
      seatLayout: "flight",
      takenSeats: taken,
      fareOptions: [
        {
          id: "saver",
          label: "Saver",
          subtitle: "15kg check-in · 7kg cabin bag",
          price: baseFare,
          availabilityLabel: `${allFlightSeats.length - taken.length} seats`,
          perks: ["Standard seat selection", "Online check-in"],
          refundable: false,
        },
        {
          id: "flexi",
          label: "Flexi Plus",
          subtitle: "Free date change & meal included",
          price: baseFare + 799,
          badge: "Best Value",
          availabilityLabel: "Instant confirm",
          perks: ["Free meal + beverage", "Free standard seat", "Low cancel fee"],
          refundable: true,
        },
        {
          id: "super",
          label: "Priority Refundable",
          subtitle: "Zero cancel fee · Priority boarding",
          price: baseFare + 1650,
          availabilityLabel: "Flexible",
          perks: ["100% refundable", "Priority check-in", "20kg check-in bag"],
          refundable: true,
        },
      ],
    };
  });
}

export function generateHotelOptions(params: {
  destination: string;
  checkIn: string;
  checkOut: string;
  stayType: StayType;
}): BookingOptionItem[] {
  const dest = cleanCity(params.destination || "Goa");
  const seed = hashSeed(`hotel:${dest}:${params.checkIn}`);

  const properties = [
    { name: `The Grand ${dest} Residency`, type: "hotel", area: "City Center", stars: 5, rating: 4.8, base: 5400, refund: true },
    { name: `${dest} Horizon Resort & Spa`, type: "resort", area: "Scenic Boulevard", stars: 4, rating: 4.7, base: 4200, refund: true },
    { name: `Azure Boutique Suites`, type: "hotel", area: "Heritage Quarter", stars: 4, rating: 4.5, base: 3150, refund: true },
    { name: `Palm Retreat Villa & Apartments`, type: "apartment", area: "Quiet District", stars: 4, rating: 4.6, base: 3650, refund: true },
    { name: `Urban Nest Business Hotel`, type: "hotel", area: "Station Road", stars: 3, rating: 4.2, base: 1990, refund: false },
    { name: `Nomad Social Hostel`, type: "hostel", area: "Old Town", stars: 3, rating: 4.4, base: 890, refund: true },
  ];

  const ordered =
    params.stayType === "any"
      ? properties
      : [
          ...properties.filter((p) => p.type === params.stayType),
          ...properties.filter((p) => p.type !== params.stayType),
        ];

  return ordered.map((p, idx) => {
    const jitter = Math.round((seededRand(seed, idx) - 0.5) * 450);
    const rate = Math.max(750, p.base + jitter);
    return {
      id: `htl-${idx}-${seed % 999}`,
      tab: "hotels",
      provider: p.name,
      code: `${p.stars}★`,
      title: p.name,
      subtitle: `${p.area}, ${dest} · ${p.type.charAt(0).toUpperCase() + p.type.slice(1)}`,
      fromLabel: dest,
      toLabel: p.area,
      departTime: "14:00",
      arriveTime: "11:00",
      duration: `${calculateNights(params.checkIn, params.checkOut)} night(s)`,
      durationMins: calculateNights(params.checkIn, params.checkOut) * 1440,
      neighborhood: p.area,
      stars: p.stars,
      rating: p.rating,
      reviewsCount: 120 + Math.floor(seededRand(seed, idx + 22) * 1900),
      basePrice: rate,
      badges: p.refund ? ["Free Cancellation", "Pay at Property"] : ["Best Deal"],
      amenities:
        p.stars >= 4
          ? ["Free Wi-Fi", "Breakfast", "Swimming Pool", "Gym", "24h Desk"]
          : ["Free Wi-Fi", "Air Conditioning", "Housekeeping"],
      refundable: p.refund,
      isConfirmedSeat: true,
      fareOptions: [
        {
          id: "room-std",
          label: "Deluxe Room · Room Only",
          subtitle: "King bed · 280 sq ft · City view",
          price: rate,
          availabilityLabel: "3 rooms left",
          perks: ["Free Wi-Fi", "Check-in 2 PM"],
          refundable: p.refund,
        },
        {
          id: "room-bf",
          label: "Deluxe Room + Breakfast",
          subtitle: "Includes daily buffet breakfast",
          price: rate + 550,
          badge: "Most Booked",
          availabilityLabel: "5 rooms left",
          perks: ["Buffet breakfast", "Free cancellation", "Early check-in"],
          refundable: true,
        },
        {
          id: "room-suite",
          label: "Executive Suite",
          subtitle: "Separate lounge · 480 sq ft · Late checkout",
          price: rate + 1800,
          availabilityLabel: "2 suites left",
          perks: ["Breakfast included", "Airport pickup discount", "Late 2 PM checkout"],
          refundable: true,
        },
      ],
    };
  });
}

export function generateBookingPnr(tab: BookingTab): string {
  const prefix =
    tab === "railways" ? "RKRL" : tab === "bus" ? "RKBS" : tab === "hotels" ? "RKHT" : "RKFL";
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}-${code}`;
}

export function loadSavedBookings(): BookingRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_MY_BOOKINGS_KEY);
    return raw ? (JSON.parse(raw) as BookingRecord[]) : [];
  } catch {
    return [];
  }
}

export function persistSavedBookings(list: BookingRecord[]): void {
  try {
    localStorage.setItem(STORAGE_MY_BOOKINGS_KEY, JSON.stringify(list.slice(0, 50)));
  } catch {
    // ignore quota error
  }
}

export function exportBookingTicketPDF(booking: BookingRecord): void {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 48;
  const contentWidth = pageWidth - margin * 2;
  let y = 52;

  // Header Banner
  doc.setFillColor(37, 99, 235);
  doc.roundedRect(margin, y, contentWidth, 74, 10, 10, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  const typeHeading =
    booking.tab === "railways"
      ? "RAILWAY E-TICKET"
      : booking.tab === "bus"
        ? "BUS E-TICKET"
        : booking.tab === "hotels"
          ? "HOTEL VOUCHER"
          : "FLIGHT BOARDING PASS";
  doc.text(`Rk Ai · ${typeHeading}`, margin + 20, y + 30);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`PNR / Booking ID: ${booking.pnr}   |   Status: ${booking.status.toUpperCase()}`, margin + 20, y + 52);

  y += 96;

  // Notice
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(margin, y, contentWidth, 34, 6, 6, "F");
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(9);
  doc.text(
    "In-app itinerary confirmation (demo fare — no real payment charged). Complete official payment on the provider site.",
    margin + 14,
    y + 21
  );

  y += 56;

  // Route / Stay details
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(booking.title, margin, y);
  y += 20;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(51, 65, 85);
  doc.text(`${booking.routeLabel}`, margin, y);
  y += 18;
  doc.text(
    `Date: ${booking.date}${booking.endDate ? ` to ${booking.endDate}` : ""}   |   Time: ${booking.departTime} – ${booking.arriveTime} (${booking.duration})`,
    margin,
    y
  );
  y += 18;
  doc.text(`Class / Fare: ${booking.fareLabel}`, margin, y);
  y += 18;

  if (booking.selectedSeats.length > 0) {
    doc.text(`Seats / Preference: ${booking.selectedSeats.join(", ")}`, margin, y);
    y += 18;
  }
  if (booking.boardingPoint) {
    doc.text(`Boarding Point: ${booking.boardingPoint}`, margin, y);
    y += 18;
  }
  if (booking.droppingPoint) {
    doc.text(`Dropping Point: ${booking.droppingPoint}`, margin, y);
    y += 18;
  }

  y += 14;
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, y, pageWidth - margin, y);
  y += 22;

  // Travelers
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Traveler / Guest Details", margin, y);
  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);
  booking.travelers.forEach((tr, i) => {
    doc.text(
      `${i + 1}. ${tr.fullName || "Guest"} (${tr.age || "-"} yrs, ${tr.gender})`,
      margin,
      y
    );
    y += 16;
  });

  doc.text(`Contact: ${booking.contactEmail}   |   ${booking.contactPhone}`, margin, y + 6);
  y += 32;

  doc.line(margin, y, pageWidth - margin, y);
  y += 22;

  // Fare Breakdown
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Estimated Fare Summary", margin, y);
  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);

  doc.text("Base Fare", margin, y);
  doc.text(formatINR(booking.baseTotal), pageWidth - margin, y, { align: "right" });
  y += 16;

  doc.text("Taxes & Service Fee", margin, y);
  doc.text(formatINR(booking.taxes), pageWidth - margin, y, { align: "right" });
  y += 16;

  if (booking.discount > 0) {
    doc.text(`Promo (${booking.promoCode || "APPLIED"})`, margin, y);
    doc.text(`-${formatINR(booking.discount)}`, pageWidth - margin, y, { align: "right" });
    y += 16;
  }

  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text("Total Estimated Fare", margin, y + 6);
  doc.text(formatINR(booking.grandTotal), pageWidth - margin, y + 6, { align: "right" });

  // Footer
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(
    "Rk Ai — Designed and Developed by Ricky Khatri",
    margin,
    doc.internal.pageSize.getHeight() - 32
  );
  doc.text(
    `Booked: ${new Date(booking.bookedAt).toLocaleString()}`,
    pageWidth - margin,
    doc.internal.pageSize.getHeight() - 32,
    { align: "right" }
  );

  doc.save(`RkAi-${booking.pnr}.pdf`);
}
