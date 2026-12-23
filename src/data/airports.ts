export interface AirportInfo {
  code: string;
  city: string;
  name: string;
  country: string;
  aliases?: string[];
}

export interface FlightPrefill {
  from?: string;
  to?: string;
  departDate?: string;
  returnDate?: string;
  tripType?: "oneway" | "roundtrip";
  passengers?: number;
  cabin?: FlightCabin;
}

export type FlightCabin = "economy" | "premium" | "business" | "first";

export interface FlightPortalLink {
  id: string;
  name: string;
  description: string;
  url: string;
  accentLabel: string;
}

export const AIRPORTS: AirportInfo[] = [
  // India
  { code: "DEL", city: "New Delhi", name: "Indira Gandhi International", country: "India", aliases: ["delhi", "new delhi"] },
  { code: "BOM", city: "Mumbai", name: "Chhatrapati Shivaji Maharaj International", country: "India", aliases: ["bombay"] },
  { code: "BLR", city: "Bengaluru", name: "Kempegowda International", country: "India", aliases: ["bangalore"] },
  { code: "HYD", city: "Hyderabad", name: "Rajiv Gandhi International", country: "India" },
  { code: "MAA", city: "Chennai", name: "Chennai International", country: "India", aliases: ["madras"] },
  { code: "CCU", city: "Kolkata", name: "Netaji Subhas Chandra Bose International", country: "India", aliases: ["calcutta"] },
  { code: "GOI", city: "Goa", name: "Goa International (Dabolim)", country: "India", aliases: ["panaji", "dabolim"] },
  { code: "GOX", city: "North Goa", name: "Manohar International (Mopa)", country: "India", aliases: ["mopa"] },
  { code: "PNQ", city: "Pune", name: "Pune Airport", country: "India" },
  { code: "AMD", city: "Ahmedabad", name: "Sardar Vallabhbhai Patel International", country: "India" },
  { code: "COK", city: "Kochi", name: "Cochin International", country: "India", aliases: ["cochin"] },
  { code: "JAI", city: "Jaipur", name: "Jaipur International", country: "India" },
  { code: "LKO", city: "Lucknow", name: "Chaudhary Charan Singh International", country: "India" },
  { code: "ATQ", city: "Amritsar", name: "Sri Guru Ram Dass Jee International", country: "India" },
  { code: "IXC", city: "Chandigarh", name: "Shaheed Bhagat Singh International", country: "India" },
  { code: "SXR", city: "Srinagar", name: "Sheikh ul-Alam International", country: "India", aliases: ["kashmir"] },
  { code: "GAU", city: "Guwahati", name: "Lokpriya Gopinath Bordoloi International", country: "India" },
  { code: "TRV", city: "Thiruvananthapuram", name: "Trivandrum International", country: "India", aliases: ["trivandrum"] },
  { code: "IDR", city: "Indore", name: "Devi Ahilya Bai Holkar Airport", country: "India" },
  { code: "VNS", city: "Varanasi", name: "Lal Bahadur Shastri International", country: "India" },
  { code: "NAG", city: "Nagpur", name: "Dr. Babasaheb Ambedkar International", country: "India" },
  { code: "PAT", city: "Patna", name: "Jay Prakash Narayan Airport", country: "India" },
  { code: "BBI", city: "Bhubaneswar", name: "Biju Patnaik International", country: "India" },
  { code: "IXB", city: "Bagdogra", name: "Bagdogra Airport", country: "India", aliases: ["darjeeling", "siliguri"] },
  { code: "UDR", city: "Udaipur", name: "Maharana Pratap Airport", country: "India" },
  // Middle East
  { code: "DXB", city: "Dubai", name: "Dubai International", country: "UAE" },
  { code: "AUH", city: "Abu Dhabi", name: "Zayed International", country: "UAE" },
  { code: "SHJ", city: "Sharjah", name: "Sharjah International", country: "UAE" },
  { code: "DOH", city: "Doha", name: "Hamad International", country: "Qatar" },
  { code: "MCT", city: "Muscat", name: "Muscat International", country: "Oman" },
  { code: "JED", city: "Jeddah", name: "King Abdulaziz International", country: "Saudi Arabia" },
  { code: "RUH", city: "Riyadh", name: "King Khalid International", country: "Saudi Arabia" },
  { code: "KWI", city: "Kuwait City", name: "Kuwait International", country: "Kuwait" },
  { code: "BAH", city: "Manama", name: "Bahrain International", country: "Bahrain" },
  { code: "IST", city: "Istanbul", name: "Istanbul Airport", country: "Turkey" },
  // Asia & Oceania
  { code: "SIN", city: "Singapore", name: "Changi Airport", country: "Singapore" },
  { code: "BKK", city: "Bangkok", name: "Suvarnabhumi Airport", country: "Thailand" },
  { code: "HKT", city: "Phuket", name: "Phuket International", country: "Thailand" },
  { code: "KUL", city: "Kuala Lumpur", name: "Kuala Lumpur International", country: "Malaysia" },
  { code: "DPS", city: "Bali", name: "Ngurah Rai International", country: "Indonesia", aliases: ["denpasar"] },
  { code: "CGK", city: "Jakarta", name: "Soekarno-Hatta International", country: "Indonesia" },
  { code: "SGN", city: "Ho Chi Minh City", name: "Tan Son Nhat International", country: "Vietnam", aliases: ["saigon"] },
  { code: "HAN", city: "Hanoi", name: "Noi Bai International", country: "Vietnam" },
  { code: "HKG", city: "Hong Kong", name: "Hong Kong International", country: "Hong Kong" },
  { code: "NRT", city: "Tokyo", name: "Narita International", country: "Japan" },
  { code: "HND", city: "Tokyo", name: "Haneda Airport", country: "Japan" },
  { code: "KIX", city: "Osaka", name: "Kansai International", country: "Japan" },
  { code: "ICN", city: "Seoul", name: "Incheon International", country: "South Korea" },
  { code: "MNL", city: "Manila", name: "Ninoy Aquino International", country: "Philippines" },
  { code: "CMB", city: "Colombo", name: "Bandaranaike International", country: "Sri Lanka" },
  { code: "MLE", city: "Male", name: "Velana International", country: "Maldives", aliases: ["maldives"] },
  { code: "KTM", city: "Kathmandu", name: "Tribhuvan International", country: "Nepal" },
  { code: "DAC", city: "Dhaka", name: "Hazrat Shahjalal International", country: "Bangladesh" },
  { code: "SYD", city: "Sydney", name: "Sydney Kingsford Smith", country: "Australia" },
  { code: "MEL", city: "Melbourne", name: "Melbourne Airport", country: "Australia" },
  { code: "AKL", city: "Auckland", name: "Auckland Airport", country: "New Zealand" },
  // Europe
  { code: "LHR", city: "London", name: "Heathrow Airport", country: "United Kingdom" },
  { code: "LGW", city: "London", name: "Gatwick Airport", country: "United Kingdom" },
  { code: "MAN", city: "Manchester", name: "Manchester Airport", country: "United Kingdom" },
  { code: "CDG", city: "Paris", name: "Charles de Gaulle", country: "France" },
  { code: "FRA", city: "Frankfurt", name: "Frankfurt Airport", country: "Germany" },
  { code: "MUC", city: "Munich", name: "Munich Airport", country: "Germany" },
  { code: "AMS", city: "Amsterdam", name: "Schiphol Airport", country: "Netherlands" },
  { code: "ZRH", city: "Zurich", name: "Zurich Airport", country: "Switzerland" },
  { code: "MAD", city: "Madrid", name: "Adolfo Suarez Madrid-Barajas", country: "Spain" },
  { code: "BCN", city: "Barcelona", name: "Josep Tarradellas Barcelona-El Prat", country: "Spain" },
  { code: "FCO", city: "Rome", name: "Leonardo da Vinci–Fiumicino", country: "Italy" },
  { code: "MXP", city: "Milan", name: "Milan Malpensa", country: "Italy" },
  { code: "VIE", city: "Vienna", name: "Vienna International", country: "Austria" },
  // North America
  { code: "JFK", city: "New York", name: "John F. Kennedy International", country: "United States", aliases: ["nyc"] },
  { code: "EWR", city: "Newark", name: "Newark Liberty International", country: "United States" },
  { code: "LAX", city: "Los Angeles", name: "Los Angeles International", country: "United States" },
  { code: "SFO", city: "San Francisco", name: "San Francisco International", country: "United States" },
  { code: "ORD", city: "Chicago", name: "O'Hare International", country: "United States" },
  { code: "MIA", city: "Miami", name: "Miami International", country: "United States" },
  { code: "SEA", city: "Seattle", name: "Seattle-Tacoma International", country: "United States" },
  { code: "DFW", city: "Dallas", name: "Dallas/Fort Worth International", country: "United States" },
  { code: "ATL", city: "Atlanta", name: "Hartsfield-Jackson Atlanta", country: "United States" },
  { code: "BOS", city: "Boston", name: "Logan International", country: "United States" },
  { code: "YYZ", city: "Toronto", name: "Toronto Pearson International", country: "Canada" },
  { code: "YVR", city: "Vancouver", name: "Vancouver International", country: "Canada" },
];

export function filterAirports(query: string): AirportInfo[] {
  const q = query.trim().toLowerCase();
  if (!q) return AIRPORTS.slice(0, 8);
  return AIRPORTS.filter((a) => {
    if (a.code.toLowerCase().startsWith(q)) return true;
    if (a.city.toLowerCase().includes(q)) return true;
    if (a.name.toLowerCase().includes(q)) return true;
    if (a.country.toLowerCase().includes(q)) return true;
    return a.aliases?.some((al) => al.includes(q)) ?? false;
  }).slice(0, 8);
}

export function findAirportByText(raw: string): AirportInfo | undefined {
  const clean = raw.trim().toLowerCase();
  if (!clean) return undefined;

  const exactCode = AIRPORTS.find((a) => a.code.toLowerCase() === clean);
  if (exactCode) return exactCode;

  const codeMatch = clean.match(/\(([a-z]{3})\)/i);
  if (codeMatch) {
    const found = AIRPORTS.find((a) => a.code.toLowerCase() === codeMatch[1].toLowerCase());
    if (found) return found;
  }

  return AIRPORTS.find(
    (a) =>
      a.city.toLowerCase() === clean ||
      a.aliases?.includes(clean) ||
      a.city.toLowerCase().startsWith(clean)
  );
}

export function extractIataCode(raw: string): string {
  const matched = findAirportByText(raw);
  if (matched) return matched.code;
  const upper = raw.trim().toUpperCase();
  if (/^[A-Z]{3}$/.test(upper)) return upper;
  return "";
}

function toYYMMDD(dateStr: string): string {
  // YYYY-MM-DD -> YYMMDD
  const parts = dateStr.split("-");
  if (parts.length !== 3) return "";
  return `${parts[0].slice(2)}${parts[1]}${parts[2]}`;
}

function toDDMMYYYYSlash(dateStr: string): string {
  const parts = dateStr.split("-");
  if (parts.length !== 3) return "";
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function getDefaultFlightDate(daysAhead = 7): string {
  const d = new Date(Date.now() + daysAhead * 86400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function buildFlightBookingLinks(params: {
  fromRaw: string;
  toRaw: string;
  departDate: string;
  returnDate?: string;
  tripType: "oneway" | "roundtrip";
  passengers: number;
  cabin: FlightCabin;
}): FlightPortalLink[] {
  const fromCode = extractIataCode(params.fromRaw);
  const toCode = extractIataCode(params.toRaw);
  const fromLabel = fromCode || params.fromRaw.trim();
  const toLabel = toCode || params.toRaw.trim();
  const pax = Math.max(1, Math.min(9, params.passengers));
  const isRound = params.tripType === "roundtrip" && Boolean(params.returnDate);

  const cabinLabel =
    params.cabin === "premium"
      ? "premium economy"
      : params.cabin === "business"
        ? "business"
        : params.cabin === "first"
          ? "first class"
          : "economy";

  const googleQuery = isRound
    ? `Flights from ${fromLabel} to ${toLabel} on ${params.departDate} returning ${params.returnDate} ${pax} adults ${cabinLabel}`
    : `One way flights from ${fromLabel} to ${toLabel} on ${params.departDate} ${pax} adults ${cabinLabel}`;

  const skyCabin =
    params.cabin === "premium"
      ? "premiumeconomy"
      : params.cabin === "business"
        ? "business"
        : params.cabin === "first"
          ? "first"
          : "economy";

  const kayakCabin =
    params.cabin === "premium"
      ? "premium"
      : params.cabin === "business"
        ? "business"
        : params.cabin === "first"
          ? "first"
          : "economy";

  const mmtCabin =
    params.cabin === "premium"
      ? "PE"
      : params.cabin === "business"
        ? "B"
        : params.cabin === "first"
          ? "F"
          : "E";

  const skyFrom = (fromCode || fromLabel).toLowerCase();
  const skyTo = (toCode || toLabel).toLowerCase();
  const depYYMMDD = toYYMMDD(params.departDate);
  const retYYMMDD = params.returnDate ? toYYMMDD(params.returnDate) : "";

  const links: FlightPortalLink[] = [
    {
      id: "google-flights",
      name: "Google Flights",
      description: "Live fare calendar, airline comparison & direct booking links",
      url: `https://www.google.com/travel/flights?q=${encodeURIComponent(googleQuery)}`,
      accentLabel: "Compare all airlines",
    },
  ];

  if (fromCode && toCode) {
    links.push({
      id: "skyscanner",
      name: "Skyscanner",
      description: "Compare budget carriers & OTAs worldwide with price alerts",
      url: `https://www.skyscanner.com/transport/flights/${encodeURIComponent(
        skyFrom
      )}/${encodeURIComponent(skyTo)}/${encodeURIComponent(depYYMMDD)}${
        isRound && retYYMMDD ? `/${encodeURIComponent(retYYMMDD)}` : ""
      }/?adults=${pax}&cabinclass=${skyCabin}`,
      accentLabel: "Global fares",
    });

    links.push({
      id: "kayak",
      name: "Kayak",
      description: "Fast matrix view across direct & connecting flights",
      url: `https://www.kayak.com/flights/${encodeURIComponent(fromCode)}-${encodeURIComponent(
        toCode
      )}/${encodeURIComponent(params.departDate)}${
        isRound && params.returnDate ? `/${encodeURIComponent(params.returnDate)}` : ""
      }/${pax}adults/${kayakCabin}`,
      accentLabel: "Flexible dates",
    });

    const mmtDate = toDDMMYYYYSlash(params.departDate);
    const mmtRet = params.returnDate ? toDDMMYYYYSlash(params.returnDate) : "";
    const mmtItinerary = isRound && mmtRet
      ? `${fromCode}-${toCode}-${mmtDate}_${toCode}-${fromCode}-${mmtRet}`
      : `${fromCode}-${toCode}-${mmtDate}`;

    links.push({
      id: "makemytrip",
      name: "MakeMyTrip",
      description: "Popular for Indian domestic & international ticket booking",
      url: `https://www.makemytrip.com/flight/search?itinerary=${encodeURIComponent(
        mmtItinerary
      )}&tripType=${isRound ? "R" : "O"}&paxType=A-${pax}_C-0_I-0&intl=false&cabinClass=${mmtCabin}`,
      accentLabel: "India & Intl",
    });

    links.push({
      id: "cleartrip",
      name: "Cleartrip",
      description: "Clean booking flow with UPI, card & instant e-ticket",
      url: `https://www.cleartrip.com/flights/results?adults=${pax}&childs=0&infants=0&class=${encodeURIComponent(
        params.cabin === "business" ? "Business" : params.cabin === "first" ? "First" : "Economy"
      )}&depart_date=${encodeURIComponent(mmtDate)}&from=${encodeURIComponent(
        fromCode
      )}&to=${encodeURIComponent(toCode)}${
        isRound && mmtRet ? `&return_date=${encodeURIComponent(mmtRet)}` : ""
      }`,
      accentLabel: "Quick checkout",
    });
  }

  links.push({
    id: "expedia",
    name: "Expedia",
    description: "Flights, hotels & flexible cancellation bundle fares",
    url: `https://www.expedia.com/Flights-Search?trip=${
      isRound ? "roundtrip" : "oneway"
    }&leg1=from:${encodeURIComponent(fromLabel)},to:${encodeURIComponent(
      toLabel
    )},departure:${encodeURIComponent(params.departDate)}TANYT${
      isRound && params.returnDate
        ? `&leg2=from:${encodeURIComponent(toLabel)},to:${encodeURIComponent(
            fromLabel
          )},departure:${encodeURIComponent(params.returnDate)}TANYT`
        : ""
    }&passengers=adults:${pax}&mode=search`,
    accentLabel: "Flight + hotel",
  });

  return links;
}

export function detectFlightIntent(text: string): FlightPrefill | null {
  const raw = text.trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  const hasFlightKeyword = /\b(flight|flights|air ticket|plane ticket|airfare|airline ticket|book.{0,12}flight|fly from|ticket from)\b/i.test(
    lower
  );
  if (!hasFlightKeyword) return null;

  const prefill: FlightPrefill = {};

  // Match "from X to Y"
  const routeMatch = raw.match(
    /\bfrom\s+([a-zA-Z\s]{2,24}?)\s+to\s+([a-zA-Z\s]{2,24}?)(?:\s+(?:on|next|tomorrow|today|for|returning|round|one|with|\d)|[.,!?]|$)/i
  );
  if (routeMatch) {
    const fromAirport = findAirportByText(routeMatch[1].trim());
    const toAirport = findAirportByText(routeMatch[2].trim());
    prefill.from = fromAirport ? `${fromAirport.city} (${fromAirport.code})` : routeMatch[1].trim();
    prefill.to = toAirport ? `${toAirport.city} (${toAirport.code})` : routeMatch[2].trim();
  } else {
    // Match "X to Y flight"
    const shortMatch = raw.match(
      /\b([a-zA-Z]{3,16})\s+to\s+([a-zA-Z]{3,16})\b/i
    );
    if (shortMatch) {
      const fromAirport = findAirportByText(shortMatch[1]);
      const toAirport = findAirportByText(shortMatch[2]);
      if (fromAirport && toAirport) {
        prefill.from = `${fromAirport.city} (${fromAirport.code})`;
        prefill.to = `${toAirport.city} (${toAirport.code})`;
      }
    }
  }

  if (/\bround[\s-]?trip|return\b/i.test(lower)) {
    prefill.tripType = "roundtrip";
  } else if (/\bone[\s-]?way\b/i.test(lower)) {
    prefill.tripType = "oneway";
  }

  if (/\btomorrow\b/i.test(lower)) {
    prefill.departDate = getDefaultFlightDate(1);
  } else if (/\btoday\b/i.test(lower)) {
    prefill.departDate = getDefaultFlightDate(0);
  } else {
    const isoDate = raw.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
    if (isoDate) prefill.departDate = isoDate[1];
  }

  if (/\bbusiness\b/i.test(lower)) prefill.cabin = "business";
  else if (/\bfirst class\b/i.test(lower)) prefill.cabin = "first";
  else if (/\bpremium economy\b/i.test(lower)) prefill.cabin = "premium";

  const paxMatch = lower.match(/\b([1-9])\s*(?:passengers?|adults?|tickets?|people|persons?)\b/);
  if (paxMatch) prefill.passengers = Number(paxMatch[1]);

  return prefill;
}
