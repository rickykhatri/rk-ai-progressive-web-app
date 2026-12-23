import { getDefaultFlightDate, type FlightPrefill, detectFlightIntent } from "./airports";

export type BookingTab = "flights" | "railways" | "bus" | "hotels";

export type RailClass = "SL" | "3A" | "2A" | "1A" | "CC" | "EC";
export type BusPreference = "any" | "ac_sleeper" | "ac_seater" | "non_ac";
export type StayType = "any" | "hotel" | "resort" | "apartment" | "hostel";

export interface BookingPortalLink {
  id: string;
  name: string;
  description: string;
  url: string;
  accentLabel: string;
}

export interface BookingPrefill {
  tab: BookingTab;
  flight?: FlightPrefill;
  from?: string;
  to?: string;
  destination?: string;
  date?: string;
  checkOutDate?: string;
  guests?: number;
  rooms?: number;
}

export const POPULAR_CITIES: string[] = [
  "Mumbai",
  "New Delhi",
  "Bengaluru",
  "Hyderabad",
  "Chennai",
  "Kolkata",
  "Pune",
  "Ahmedabad",
  "Jaipur",
  "Goa",
  "Kochi",
  "Lucknow",
  "Chandigarh",
  "Amritsar",
  "Agra",
  "Varanasi",
  "Udaipur",
  "Indore",
  "Bhopal",
  "Surat",
  "Nagpur",
  "Patna",
  "Guwahati",
  "Bhubaneswar",
  "Coimbatore",
  "Mysuru",
  "Shimla",
  "Manali",
  "Rishikesh",
  "Haridwar",
  "Darjeeling",
  "Lonavala",
  "Mahabaleshwar",
  "Dubai",
  "Singapore",
  "Bangkok",
  "London",
  "Paris",
  "Tokyo",
  "New York",
];

export function filterCities(query: string): string[] {
  const q = query.trim().toLowerCase();
  if (!q) return POPULAR_CITIES.slice(0, 8);
  return POPULAR_CITIES.filter((c) => c.toLowerCase().includes(q)).slice(0, 8);
}

export function buildRailwaysBookingLinks(params: {
  from: string;
  to: string;
  date: string;
  railClass: RailClass;
  passengers: number;
}): BookingPortalLink[] {
  const from = params.from.trim() || "New Delhi";
  const to = params.to.trim() || "Jaipur";
  const date = params.date || getDefaultFlightDate(3);
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const qText = `trains from ${from} to ${to} on ${date} ${params.railClass}`;

  return [
    {
      id: "irctc",
      name: "IRCTC Official",
      description: "Official Indian Railways portal for reserved & Tatkal train tickets",
      url: "https://www.irctc.co.in/nget/train-search",
      accentLabel: "Official portal",
    },
    {
      id: "confirmtkt",
      name: "ConfirmTkt",
      description: "Live seat availability, waitlist prediction & IRCTC booking",
      url: `https://www.confirmtkt.com/rbooking-d/trains/from/${encodeURIComponent(
        from
      )}/to/${encodeURIComponent(to)}/${encodeURIComponent(date)}`,
      accentLabel: "Confirm chances",
    },
    {
      id: "ixigo-trains",
      name: "ixigo Trains",
      description: "Fast train schedule, PNR status & instant ticket booking",
      url: `https://www.ixigo.com/search/result/train/${encodeURIComponent(
        slug(from)
      )}/${encodeURIComponent(slug(to))}/${encodeURIComponent(date)}`,
      accentLabel: "Schedules & PNR",
    },
    {
      id: "railyatri",
      name: "RailYatri",
      description: "Train running status, coach position & seat booking",
      url: `https://www.railyatri.in/trains-between-stations`,
      accentLabel: "Live train status",
    },
    {
      id: "mmt-trains",
      name: "MakeMyTrip Rail",
      description: "Book Indian Railways tickets with UPI, cards & free cancellation",
      url: "https://www.makemytrip.com/railways/",
      accentLabel: "Easy UPI booking",
    },
    {
      id: "trainline",
      name: "Trainline (Global)",
      description: "UK & European rail tickets across 270+ train & coach operators",
      url: `https://www.thetrainline.com/en/train-times/${encodeURIComponent(
        slug(from)
      )}-to-${encodeURIComponent(slug(to))}`,
      accentLabel: "Europe & UK rail",
    },
    {
      id: "google-trains",
      name: "Google Train Search",
      description: `Quick live lookup for "${qText}" across operators`,
      url: `https://www.google.com/search?q=${encodeURIComponent(qText)}`,
      accentLabel: "Compare timings",
    },
  ];
}

export function buildBusBookingLinks(params: {
  from: string;
  to: string;
  date: string;
  preference: BusPreference;
  passengers: number;
}): BookingPortalLink[] {
  const from = params.from.trim() || "Mumbai";
  const to = params.to.trim() || "Pune";
  const date = params.date || getDefaultFlightDate(2);
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  const prefLabel =
    params.preference === "ac_sleeper"
      ? "AC sleeper"
      : params.preference === "ac_seater"
        ? "AC seater"
        : params.preference === "non_ac"
          ? "non AC"
          : "";
  const qText = `${prefLabel} bus from ${from} to ${to} on ${date}`.trim();

  return [
    {
      id: "redbus",
      name: "redBus",
      description: "India's largest bus booking platform with live bus tracking",
      url: `https://www.redbus.in/bus-tickets/${encodeURIComponent(
        slug(from)
      )}-to-${encodeURIComponent(slug(to))}`,
      accentLabel: "Most operators",
    },
    {
      id: "abhibus",
      name: "AbhiBus",
      description: "Private Volvo, AC sleeper & state RTC bus ticket booking",
      url: `https://www.abhibus.com/buses/${encodeURIComponent(
        slug(from)
      )}-to-${encodeURIComponent(slug(to))}-bus-tickets`,
      accentLabel: "RTC & private",
    },
    {
      id: "mmt-bus",
      name: "MakeMyTrip Bus",
      description: "Compare ratings, boarding points & seat maps easily",
      url: `https://www.makemytrip.com/bus-tickets/${encodeURIComponent(
        slug(from)
      )}-${encodeURIComponent(slug(to))}-bus-tickets.html`,
      accentLabel: "Verified ratings",
    },
    {
      id: "goibibo-bus",
      name: "Goibibo Bus",
      description: "Fast seat selection with flexible cancellation options",
      url: "https://www.goibibo.com/bus/",
      accentLabel: "Instant e-ticket",
    },
    {
      id: "flixbus",
      name: "FlixBus",
      description: "Affordable intercity buses across India, Europe & North America",
      url: "https://www.flixbus.in/",
      accentLabel: "Global routes",
    },
    {
      id: "google-bus",
      name: "Google Bus Lookup",
      description: `Check timings & stops for "${qText}"`,
      url: `https://www.google.com/search?q=${encodeURIComponent(qText)}`,
      accentLabel: "All operators",
    },
  ];
}

export function buildHotelBookingLinks(params: {
  destination: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms: number;
  stayType: StayType;
}): BookingPortalLink[] {
  const dest = params.destination.trim() || "Goa";
  const checkIn = params.checkIn || getDefaultFlightDate(7);
  const checkOut = params.checkOut || getDefaultFlightDate(10);
  const guests = Math.max(1, Math.min(12, params.guests));
  const rooms = Math.max(1, Math.min(6, params.rooms));
  const typeLabel = params.stayType === "any" ? "hotels" : `${params.stayType}s`;
  const qText = `${typeLabel} in ${dest} from ${checkIn} to ${checkOut} ${guests} guests ${rooms} rooms`;

  return [
    {
      id: "google-hotels",
      name: "Google Hotels",
      description: "Compare live nightly rates across booking sites & official hotels",
      url: `https://www.google.com/travel/hotels/${encodeURIComponent(
        dest
      )}?q=${encodeURIComponent(qText)}`,
      accentLabel: "Compare prices",
    },
    {
      id: "booking",
      name: "Booking.com",
      description: "Huge inventory with free cancellation & verified guest reviews",
      url: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(
        dest
      )}&checkin=${encodeURIComponent(checkIn)}&checkout=${encodeURIComponent(
        checkOut
      )}&group_adults=${guests}&no_rooms=${rooms}`,
      accentLabel: "Free cancellation",
    },
    {
      id: "agoda",
      name: "Agoda",
      description: "Great deals on Asian resorts, city hotels & boutique stays",
      url: `https://www.agoda.com/search?text=${encodeURIComponent(
        dest
      )}&checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(
        checkOut
      )}&adults=${guests}&rooms=${rooms}`,
      accentLabel: "Asia & resorts",
    },
    {
      id: "mmt-hotels",
      name: "MakeMyTrip Hotels",
      description: "Popular Indian hotels, homestays & pay-at-hotel stays",
      url: `https://www.makemytrip.com/hotels/hotel-listing/?checkin=${encodeURIComponent(
        checkIn.replace(/-/g, "")
      )}&checkout=${encodeURIComponent(checkOut.replace(/-/g, ""))}&city=${encodeURIComponent(
        dest
      )}&roomStayQualifier=${guests}e0e`,
      accentLabel: "Pay at hotel",
    },
    {
      id: "expedia-hotels",
      name: "Expedia Hotels",
      description: "Trusted global hotels with member rewards & bundle discounts",
      url: `https://www.expedia.com/Hotel-Search?destination=${encodeURIComponent(
        dest
      )}&startDate=${encodeURIComponent(checkIn)}&endDate=${encodeURIComponent(
        checkOut
      )}&adults=${guests}&rooms=${rooms}`,
      accentLabel: "Global stays",
    },
    {
      id: "airbnb",
      name: "Airbnb",
      description: "Whole homes, villas, apartments & unique local stays",
      url: `https://www.airbnb.com/s/${encodeURIComponent(
        dest
      )}/homes?checkin=${encodeURIComponent(checkIn)}&checkout=${encodeURIComponent(
        checkOut
      )}&adults=${guests}`,
      accentLabel: "Homes & villas",
    },
  ];
}

export function detectBookingIntent(text: string): BookingPrefill | null {
  const raw = text.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  // Flight takes priority if explicit flight words appear
  const flightMatch = detectFlightIntent(raw);
  if (flightMatch) {
    return { tab: "flights", flight: flightMatch };
  }

  // Railways
  if (/\b(train|trains|railway|railways|irctc|tatkal|rail ticket|sleeper ticket)\b/i.test(lower)) {
    const prefill: BookingPrefill = { tab: "railways" };
    const route = raw.match(
      /\bfrom\s+([a-zA-Z\s]{2,22}?)\s+to\s+([a-zA-Z\s]{2,22}?)(?:\s+(?:on|next|tomorrow|today|for|\d)|[.,!?]|$)/i
    );
    if (route) {
      prefill.from = route[1].trim();
      prefill.to = route[2].trim();
    }
    if (/\btomorrow\b/i.test(lower)) prefill.date = getDefaultFlightDate(1);
    else if (/\btoday\b/i.test(lower)) prefill.date = getDefaultFlightDate(0);
    return prefill;
  }

  // Bus
  if (/\b(bus|buses|volvo|redbus|sleeper bus|coach ticket|book.{0,10}bus)\b/i.test(lower)) {
    const prefill: BookingPrefill = { tab: "bus" };
    const route = raw.match(
      /\bfrom\s+([a-zA-Z\s]{2,22}?)\s+to\s+([a-zA-Z\s]{2,22}?)(?:\s+(?:on|next|tomorrow|today|for|\d)|[.,!?]|$)/i
    );
    if (route) {
      prefill.from = route[1].trim();
      prefill.to = route[2].trim();
    }
    if (/\btomorrow\b/i.test(lower)) prefill.date = getDefaultFlightDate(1);
    else if (/\btoday\b/i.test(lower)) prefill.date = getDefaultFlightDate(0);
    return prefill;
  }

  // Hotel
  if (/\b(hotel|hotels|resort|resorts|hostel|room in|stay in|book.{0,12}(?:hotel|room|stay))\b/i.test(lower)) {
    const prefill: BookingPrefill = { tab: "hotels" };
    const inMatch = raw.match(/\bin\s+([a-zA-Z\s]{2,24}?)(?:\s+(?:for|from|on|next|tomorrow|tonight|\d)|[.,!?]|$)/i);
    if (inMatch) {
      prefill.destination = inMatch[1].trim();
    }
    if (/\btomorrow\b/i.test(lower)) {
      prefill.date = getDefaultFlightDate(1);
      prefill.checkOutDate = getDefaultFlightDate(3);
    } else if (/\btonight|today\b/i.test(lower)) {
      prefill.date = getDefaultFlightDate(0);
      prefill.checkOutDate = getDefaultFlightDate(1);
    }
    return prefill;
  }

  return null;
}
