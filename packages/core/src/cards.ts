/**
 * EVE card protocol v2: assistant answers can embed rich, natively rendered cards as fenced
 * JSON blocks (```eve-card … ```) inside ordinary markdown. The chat renderer (packages/ui)
 * turns each valid block into a polished React Native card; invalid blocks fall back to a
 * plain code block (or to the card's own `fallback` text), so a sloppy model can never break
 * the conversation.
 *
 * Design note: this is the "prebuilt answer card" pattern — the model only supplies a few
 * tokens of data, EVE owns the look. No HTML, no WebView,
 * no model-authored code.
 *
 * Security rules enforced here (the renderer trusts this module):
 *  - raw HTML tags are stripped from every text field,
 *  - only `https:` URLs survive (open/source actions),
 *  - coordinate ranges are validated.
 *
 * There are deliberately NO content limits (the user asked for them gone): long lists and
 * long texts render in full. The parser stays linear, so a huge block just means a long card.
 */

/** Fence language the model uses for card blocks. */
export const EVE_CARD_FENCE = 'eve-card';
/** Schema version of this catalog; bump when fields change incompatibly. */
export const EVE_CARD_SCHEMA_VERSION = 2;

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

/* ---------------------------------- common ---------------------------------- */

export type CardSource = { name: string; url?: string };
export type CardConfidence = 'low' | 'medium' | 'high';

/** `open` is https-only, `navigate` carries coordinates; no cap on the number of actions. */
export type CardAction =
  | { type: 'open'; label: string; url: string }
  | { type: 'copy'; label: string; text: string }
  | { type: 'navigate'; label: string; lat: number; lon: number };

/** Fields every card may carry; extracted by `parseCommon`. */
export type CardCommon = {
  source?: CardSource;
  updated?: string;
  confidence?: CardConfidence;
  /** collapsible extra section */
  details?: string;
  /** shown instead of the card when it cannot be rendered */
  fallback?: string;
  actions?: CardAction[];
};

/* ---------------------------------- types ---------------------------------- */

export type EveWeatherCard = CardCommon & {
  type: 'weather';
  location: string;
  temp: number;
  condition?: string;
  icon?: WeatherIcon;
  feelsLike?: number;
  min?: number;
  max?: number;
  precip?: number;
  wind?: string;
  humidity?: number;
  pressure?: number;
  sunrise?: string;
  sunset?: string;
  /** severe weather alerts */
  alerts?: Array<{ title: string; severity?: string }>;
  /** hourly forecast */
  hourly?: Array<{ time: string; temp: number; icon?: WeatherIcon }>;
  /** multi-day forecast rendered side by side */
  daily?: Array<{ day: string; icon?: WeatherIcon; min?: number; max?: number; precip?: number }>;
  summary?: string;
};

export type EveFileCard = CardCommon & {
  type: 'file';
  name: string;
  size?: string | number;
  mime?: string;
  pages?: number;
  /** https or data: image URL */
  thumbnail?: string;
  note?: string;
};

export type EveLocationCard = CardCommon & {
  type: 'location';
  name: string;
  lat?: number;
  lon?: number;
  distance?: string;
  openHours?: string;
  note?: string;
};

export type StatsTone = 'default' | 'ok' | 'warn' | 'accent';

export type EveStatsCard = CardCommon & {
  type: 'stats';
  title?: string;
  /** unit appended to tile values (e.g. "°C", "zł") */
  unit?: string;
  /** mini bar chart, e.g. 7 daily values */
  sparkline?: number[];
  /** metric tiles */
  items: Array<{ label: string; value: string; hint?: string; trend?: string; tone?: StatsTone }>;
};

export type EveNoteCard = CardCommon & {
  type: 'note';
  title?: string;
  text: string;
  badge?: string;
  pinned?: boolean;
  expiresAt?: string;
  checklist?: Array<{ text: string; checked?: boolean }>;
};

export type EveStepsCard = CardCommon & {
  type: 'steps';
  title?: string;
  items: Array<{ title: string; description?: string }>;
};

export type EveTimelineCard = CardCommon & {
  type: 'timeline';
  title?: string;
  items: Array<{ time: string; title: string; icon?: string; note?: string }>;
};

export type EveTableCard = CardCommon & {
  type: 'table';
  title?: string;
  /** 2+ columns; the first one is the feature column */
  headers: string[];
  rows: string[][];
};

export type EveChecklistCard = CardCommon & {
  type: 'checklist';
  title?: string;
  /** tapping toggles locally (EVE never writes back to the model) */
  items: Array<{ text: string; checked?: boolean }>;
};

export type EveProgressCard = CardCommon & {
  type: 'progress';
  title?: string;
  value: number;
  target: number;
  unit?: string;
  deadline?: string;
  note?: string;
};

export type EveLinkCard = CardCommon & {
  type: 'link';
  title?: string;
  /** https only */
  url: string;
  domain?: string;
  description?: string;
};

export type EveRankingCard = CardCommon & {
  type: 'ranking';
  title?: string;
  items: Array<{ rank?: number; title: string; subtitle?: string; value?: string; tone?: StatsTone }>;
};

export type EveScoreCard = CardCommon & {
  type: 'score';
  home: string;
  away: string;
  homeScore: number;
  awayScore: number;
  /** e.g. "LIVE", "KONIEC", "12.05, godz. 18:00" */
  status?: string;
  minute?: number;
  note?: string;
};

/**
 * Scheduled reminder: EVE extracts it from the answer, stores it locally and arms a system
 * notification (AlarmManager; survives reboots). The card itself is the visible confirmation.
 */
export type EveReminderCard = CardCommon & {
  type: 'reminder';
  /** what to remind about, e.g. "Odbiór paczki w punkcie" */
  title: string;
  /** epoch milliseconds (the app normalizes seconds and ISO strings) */
  at: number;
  note?: string;
  /** session id to deep-link the notification tap back to (eve://chat/{id}) */
  chatID?: string;
};

export type EveCard =
  | EveWeatherCard
  | EveFileCard
  | EveLocationCard
  | EveStatsCard
  | EveNoteCard
  | EveStepsCard
  | EveTimelineCard
  | EveTableCard
  | EveChecklistCard
  | EveProgressCard
  | EveLinkCard
  | EveRankingCard
  | EveScoreCard
  | EveReminderCard;

export type EveCardType = EveCard['type'];

/* -------------------------------- validation -------------------------------- */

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
  overcast: 'cloudy',
  rain: 'rain',
  rainy: 'rain',
  shower: 'rain',
  showers: 'rain',
  drizzle: 'drizzle',
  snowy: 'snow',
  snow: 'snow',
  thunder: 'thunder',
  storm: 'thunder',
  thunderstorm: 'thunder',
  fog: 'fog',
  foggy: 'fog',
  mist: 'fog',
  wind: 'wind',
  windy: 'wind',
  breeze: 'wind',
};

/** Strips raw HTML (script/style contents too) and collapses whitespace — every text field goes through this. */
function toText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const stripped = value
    .replace(/<script[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped || undefined;
}

/**
 * Like `toText` but PRESERVES line breaks — for body fields (note text, summaries, notes,
 * details, descriptions) where the model legitimately writes bullet lists across lines.
 * Runs of spaces/tabs collapse; 3+ newlines become a paragraph break.
 */
function toBody(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const stripped = value
    .replace(/<script[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return stripped || undefined;
}

/** Titles/labels: same sanitizing as `toText` (kept as a separate name for readability). */
function toLabel(value: unknown): string | undefined {
  return toText(value);
}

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

function toPercent(value: unknown): number | undefined {
  const n = toNumber(value);
  return n === undefined ? undefined : Math.max(0, Math.min(100, Math.round(n)));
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

function normalizeConfidence(value: unknown): CardConfidence | undefined {
  const raw = toText(value)?.toLowerCase();
  if (raw === 'low' || raw === 'niska' || raw === 'niski') return 'low';
  if (raw === 'medium' || raw === 'średnia' || raw === 'srednia') return 'medium';
  if (raw === 'high' || raw === 'wysoka' || raw === 'wysoki') return 'high';
  return undefined;
}

/** https-only; anything else (javascript:, http:, data:…) is dropped. */
function toHttpsURL(value: unknown): string | undefined {
  const raw = toText(value);
  if (!raw) return undefined;
  return raw.toLowerCase().startsWith('https://') ? raw : undefined;
}

/** Thumbnail accepts https or data:image (app-local previews), nothing else. */
function toImageURL(value: unknown): string | undefined {
  const raw = toText(value);
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  if (lower.startsWith('https://')) return raw;
  if (lower.startsWith('data:image/')) return raw;
  return undefined;
}

/**
 * Reminder time: epoch seconds or milliseconds (number or numeric string) or an ISO date
 * ("2027-01-01T18:00", "2027-01-01 18:00", "2027-01-01"). Returns epoch milliseconds.
 */
function toEpoch(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 1e12 ? Math.round(value) : Math.round(value * 1000);
  }
  if (typeof value !== 'string') return undefined;
  const raw = value.trim();
  if (!raw) return undefined;
  if (/^\d{9,14}$/.test(raw)) {
    const n = Number(raw);
    return n > 1e12 ? Math.round(n) : Math.round(n * 1000);
  }
  const parsed = Date.parse(raw.includes('T') || raw.includes('-') ? raw : raw.replace('.', '-'));
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseCommon(obj: Record<string, unknown>): CardCommon {
  const common: CardCommon = {};
  const rawSource = obj.source;
  if (typeof rawSource === 'string') {
    const name = toLabel(rawSource);
    if (name) common.source = { name };
  } else if (rawSource && typeof rawSource === 'object' && !Array.isArray(rawSource)) {
    const s = rawSource as Record<string, unknown>;
    const name = toLabel(s.name ?? s.title ?? s.label);
    const url = toHttpsURL(s.url ?? s.link);
    if (name || url) common.source = { name: name ?? url!, url };
  }
  const updated = toLabel(obj.updated ?? obj.asOf ?? obj.timestamp);
  if (updated) common.updated = updated;
  const confidence = normalizeConfidence(obj.confidence);
  if (confidence) common.confidence = confidence;
  const details = toBody(obj.details);
  if (details) common.details = details;
  const fallback = toBody(obj.fallback);
  if (fallback) common.fallback = fallback;
  if (Array.isArray(obj.actions)) {
    const actions: CardAction[] = [];
    for (const entry of obj.actions) {
      if (!entry || typeof entry !== 'object') continue;
      const a = entry as Record<string, unknown>;
      const type = toText(a.type ?? a.kind)?.toLowerCase();
      const label = toLabel(a.label ?? a.title) ?? 'Otwórz';
      if (type === 'open' || type === 'link') {
        const url = toHttpsURL(a.url ?? a.href);
        if (url) actions.push({ type: 'open', label, url });
      } else if (type === 'copy' || type === 'kopiuj') {
        const text = toText(a.text ?? a.value);
        if (text) actions.push({ type: 'copy', label, text });
      } else if (type === 'navigate' || type === 'nawiguj' || type === 'map') {
        const lat = toNumber(a.lat ?? a.latitude);
        const lon = toNumber(a.lon ?? a.lng ?? a.longitude);
        if (lat !== undefined && lon !== undefined && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
          actions.push({ type: 'navigate', label, lat, lon });
        }
      }
    }
    if (actions.length > 0) common.actions = actions;
  }
  return common;
}

function failWithFallback(obj: Record<string, unknown>): EveNoteCard | null {
  const fallback = toBody(obj.fallback);
  if (!fallback) return null;
  return { type: 'note', text: fallback, badge: 'EVE' };
}

/**
 * Parses one ```eve-card block body into a validated card. Returns `null` only when there is
 * nothing renderable at all (bad JSON, no fallback); a broken known card degrades to its
 * `fallback` text rendered as a note.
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
  const common = parseCommon(obj);

  switch (type) {
    case 'weather': {
      const location = toLabel(obj.location) ?? toLabel(obj.city) ?? toLabel(obj.place);
      const temp = toNumber(obj.temp ?? obj.temperature ?? obj.tempC);
      if (!location || temp === undefined) return failWithFallback(obj);
      const alerts = Array.isArray(obj.alerts)
        ? obj.alerts.flatMap((a) => {
            if (!a || typeof a !== 'object') return [];
            const title = toLabel((a as Record<string, unknown>).title ?? (a as Record<string, unknown>).name);
            if (!title) return [];
            const severity = toLabel((a as Record<string, unknown>).severity);
            return [{ title, severity }];
          })
        : undefined;
      const hourly = Array.isArray(obj.hourly)
        ? obj.hourly.flatMap((h) => {
            if (!h || typeof h !== 'object') return [];
            const e = h as Record<string, unknown>;
            const time = toLabel(e.time ?? e.hour);
            const t = toNumber(e.temp ?? e.temperature);
            if (!time || t === undefined) return [];
            return [{ time, temp: t, icon: normalizeIcon(e.icon) }];
          })
        : undefined;
      const daily = Array.isArray(obj.daily)
        ? obj.daily.flatMap((d) => {
            if (!d || typeof d !== 'object') return [];
            const e = d as Record<string, unknown>;
            const day = toLabel(e.day ?? e.date ?? e.name);
            if (!day) return [];
            return [
              {
                day,
                icon: normalizeIcon(e.icon),
                min: toNumber(e.min ?? e.minTemp ?? e.low),
                max: toNumber(e.max ?? e.maxTemp ?? e.high),
                precip: toPercent(e.precip ?? e.precipitation ?? e.rain),
              },
            ];
          })
        : undefined;
      return {
        ...common,
        type: 'weather',
        location,
        temp: Math.round(temp * 10) / 10,
        condition: toText(obj.condition ?? obj.description),
        icon: normalizeIcon(obj.icon ?? obj.weatherIcon ?? obj.symbol),
        feelsLike: toNumber(obj.feelsLike ?? obj.feels_like ?? obj.apparent),
        min: toNumber(obj.min ?? obj.minTemp ?? obj.tempMin ?? obj.low),
        max: toNumber(obj.max ?? obj.maxTemp ?? obj.tempMax ?? obj.high),
        precip: toPercent(obj.precip ?? obj.precipitation ?? obj.rain ?? obj.chanceOfRain),
        wind: toLabel(obj.wind),
        humidity: toPercent(obj.humidity),
        pressure: toNumber(obj.pressure),
        sunrise: toLabel(obj.sunrise),
        sunset: toLabel(obj.sunset),
        alerts: alerts && alerts.length > 0 ? alerts : undefined,
        hourly: hourly && hourly.length > 0 ? hourly : undefined,
        daily: daily && daily.length > 0 ? daily : undefined,
        summary: toBody(obj.summary ?? obj.note ?? obj.comment),
        updated: common.updated ?? toLabel(obj.time),
      };
    }

    case 'file': {
      const name = toLabel(obj.name) ?? toLabel(obj.fileName) ?? toLabel(obj.filename);
      if (!name) return failWithFallback(obj);
      const rawSize = obj.size ?? obj.bytes ?? obj.sizeBytes;
      const size = typeof rawSize === 'number' && Number.isFinite(rawSize) ? rawSize : toLabel(rawSize);
      return {
        ...common,
        type: 'file',
        name,
        size,
        mime: toLabel(obj.mime ?? obj.mimeType),
        pages: toNumber(obj.pages ?? obj.pageCount),
        thumbnail: toImageURL(obj.thumbnail ?? obj.thumbnailUrl ?? obj.preview),
        note: toBody(obj.note ?? obj.description),
      };
    }

    case 'location': {
      const name = toLabel(obj.name) ?? toLabel(obj.title) ?? toLabel(obj.place);
      if (!name) return failWithFallback(obj);
      const lat = toNumber(obj.lat ?? obj.latitude);
      const lon = toNumber(obj.lon ?? obj.lng ?? obj.longitude);
      return {
        ...common,
        type: 'location',
        name,
        lat: lat !== undefined && lat >= -90 && lat <= 90 ? lat : undefined,
        lon: lon !== undefined && lon >= -180 && lon <= 180 ? lon : undefined,
        distance: toLabel(obj.distance),
        openHours: toLabel(obj.openHours ?? obj.hours ?? obj.openingHours),
        note: toBody(obj.note ?? obj.description ?? obj.address),
      };
    }

    case 'stats':
    case 'metrics': {
      const rawItems = Array.isArray(obj.items) ? obj.items : Array.isArray(obj.stats) ? obj.stats : undefined;
      if (!rawItems) return failWithFallback(obj);
      const items: EveStatsCard['items'] = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const e = entry as Record<string, unknown>;
        const label = toLabel(e.label) ?? toLabel(e.name) ?? toLabel(e.title);
        const value = toLabel(e.value) ?? (e.value !== undefined && e.value !== null ? String(e.value) : undefined);
        if (!label || value === undefined) continue;
        items.push({
          label,
          value,
          hint: toLabel(e.hint ?? e.sub ?? e.delta),
          trend: toLabel(e.trend),
          tone: normalizeStatsTone(e.tone ?? e.color),
        });
      }
      if (items.length === 0) return failWithFallback(obj);
      const sparkline = Array.isArray(obj.sparkline)
        ? obj.sparkline.flatMap((v) => {
            const n = toNumber(v);
            return n === undefined ? [] : [n];
          })
        : undefined;
      return {
        ...common,
        type: 'stats',
        title: toLabel(obj.title) ?? toLabel(obj.heading),
        unit: toLabel(obj.unit),
        sparkline: sparkline && sparkline.length > 1 ? sparkline : undefined,
        items,
      };
    }

    case 'note':
    case 'card': {
      const text = toBody(obj.text) ?? toBody(obj.body) ?? toBody(obj.content);
      if (!text) return failWithFallback(obj);
      const checklist = Array.isArray(obj.checklist)
        ? obj.checklist.flatMap((c) => {
            if (!c || typeof c !== 'object') return [];
            const e = c as Record<string, unknown>;
            const t = toLabel(e.text ?? e.title ?? e.item);
            if (!t) return [];
            return [{ text: t, checked: e.checked === true || e.done === true }];
          })
        : undefined;
      return {
        ...common,
        type: 'note',
        title: toLabel(obj.title) ?? toLabel(obj.heading),
        text,
        badge: toLabel(obj.badge ?? obj.tag),
        pinned: obj.pinned === true,
        expiresAt: toLabel(obj.expiresAt ?? obj.expires),
        checklist: checklist && checklist.length > 0 ? checklist : undefined,
      };
    }

    case 'steps': {
      const rawItems = Array.isArray(obj.items) ? obj.items : Array.isArray(obj.steps) ? obj.steps : undefined;
      if (!rawItems) return failWithFallback(obj);
      const items: EveStepsCard['items'] = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const e = entry as Record<string, unknown>;
        const title = toLabel(e.title ?? e.name ?? e.label) ?? toText(e.text);
        if (!title) continue;
        items.push({ title, description: toBody(e.description ?? e.detail ?? e.text) });
      }
      if (items.length === 0) return failWithFallback(obj);
      return { ...common, type: 'steps', title: toLabel(obj.title) ?? toLabel(obj.heading), items };
    }

    case 'timeline': {
      const rawItems = Array.isArray(obj.items) ? obj.items : undefined;
      if (!rawItems) return failWithFallback(obj);
      const items: EveTimelineCard['items'] = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const e = entry as Record<string, unknown>;
        const time = toLabel(e.time ?? e.hour ?? e.at);
        const title = toLabel(e.title ?? e.name ?? e.label);
        if (!time || !title) continue;
        items.push({ time, title, icon: toText(e.icon)?.toLowerCase(), note: toBody(e.note ?? e.description) });
      }
      if (items.length === 0) return failWithFallback(obj);
      return { ...common, type: 'timeline', title: toLabel(obj.title) ?? toLabel(obj.heading), items };
    }

    case 'table': {
      const headers = Array.isArray(obj.headers) ? obj.headers.flatMap((h) => (toLabel(h) ? [toLabel(h)!] : [])) : [];
      const rawRows = Array.isArray(obj.rows) ? obj.rows : undefined;
      if (headers.length < 2 || !rawRows) return failWithFallback(obj);
      const rows: string[][] = [];
      for (const entry of rawRows) {
        if (!Array.isArray(entry)) continue;
        const cells = entry.slice(0, headers.length).flatMap((c) => (toLabel(c) !== undefined ? [toLabel(c)!] : ['']));
        if (cells.some((c) => c.length > 0)) rows.push(cells);
      }
      if (rows.length === 0) return failWithFallback(obj);
      return { ...common, type: 'table', title: toLabel(obj.title) ?? toLabel(obj.heading), headers, rows };
    }

    case 'checklist':
    case 'todo': {
      const rawItems = Array.isArray(obj.items) ? obj.items : undefined;
      if (!rawItems) return failWithFallback(obj);
      const items: EveChecklistCard['items'] = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const e = entry as Record<string, unknown>;
        const text = toLabel(e.text ?? e.title ?? e.item) ?? (typeof entry === 'string' ? toLabel(entry) : undefined);
        if (!text) continue;
        items.push({ text, checked: e.checked === true || e.done === true });
      }
      if (items.length === 0) return failWithFallback(obj);
      return { ...common, type: 'checklist', title: toLabel(obj.title) ?? toLabel(obj.heading), items };
    }

    case 'progress': {
      const value = toNumber(obj.value ?? obj.current ?? obj.done);
      const target = toNumber(obj.target ?? obj.goal ?? obj.total ?? obj.max);
      if (value === undefined || target === undefined || target <= 0) return failWithFallback(obj);
      return {
        ...common,
        type: 'progress',
        title: toLabel(obj.title) ?? toLabel(obj.heading),
        value: Math.round(value * 10) / 10,
        target,
        unit: toLabel(obj.unit),
        deadline: toLabel(obj.deadline ?? obj.due ?? obj.until),
        note: toBody(obj.note ?? obj.description),
      };
    }

    case 'link': {
      const url = toHttpsURL(obj.url ?? obj.href ?? obj.link);
      if (!url) return failWithFallback(obj);
      let domain = toLabel(obj.domain ?? obj.host);
      if (!domain) {
        // no URL constructor in core's TS lib — regex is enough for an https URL
        const host = /^https:\/\/([^/?#]+)/i.exec(url)?.[1];
        domain = host ? host.replace(/:[0-9]+$/, '').replace(/^www\./i, '') : undefined;
      }
      return {
        ...common,
        type: 'link',
        title: toLabel(obj.title) ?? toLabel(obj.name) ?? domain,
        url,
        domain,
        description: toBody(obj.description ?? obj.note ?? obj.summary),
      };
    }

    case 'ranking': {
      const rawItems = Array.isArray(obj.items) ? obj.items : undefined;
      if (!rawItems) return failWithFallback(obj);
      const items: EveRankingCard['items'] = [];
      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object') continue;
        const e = entry as Record<string, unknown>;
        const title = toLabel(e.title ?? e.name ?? e.label);
        if (!title) continue;
        items.push({
          rank: toNumber(e.rank ?? e.position ?? e.no),
          title,
          subtitle: toLabel(e.subtitle ?? e.note ?? e.description),
          value: toLabel(e.value ?? e.price ?? e.score ?? e.rating),
          tone: normalizeStatsTone(e.tone ?? e.color),
        });
      }
      if (items.length === 0) return failWithFallback(obj);
      return { ...common, type: 'ranking', title: toLabel(obj.title) ?? toLabel(obj.heading), items };
    }

    case 'reminder': {
      const title = toLabel(obj.title ?? obj.text ?? obj.what);
      const at = toEpoch(obj.at ?? obj.time ?? obj.when ?? obj.date ?? obj.deadline);
      if (!title || at === undefined) return failWithFallback(obj);
      return {
        ...common,
        type: 'reminder',
        title,
        at,
        note: toBody(obj.note ?? obj.description),
        chatID: toLabel(obj.chatID ?? obj.chatId ?? obj.sessionID ?? obj.sessionId),
      };
    }

    case 'score': {
      const home = toLabel(obj.home ?? obj.homeTeam ?? obj.team1);
      const away = toLabel(obj.away ?? obj.awayTeam ?? obj.team2);
      const homeScore = toNumber(obj.homeScore ?? obj.home_score ?? obj.score1 ?? obj.homeGoals);
      const awayScore = toNumber(obj.awayScore ?? obj.away_score ?? obj.score2 ?? obj.awayGoals);
      if (!home || !away || homeScore === undefined || awayScore === undefined) return failWithFallback(obj);
      return {
        ...common,
        type: 'score',
        home,
        away,
        homeScore: Math.round(homeScore),
        awayScore: Math.round(awayScore),
        status: toLabel(obj.status ?? obj.state),
        minute: toNumber(obj.minute ?? obj.time),
        note: toBody(obj.note ?? obj.summary),
      };
    }

    default: {
      // Unknown type: only the fallback (if any) is renderable.
      const fb = failWithFallback(obj);
      return fb;
    }
  }
}

/**
 * The AGENTS.md section teaching the model the card catalog (schema v2). Kept in core so the
 * instructions and the parser can never drift apart (and so tests can assert both sides).
 */
export function renderCardsPrompt(): string {
  return [
    '## Karty wizualne (eve-card)',
    '',
    'Odpowiedzi możesz wzbogacić o karty renderowane natywnie w aplikacji EVE. Wklej w treść',
    'odpowiedzi blok JSON w ogrodzeniu ```eve-card (po jednym bloku na kartę, czysty JSON, bez',
    'komentarzy i bez przecinków na końcu). Karta = dane; wygląd należy do EVE. Nie ma limitów',
    'treści — ale dbaj, żeby karta była czytelna, a nie ścianą tekstu.',
    '',
    '### Katalog',
    '- `weather` — pogoda (obowiązkowe: `location`, `temp` w °C). Opcjonalnie: `condition`,',
    '  `icon` (sun | clear-night | partly-cloudy | cloudy | rain | drizzle | snow | thunder |',
    '  fog | wind), `feelsLike`, `min`, `max`, `precip` (%), `wind`, `humidity`, `pressure`,',
    '  `sunrise`, `sunset`, `hourly` ([{time,temp,icon}]), `daily` ([{day,icon,min,max,precip}]),',
    '  `alerts` ([{title,severity}]), `summary`, `updated`.',
    '  Przykład: {"type":"weather","location":"Warszawa","temp":6,"condition":"zachmurzenie",',
    '  "icon":"cloudy","feelsLike":5,"min":4,"max":7,"precip":25,"hourly":[{"time":"23:00","temp":5},',
    '  {"time":"00:00","temp":4}],"daily":[{"day":"jutro","icon":"rain","min":3,"max":8}]}',
    '- `file` — plik (obowiązkowe: `name`); opcjonalnie `size`, `mime`, `pages`, `note`.',
    '- `location` — miejsce (obowiązkowe: `name`); opcjonalnie `lat`, `lon`, `distance`,',
    '  `openHours`, `note`. Karta z `lat`/`lon` dostaje przycisk NAWIGUJ automatycznie.',
    '- `stats` — kafelki metryk (obowiązkowe: `items` [{label,value}]); opcjonalnie `title`,',
    '  `unit`, `sparkline` ([liczby], np. 7 dni), per kafelek: `hint`, `trend` ("▲ 12%"),',
    '  `tone` (default | ok | warn | accent).',
    '- `note` — karta tytuł+tekst (obowiązkowe: `text`); opcjonalnie `title`, `badge`, `pinned`,',
    '  `expiresAt`, `checklist` ([{text,checked}]).',
    '- `steps` — numerowane kroki (obowiązkowe: `items` [{title,description}]); opcjonalnie `title`.',
    '- `timeline` — oś czasu dnia (obowiązkowe: `items` [{time,title,icon?,note?}]).',
    '  `icon` — nazwa po angielsku, np. clock, home, utensils, car, briefcase, dumbbell, music,',
    '  film, book, plane, coffee, shopping-cart, heart, star, zap.',
    '- `table` — porównanie (obowiązkowe: `headers` [2+, pierwsza = cecha], `rows` [[komórki]]).',
    '- `checklist` — lista do odhaczenia (obowiązkowe: `items` [{text,checked}]).',
    '- `progress` — postęp (obowiązkowe: `value`, `target`); opcjonalnie `unit`, `deadline`, `note`.',
    '- `link` — karta-link (obowiązkowe: `url` tylko https); opcjonalnie `title`, `domain`,',
    '  `description`.',
    '- `ranking` — lista z oceną/ceną (obowiązkowe: `items` [{rank?,title,subtitle?,value?,tone?}]).',
    '- `score` — wynik meczu (obowiązkowe: `home`, `away`, `homeScore`, `awayScore`);',
    '  opcjonalnie `status` (np. "LIVE"), `minute`, `note`.',
    '- `reminder` — przypomnienie z lokalnym powiadomieniem systemowym (obowiązkowe: `title`,',
    '  `at` — znacznik epoch w milisekundach lub data ISO, np. "2027-01-01T18:00"); opcjonalnie',
    '  `note` (dodatkowy tekst powiadomienia), `chatID` (id rozmowy — powiadomienie wróci do niej',
    '  po kliknięciu). EVE zaplanuje powiadomienie na telefonie; zadziała także po restarcie.',
    '',
    '### Wspólne pola (każda karta)',
    '- `source`: {"name":"...","url":"https://..."} — NAZWA+URL źródła, wymagane przy danych',
    '  z sieci (pogoda, kursy, wyniki, rankingi). Stopka karty pokaże klikalne źródło.',
    '- `updated`: kiedy dane były aktualne; `confidence`: low | medium | high.',
    '- `details`: zwijany tekst dodatkowy. `fallback`: tekst pokazany zamiast karty,',
    '  jeśli się nie wyrenderuje.',
    '- `actions`: przyciski, np. {"type":"open","label":"Otwórz","url":"https://…"},',
    '  {"type":"copy","label":"Kopiuj","text":"…"}, {"type":"navigate","label":"Nawiguj",',
    '  "lat":52.2,"lon":21.0}.',
    '',
    '### Zasady',
    '- Używaj kart, gdy realnie pomogą (pogoda, kroki, plany, porównania, postępy, rankingi,',
    '  wyniki, linki, listy). Nie zamieniaj każdej odpowiedzi w kartę i nie dubluj karty',
    '  treścią — wokół karty zostaw 1–2 zdania.',
    '- NIGDY nie wkładaj surowego HTML-a do pól tekstowych (zostanie usunięty); linki tylko',
    '  https (inne zostaną odrzucone). Nie wymyślaj źródła — podaj prawdziwe, jeśli znasz.',
    '- Podawaj wyłącznie dane, które naprawdę masz (np. z wyszukiwania w sieci). Nie wymyślaj',
    '  pogody, liczb, wyników ani lokalizacji; niepewne pole po prostu pomiń.',
    '- Kartę `reminder` twórz tylko, gdy użytkownik wprost poprosi o przypomnienie ("przypomnij',
    '  mi", "nie pozwól mi zapomnieć"). Jeśli nie podał godziny lub daty — najpierw dopytaj,',
    '  nie zgaduj terminu. Jedna karta = jedno przypomnienie.',
    '- Gdy nie masz pewności, czy JSON się powiedzie — napisz odpowiedź zwykłym markdownem.',
  ].join('\n');
}