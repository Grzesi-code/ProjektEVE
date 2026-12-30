/**
 * EVE card protocol: assistant answers can embed rich, natively rendered cards as fenced
 * JSON blocks (```eve-card … ```) inside ordinary markdown. The chat renderer (packages/ui)
 * turns each valid block into a polished React Native card; invalid blocks fall back to a
 * plain code block, so a sloppy model can never break the conversation.
 *
 * Design note: this is the "prebuilt answer card" pattern (like ChatGPT's weather card) —
 * the model only supplies a few tokens of data, EVE owns the look. No HTML, no WebView,
 * no model-authored code.
 */

/** Fence language the model uses for card blocks. */
export const EVE_CARD_FENCE = 'eve-card';

export type WeatherIcon =
  | 'sun'
  | 'clear-night'
  | 'partly-cloudy'
  | 'cloudy'
  | 'rain'
  | 'drizzle'
  | 'snow'
  | 'thunder'
  | 'fog'
  | 'wind';

export type EveWeatherCard = {
  type: 'weather';
  /** city / place, e.g. "Warszawa, Polska" */
  location: string;
  /** current temperature in °C */
  temp: number;
  /** human description, e.g. "Umiarkowane zachmurzenie" */
  condition?: string;
  icon?: WeatherIcon;
  feelsLike?: number;
  min?: number;
  max?: number;
  /** precipitation chance, % */
  precip?: number;
  /** free-form timestamp label, e.g. "30 grudnia, godz. 22:20" */
  updated?: string;
  /** one or two sentences of commentary shown under the metrics */
  summary?: string;
};

export type EveFileCard = {
  type: 'file';
  name: string;
  /** "2.4 MB" or a byte count */
  size?: string | number;
  mime?: string;
  note?: string;
};

export type EveLocationCard = {
  type: 'location';
  name: string;
  lat?: number;
  lon?: number;
  note?: string;
};

export type StatsTone = 'default' | 'ok' | 'warn' | 'accent';

export type EveStatsCard = {
  type: 'stats';
  title?: string;
  /** 1–6 metric tiles */
  items: Array<{ label: string; value: string; hint?: string; tone?: StatsTone }>;
};

/** Generic escape hatch for "presenting something" that is not a weather/file/location/stats set. */
export type EveNoteCard = {
  type: 'note';
  title?: string;
  text: string;
  badge?: string;
};

export type EveCard = EveWeatherCard | EveFileCard | EveLocationCard | EveStatsCard | EveNoteCard;

/** Accepted spellings for the weather icon (models are not picky; the renderer is). */
const ICON_ALIASES: Record<string, WeatherIcon> = {
  sun: 'sun',
  sunny: 'sun',
  'clear-sky': 'sun',
  clear: 'sun',
  moon: 'clear-night',
  night: 'clear-night',
  'clear-night': 'clear-night',
  'partly-cloudy': 'partly-cloudy',
  'partly cloudy': 'partly-cloudy',
  partlycloudy: 'partly-cloudy',
  cloud: 'cloudy',
  cloudy: 'cloudy',
  'overcast': 'cloudy',
  rain: 'rain',
  rainy: 'rain',
  shower: 'rain',
  'showers': 'rain',
  drizzle: 'drizzle',
  snowy: 'snow',
  snow: 'snow',
  thunder: 'thunder',
  storm: 'thunder',
  'thunderstorm': 'thunder',
  fog: 'fog',
  foggy: 'fog',
  mist: 'fog',
  wind: 'wind',
  windy: 'wind',
  breeze: 'wind',
};

function toNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value.replace(',', '.').replace(/[^0-9.\-+eE]/g, '');
    if (!cleaned) return undefined;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function toText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeIcon(value: unknown): WeatherIcon | undefined {
  const raw = toText(value)?.toLowerCase();
  if (!raw) return undefined;
  return ICON_ALIASES[raw] ?? undefined;
}

function normalizeStatsTone(value: unknown): StatsTone | undefined {
  const raw = toText(value)?.toLowerCase();
  if (raw === 'ok' || raw === 'good' || raw === 'success') return 'ok';
  if (raw === 'warn' || raw === 'warning') return 'warn';
  if (raw === 'accent' || raw === 'danger' || raw === 'bad' || raw === 'error') return 'accent';
  return undefined;
}

/**
 * Parses one ```eve-card block body into a validated card. Returns `null` for anything the
 * renderer cannot safely show (bad JSON, unknown type, missing required fields) so the caller
 * can fall back to a plain code block.
 */
export function parseEveCard(raw: string): EveCard | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const obj = data as Record<string, unknown>;
  const type = toText(obj.type)?.toLowerCase();

  if (type === 'weather') {
    const location = toText(obj.location) ?? toText(obj.city) ?? toText(obj.place);
    const temp = toNumber(obj.temp ?? obj.temperature ?? obj.tempC);
    if (!location || temp === undefined) return null;
    return {
      type: 'weather',
      location,
      temp: Math.round(temp * 10) / 10,
      condition: toText(obj.condition) ?? toText(obj.description) ?? toText(obj.text),
      icon: normalizeIcon(obj.icon ?? obj.weatherIcon ?? obj.symbol),
      feelsLike: toNumber(obj.feelsLike ?? obj.feels_like ?? obj.apparent),
      min: toNumber(obj.min ?? obj.minTemp ?? obj.tempMin ?? obj.low),
      max: toNumber(obj.max ?? obj.maxTemp ?? obj.tempMax ?? obj.high),
      precip: toNumber(obj.precip ?? obj.precipitation ?? obj.rain ?? obj.chanceOfRain),
      updated: toText(obj.updated ?? obj.time ?? obj.timestamp ?? obj.asOf),
      summary: toText(obj.summary ?? obj.note ?? obj.comment),
    };
  }

  if (type === 'file') {
    const name = toText(obj.name) ?? toText(obj.fileName) ?? toText(obj.filename);
    if (!name) return null;
    const rawSize = obj.size ?? obj.bytes ?? obj.sizeBytes;
    const size = typeof rawSize === 'number' && Number.isFinite(rawSize) ? rawSize : toText(rawSize);
    return { type: 'file', name, size, mime: toText(obj.mime ?? obj.mimeType ?? obj.type2), note: toText(obj.note ?? obj.description) };
  }

  if (type === 'location') {
    const name = toText(obj.name) ?? toText(obj.title) ?? toText(obj.place);
    if (!name) return null;
    const lat = toNumber(obj.lat ?? obj.latitude);
    const lon = toNumber(obj.lon ?? obj.lng ?? obj.longitude);
    return {
      type: 'location',
      name,
      lat: lat !== undefined && lat >= -90 && lat <= 90 ? lat : undefined,
      lon: lon !== undefined && lon >= -180 && lon <= 180 ? lon : undefined,
      note: toText(obj.note ?? obj.description ?? obj.address),
    };
  }

  if (type === 'stats' || type === 'metrics') {
    const rawItems = Array.isArray(obj.items) ? obj.items : Array.isArray(obj.stats) ? obj.stats : undefined;
    if (!rawItems) return null;
    const items: EveStatsCard['items'] = [];
    for (const entry of rawItems) {
      if (items.length >= 6) break;
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const label = toText(e.label) ?? toText(e.name) ?? toText(e.title);
      const value = toText(e.value) ?? (e.value !== undefined && e.value !== null ? String(e.value) : undefined);
      if (!label || value === undefined) continue;
      items.push({ label, value, hint: toText(e.hint ?? e.sub ?? e.delta), tone: normalizeStatsTone(e.tone ?? e.color) });
    }
    if (items.length === 0) return null;
    return { type: 'stats', title: toText(obj.title) ?? toText(obj.heading), items };
  }

  if (type === 'note' || type === 'card') {
    const text = toText(obj.text) ?? toText(obj.body) ?? toText(obj.content);
    if (!text) return null;
    return { type: 'note', title: toText(obj.title) ?? toText(obj.heading), text, badge: toText(obj.badge ?? obj.tag) };
  }

  return null;
}

/**
 * The AGENTS.md section teaching the model the card catalog. Kept in core so the instructions
 * and the parser can never drift apart (and so tests can assert both sides).
 */
export function renderCardsPrompt(): string {
  return [
    '## Karty wizualne (eve-card)',
    '',
    'Odpowiedzi możesz wzbogacić o karty renderowane natywnie w aplikacji EVE. Wklej w treść',
    'odpowiedzi blok JSON w ogrodzeniu ```eve-card (po jednym bloku na kartę, czysty JSON, bez',
    'komentarzy i bez przecinków na końcu):',
    '',
    '- `weather` — pogoda (obowiązkowe: `location`, `temp` w °C):',
    '  {"type":"weather","location":"Warszawa, Polska","temp":6,"condition":"Umiarkowane zachmurzenie","icon":"cloudy","feelsLike":5,"min":4,"max":7,"precip":25,"updated":"30 grudnia, godz. 22:20","summary":"W skrócie: jesienna aura."}',
    '  `icon` — jedno z: sun, clear-night, partly-cloudy, cloudy, rain, drizzle, snow, thunder, fog, wind.',
    '- `file` — podsumowanie pliku (obowiązkowe: `name`):',
    '  {"type":"file","name":"raport.pdf","size":"2.4 MB","note":"Trzy strony, tabela po stronie 2."}',
    '- `location` — miejsce (obowiązkowe: `name`):',
    '  {"type":"location","name":"Warszawa","lat":52.23,"lon":21.01,"note":"Stare Miasto, punkt zmapowany."}',
    '- `stats` — rząd kafelków metryk (obowiązkowe: `items` z `label` i `value`; maks. 6):',
    '  {"type":"stats","title":"Kwartał","items":[{"label":"Przychód","value":"1,2 mln zł","hint":"+12%","tone":"ok"}]}',
    '  `tone` — jedno z: default, ok, warn, accent.',
    '- `note` — dowolna karta z tytułem i tekstem (obowiązkowe: `text`):',
    '  {"type":"note","title":"Pamiętaj","text":"Odbiór paczki w piątek do 17:00.","badge":"Przypomnienie"}',
    '',
    'Zasady:',
    '- Używaj kart tylko gdy realnie pomogą: pogoda, podsumowania plików/miejsc, zestawy metryk,',
    '  konkretne przypomnienia. Nie zamieniaj każdej odpowiedzi w kartę i nie dubluj karty treścią.',
    '- Karta uzupełnia odpowiedź — wokół karty zostaw krótki, naturalny tekst.',
    '- Podawaj wyłącznie dane, które naprawdę masz (np. z wyszukiwania w sieci). Nie wymyślaj',
    '  pogody, liczb ani lokalizacji; jeśli którychś pól nie znasz, po prostu pomiń.',
    '- Gdy nie masz pewności, czy JSON się powiedzie — napisz odpowiedź zwykłym markdownem.',
  ].join('\n');
}