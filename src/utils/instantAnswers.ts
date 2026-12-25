export type InstantAnswerCard =
  | {
      kind: "calculator";
      title: string;
      expression: string;
      result: string;
    }
  | {
      kind: "unit";
      title: string;
      inputLabel: string;
      outputLabel: string;
      formula?: string;
    }
  | {
      kind: "dictionary";
      word: string;
      phonetic?: string;
      audioUrl?: string;
      meanings: Array<{
        partOfSpeech: string;
        definition: string;
        example?: string;
      }>;
      sourceUrl?: string;
    }
  | {
      kind: "weather";
      location: string;
      tempC: number;
      tempF: number;
      condition: string;
      humidity?: number;
      windKmh?: number;
      feelsLikeC?: number;
      sourceUrl: string;
    }
  | {
      kind: "currency";
      amount: number;
      from: string;
      to: string;
      converted: number;
      rate: number;
      updatedDate: string;
      topRates: Array<{ code: string; value: number }>;
      sourceUrl: string;
    }
  | {
      kind: "crypto";
      title: string;
      items: Array<{
        symbol: string;
        name: string;
        usd: number;
        inr?: number;
        change24h?: number;
      }>;
      sourceUrl: string;
    };

/**
 * Safe recursive-descent math expression evaluator (no eval / new Function).
 */
export function evaluateSafeMath(rawQuery: string): InstantAnswerCard | null {
  let expr = rawQuery
    .trim()
    .replace(/^(?:what\s+is|calculate|compute|solve|eval(?:uate)?)\s+/i, "")
    .replace(/[=?]+$/g, "")
    .replace(/[×x]/g, "*")
    .replace(/÷/g, "/")
    .replace(/,/g, "")
    .replace(/\bpi\b/gi, String(Math.PI))
    .replace(/\s+/g, "");

  // Require at least one operator or math function and only safe characters
  if (!/[+\-*/^%]|sqrt\(|sin\(|cos\(|tan\(|log\(|abs\(/i.test(expr)) return null;
  if (!/^[0-9+\-*/^().%a-zA-Z]+$/.test(expr)) return null;
  if (expr.length > 80) return null;

  // Reject bare English words with hyphens like "well-known" or "e-mail"
  const strippedFuncs = expr.replace(/\b(sqrt|sin|cos|tan|log|ln|abs)\b/gi, "");
  if (/[a-zA-Z]/.test(strippedFuncs)) return null;

  let pos = 0;

  const parseExpression = (): number => {
    let val = parseTerm();
    while (pos < expr.length && (expr[pos] === "+" || expr[pos] === "-")) {
      const op = expr[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (pos < expr.length && (expr[pos] === "*" || expr[pos] === "/" || expr[pos] === "%")) {
      const op = expr[pos++];
      const rhs = parsePower();
      if (op === "*") val *= rhs;
      else if (op === "/") {
        if (rhs === 0) throw new Error("Division by zero");
        val /= rhs;
      } else {
        val %= rhs;
      }
    }
    return val;
  };

  const parsePower = (): number => {
    let val = parseUnary();
    if (pos < expr.length && expr[pos] === "^") {
      pos++;
      val = Math.pow(val, parsePower());
    }
    return val;
  };

  const parseUnary = (): number => {
    if (pos < expr.length && expr[pos] === "+") {
      pos++;
      return parseUnary();
    }
    if (pos < expr.length && expr[pos] === "-") {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (expr[pos] === "(") {
      pos++;
      const val = parseExpression();
      if (expr[pos] !== ")") throw new Error("Missing closing parenthesis");
      pos++;
      return val;
    }

    const fnMatch = expr.slice(pos).match(/^(sqrt|sin|cos|tan|log|ln|abs)\(/i);
    if (fnMatch) {
      const fn = fnMatch[1].toLowerCase();
      pos += fnMatch[0].length;
      const arg = parseExpression();
      if (expr[pos] !== ")") throw new Error("Missing closing parenthesis");
      pos++;
      if (fn === "sqrt") return Math.sqrt(arg);
      if (fn === "sin") return Math.sin(arg);
      if (fn === "cos") return Math.cos(arg);
      if (fn === "tan") return Math.tan(arg);
      if (fn === "log") return Math.log10(arg);
      if (fn === "ln") return Math.log(arg);
      if (fn === "abs") return Math.abs(arg);
    }

    const numMatch = expr.slice(pos).match(/^\d+(?:\.\d+)?/);
    if (!numMatch) throw new Error("Invalid token");
    pos += numMatch[0].length;
    let val = Number(numMatch[0]);
    if (expr[pos] === "%" && (pos + 1 === expr.length || /[+\-*/^)]/.test(expr[pos + 1]))) {
      pos++;
      val /= 100;
    }
    return val;
  };

  try {
    const result = parseExpression();
    if (pos !== expr.length || !Number.isFinite(result)) return null;
    const formatted = Number.isInteger(result)
      ? result.toLocaleString("en-US")
      : Number(result.toPrecision(10)).toString();
    return {
      kind: "calculator",
      title: "Calculator",
      expression: rawQuery.trim().replace(/[=?]+$/g, ""),
      result: formatted,
    };
  } catch {
    return null;
  }
}

const LENGTH_TO_M: Record<string, number> = {
  mm: 0.001,
  millimeter: 0.001,
  millimeters: 0.001,
  cm: 0.01,
  centimeter: 0.01,
  centimeters: 0.01,
  m: 1,
  meter: 1,
  meters: 1,
  metre: 1,
  metres: 1,
  km: 1000,
  kilometer: 1000,
  kilometers: 1000,
  kilometre: 1000,
  kilometres: 1000,
  in: 0.0254,
  inch: 0.0254,
  inches: 0.0254,
  ft: 0.3048,
  foot: 0.3048,
  feet: 0.3048,
  yd: 0.9144,
  yard: 0.9144,
  yards: 0.9144,
  mi: 1609.344,
  mile: 1609.344,
  miles: 1609.344,
};

const WEIGHT_TO_KG: Record<string, number> = {
  mg: 0.000001,
  g: 0.001,
  gram: 0.001,
  grams: 0.001,
  kg: 1,
  kilogram: 1,
  kilograms: 1,
  kilo: 1,
  kilos: 1,
  lb: 0.45359237,
  lbs: 0.45359237,
  pound: 0.45359237,
  pounds: 0.45359237,
  oz: 0.028349523,
  ounce: 0.028349523,
  ounces: 0.028349523,
  ton: 1000,
  tons: 1000,
  tonne: 1000,
  tonnes: 1000,
};

const DATA_TO_MB: Record<string, number> = {
  kb: 1 / 1024,
  mb: 1,
  gb: 1024,
  tb: 1024 * 1024,
  pb: 1024 * 1024 * 1024,
};

const SPEED_TO_KMH: Record<string, number> = {
  kmh: 1,
  "km/h": 1,
  kph: 1,
  mph: 1.609344,
  "m/s": 3.6,
  mps: 3.6,
  knot: 1.852,
  knots: 1.852,
};

export function evaluateUnitConversion(rawQuery: string): InstantAnswerCard | null {
  const m = rawQuery
    .trim()
    .match(/^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*([a-zA-Z°/]+)\s+(?:to|in|into)\s+([a-zA-Z°/]+)$/i);
  if (!m) return null;

  const amount = Number(m[1]);
  if (!Number.isFinite(amount)) return null;
  const fromRaw = m[2].toLowerCase().replace("°", "");
  const toRaw = m[3].toLowerCase().replace("°", "");

  const fmt = (n: number) =>
    Math.abs(n) >= 1000
      ? n.toLocaleString("en-US", { maximumFractionDigits: 4 })
      : Number(n.toPrecision(8)).toString();

  // Temperature
  const tempUnit = (u: string): "c" | "f" | "k" | null => {
    if (u === "c" || u === "celsius") return "c";
    if (u === "f" || u === "fahrenheit") return "f";
    if (u === "k" || u === "kelvin") return "k";
    return null;
  };
  const tf = tempUnit(fromRaw);
  const tt = tempUnit(toRaw);
  if (tf && tt && tf !== tt) {
    let c = amount;
    if (tf === "f") c = ((amount - 32) * 5) / 9;
    if (tf === "k") c = amount - 273.15;
    let out = c;
    if (tt === "f") out = (c * 9) / 5 + 32;
    if (tt === "k") out = c + 273.15;
    const label = (u: "c" | "f" | "k") => (u === "c" ? "°C" : u === "f" ? "°F" : "K");
    return {
      kind: "unit",
      title: "Temperature Converter",
      inputLabel: `${amount} ${label(tf)}`,
      outputLabel: `${fmt(out)} ${label(tt)}`,
    };
  }

  const checkTable = (table: Record<string, number>, title: string): InstantAnswerCard | null => {
    if (table[fromRaw] !== undefined && table[toRaw] !== undefined && fromRaw !== toRaw) {
      const out = (amount * table[fromRaw]) / table[toRaw];
      return {
        kind: "unit",
        title,
        inputLabel: `${amount} ${m[2]}`,
        outputLabel: `${fmt(out)} ${m[3]}`,
      };
    }
    return null;
  };

  return (
    checkTable(LENGTH_TO_M, "Length Converter") ||
    checkTable(WEIGHT_TO_KG, "Weight Converter") ||
    checkTable(DATA_TO_MB, "Data Size Converter") ||
    checkTable(SPEED_TO_KMH, "Speed Converter")
  );
}

const WMO_CODES: Record<number, string> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Foggy",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Severe thunderstorm with hail",
};

export async function fetchOpenMeteoWeather(city: string): Promise<InstantAnswerCard | null> {
  const cleaned = city.replace(/\b(today|now|forecast|current|report|live)\b/gi, "").trim();
  if (cleaned.length < 2) return null;

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleaned)}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (!geoRes.ok) return null;
    const geoData = (await geoRes.json()) as {
      results?: Array<{
        name: string;
        admin1?: string;
        country?: string;
        latitude: number;
        longitude: number;
      }>;
    };
    const loc = geoData.results?.[0];
    if (!loc) return null;

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (!wxRes.ok) return null;
    const wx = (await wxRes.json()) as {
      current?: {
        temperature_2m?: number;
        relative_humidity_2m?: number;
        apparent_temperature?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
    };
    const cur = wx.current;
    if (typeof cur?.temperature_2m !== "number") return null;

    const tempC = Math.round(cur.temperature_2m * 10) / 10;
    const tempF = Math.round((tempC * 9) / 5 + 32);
    const locationLabel = [loc.name, loc.admin1, loc.country].filter(Boolean).join(", ");

    return {
      kind: "weather",
      location: locationLabel,
      tempC,
      tempF,
      condition: WMO_CODES[cur.weather_code ?? 0] || "Clear",
      humidity: typeof cur.relative_humidity_2m === "number" ? cur.relative_humidity_2m : undefined,
      windKmh: typeof cur.wind_speed_10m === "number" ? cur.wind_speed_10m : undefined,
      feelsLikeC:
        typeof cur.apparent_temperature === "number"
          ? Math.round(cur.apparent_temperature * 10) / 10
          : undefined,
      sourceUrl: `https://open-meteo.com/`,
    };
  } catch {
    return null;
  }
}

export async function fetchDictionaryDefinition(word: string): Promise<InstantAnswerCard | null> {
  const cleanWord = word.trim().toLowerCase();
  if (!/^[a-z-]{2,32}$/.test(cleanWord)) return null;

  try {
    const res = await fetch(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(cleanWord)}`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{
      word?: string;
      phonetic?: string;
      phonetics?: Array<{ text?: string; audio?: string }>;
      meanings?: Array<{
        partOfSpeech?: string;
        definitions?: Array<{ definition?: string; example?: string }>;
      }>;
      sourceUrls?: string[];
    }>;
    const entry = data?.[0];
    if (!entry?.word || !entry.meanings?.length) return null;

    const phonetic =
      entry.phonetic || entry.phonetics?.find((p) => p.text)?.text || undefined;
    const audioUrl =
      entry.phonetics?.find((p) => p.audio && p.audio.startsWith("https://"))?.audio || undefined;

    const meanings = entry.meanings.slice(0, 3).flatMap((m) =>
      (m.definitions || []).slice(0, 1).map((d) => ({
        partOfSpeech: m.partOfSpeech || "word",
        definition: d.definition || "",
        example: d.example,
      }))
    );

    if (meanings.filter((m) => m.definition).length === 0) return null;
    return {
      kind: "dictionary",
      word: entry.word,
      phonetic,
      audioUrl,
      meanings: meanings.filter((m) => m.definition),
      sourceUrl: entry.sourceUrls?.[0],
    };
  } catch {
    return null;
  }
}

const KNOWN_CURRENCIES = new Set([
  "USD", "EUR", "GBP", "INR", "JPY", "AUD", "CAD", "CHF", "CNY", "HKD",
  "SGD", "AED", "SAR", "NZD", "ZAR", "KRW", "BRL", "MXN", "RUB", "PKR",
  "BDT", "THB", "MYR", "IDR", "PHP", "VND", "TRY", "SEK", "NOK", "DKK",
]);

export async function fetchCurrencyCard(
  amount: number,
  fromCode: string,
  toCode: string
): Promise<InstantAnswerCard | null> {
  const from = fromCode.toUpperCase();
  const to = toCode.toUpperCase();
  if (!KNOWN_CURRENCIES.has(from) || !KNOWN_CURRENCIES.has(to)) return null;

  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`, {
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      result?: string;
      time_last_update_utc?: string;
      rates?: Record<string, number>;
    };
    const rate = data.rates?.[to];
    if (data.result !== "success" || typeof rate !== "number") return null;

    const topCodes = ["USD", "EUR", "GBP", "INR", "JPY", "AED", "CAD", "AUD"].filter(
      (c) => c !== from && data.rates?.[c] !== undefined
    );

    return {
      kind: "currency",
      amount,
      from,
      to,
      converted: amount * rate,
      rate,
      updatedDate: (data.time_last_update_utc || "Live").replace(/\s*\+\d+$/, ""),
      topRates: topCodes.slice(0, 5).map((code) => ({
        code,
        value: Number((data.rates![code] || 0).toFixed(4)),
      })),
      sourceUrl: "https://www.exchangerate-api.com/",
    };
  } catch {
    return null;
  }
}

export async function fetchCryptoCard(): Promise<InstantAnswerCard | null> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,binancecoin,ripple,dogecoin&vs_currencies=usd,inr&include_24hr_change=true",
      { signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Record<
      string,
      { usd?: number; inr?: number; usd_24h_change?: number }
    >;

    const meta: Array<{ id: string; symbol: string; name: string }> = [
      { id: "bitcoin", symbol: "BTC", name: "Bitcoin" },
      { id: "ethereum", symbol: "ETH", name: "Ethereum" },
      { id: "solana", symbol: "SOL", name: "Solana" },
      { id: "binancecoin", symbol: "BNB", name: "BNB" },
      { id: "ripple", symbol: "XRP", name: "XRP" },
      { id: "dogecoin", symbol: "DOGE", name: "Dogecoin" },
    ];

    const items = meta
      .filter((m) => typeof data[m.id]?.usd === "number")
      .map((m) => ({
        symbol: m.symbol,
        name: m.name,
        usd: data[m.id].usd!,
        inr: data[m.id].inr,
        change24h: data[m.id].usd_24h_change,
      }));

    if (items.length === 0) return null;
    return {
      kind: "crypto",
      title: "Live Cryptocurrency Prices",
      items,
      sourceUrl: "https://www.coingecko.com/",
    };
  } catch {
    return null;
  }
}

/**
 * Resolves the highest-value Google-style Instant Answer card for any search query.
 */
export async function resolveInstantAnswer(rawQuery: string): Promise<InstantAnswerCard | null> {
  const trimmed = rawQuery.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  // 1. Synchronous Calculator
  const mathCard = evaluateSafeMath(trimmed);
  if (mathCard) return mathCard;

  // 2. Synchronous Unit Conversion
  const unitCard = evaluateUnitConversion(trimmed);
  if (unitCard) return unitCard;

  // 3. Currency / Forex Conversion (e.g. "100 USD to INR", "USD to INR", "exchange rate")
  const fxMatch = trimmed.match(/^(?:convert\s+)?(\d+(?:\.\d+)?)?\s*([a-zA-Z]{3})\s+(?:to|in)\s+([a-zA-Z]{3})$/i);
  if (fxMatch && KNOWN_CURRENCIES.has(fxMatch[2].toUpperCase()) && KNOWN_CURRENCIES.has(fxMatch[3].toUpperCase())) {
    const amount = fxMatch[1] ? Number(fxMatch[1]) : 1;
    const card = await fetchCurrencyCard(Number.isFinite(amount) && amount > 0 ? amount : 1, fxMatch[2], fxMatch[3]);
    if (card) return card;
  } else if (/\b(exchange rate|currency rate|forex rate)\b/i.test(lower)) {
    const card = await fetchCurrencyCard(1, "USD", "INR");
    if (card) return card;
  }

  // 4. Weather
  const wxMatch =
    trimmed.match(/^(?:what'?s\s+the\s+|current\s+|live\s+)?(?:weather|temperature|forecast)\s+(?:in|for|at|of)\s+([a-zA-Z\s,]{2,40})$/i) ||
    trimmed.match(/^([a-zA-Z\s]{2,35})\s+(?:weather|temperature|forecast)$/i);
  if (wxMatch && !/\b(news|stock|price)\b/i.test(lower)) {
    const card = await fetchOpenMeteoWeather(wxMatch[1].trim());
    if (card) return card;
  }

  // 5. Crypto
  if (/\b(bitcoin|btc|ethereum|eth|solana|sol|crypto|cryptocurrency|dogecoin|xrp|bnb)\b/i.test(lower)) {
    const card = await fetchCryptoCard();
    if (card) return card;
  }

  // 6. Dictionary Definition
  const defMatch =
    trimmed.match(/^(?:define|definition\s+of|meaning\s+of|what\s+does)\s+([a-zA-Z-]{2,30})(?:\s+mean)?\??$/i) ||
    trimmed.match(/^([a-zA-Z-]{2,30})\s+(?:meaning|definition)$/i);
  if (defMatch) {
    const card = await fetchDictionaryDefinition(defMatch[1]);
    if (card) return card;
  }

  return null;
}
