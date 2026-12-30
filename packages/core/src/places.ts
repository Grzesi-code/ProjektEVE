/** Saved places (pins on the map) and location helpers. Pure, no React Native imports. */

export type PlaceSource = 'manual' | 'chat';

export type SavedPlace = {
  id: string;
  name: string;
  note?: string;
  lat: number;
  lon: number;
  createdAt: number;
  source: PlaceSource;
  /** conversation the pin was saved from (when `source === 'chat'`) */
  sessionID?: string;
};

export type PlaceInput = {
  name?: string;
  note?: string;
  lat: number;
  lon: number;
  source?: PlaceSource;
  sessionID?: string;
};

/** Pins are tiny local records; the cap only protects against an runaway import. */
export const MAX_PLACES = 2000;
const MAX_NAME = 80;
const MAX_NOTE = 400;

function clampCoord(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  if (value < min || value > max) return undefined;
  return value;
}

function cleanName(name: unknown): string {
  const text = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '';
  return (text || 'Zapisane miejsce').slice(0, MAX_NAME);
}

function cleanNote(note: unknown): string | undefined {
  const text = typeof note === 'string' ? note.trim() : '';
  return text ? text.slice(0, MAX_NOTE) : undefined;
}

/** Validate whatever was loaded from storage; drops malformed entries. */
export function normalizePlaces(raw: unknown): SavedPlace[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedPlace[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const lat = clampCoord(r.lat, -90, 90);
    const lon = clampCoord(r.lon, -180, 180);
    if (lat === undefined || lon === undefined) continue;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `place-${out.length}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const createdAt = typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : 0;
    const place: SavedPlace = {
      id,
      name: cleanName(r.name),
      lat,
      lon,
      createdAt,
      source: r.source === 'chat' ? 'chat' : 'manual',
    };
    const note = cleanNote(r.note);
    if (note) place.note = note;
    if (typeof r.sessionID === 'string' && r.sessionID) place.sessionID = r.sessionID;
    out.push(place);
  }
  return out.slice(0, MAX_PLACES);
}

/** Adds a new pin (newest first, capped at MAX_PLACES). */
export function addPlace(
  places: SavedPlace[],
  input: PlaceInput,
  now: number = Date.now(),
  rand: () => string = () => Math.random().toString(36).slice(2, 8),
): { places: SavedPlace[]; place: SavedPlace } {
  const lat = clampCoord(input.lat, -90, 90);
  const lon = clampCoord(input.lon, -180, 180);
  if (lat === undefined || lon === undefined) throw new Error('Nieprawidłowe współrzędne miejsca.');
  const place: SavedPlace = {
    id: `place_${now.toString(36)}${rand()}`,
    name: cleanName(input.name),
    lat,
    lon,
    createdAt: now,
    source: input.source ?? 'manual',
  };
  const note = cleanNote(input.note);
  if (note) place.note = note;
  if (input.sessionID) place.sessionID = input.sessionID;
  return { places: [place, ...places].slice(0, MAX_PLACES), place };
}

/** Renames / edits the note of an existing pin. */
export function updatePlace(places: SavedPlace[], id: string, patch: { name?: string; note?: string }): SavedPlace[] {
  return places.map((place) => {
    if (place.id !== id) return place;
    const next: SavedPlace = { ...place };
    if (patch.name !== undefined) next.name = cleanName(patch.name);
    if (patch.note !== undefined) {
      const note = cleanNote(patch.note);
      if (note) next.note = note;
      else delete next.note;
    }
    return next;
  });
}

export function removePlace(places: SavedPlace[], id: string): SavedPlace[] {
  return places.filter((place) => place.id !== id);
}

/** "52.2297° N, 21.0122° E" — compact, human readable coordinates. */
export function formatCoords(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lon).toFixed(4)}° ${ew}`;
}

/** OpenStreetMap link for the location block sent to the model. */
export function osmUrl(lat: number, lon: number, zoom = 16): string {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lon.toFixed(6)}#map=${zoom}/${lat.toFixed(6)}/${lon.toFixed(6)}`;
}

/** Silent text block appended to the prompt when the user shares a location. */
export function locationPromptBlock(location: { name?: string; lat: number; lon: number }): string {
  const label = location.name?.trim();
  const coords = formatCoords(location.lat, location.lon);
  return `[Lokalizacja udostępniona przez użytkownika${label ? `: ${label}` : ''} — ${coords}. Mapa: ${osmUrl(location.lat, location.lon)}]`;
}
