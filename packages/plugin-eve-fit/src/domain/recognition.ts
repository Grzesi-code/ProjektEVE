/**
 * Parsing of the vision model's answer about a meal photo.
 *
 * The model is asked for strict JSON (see prompts.ts); real models still add
 * fences, prose or slightly wrong shapes, so the parser is forgiving: it finds
 * the JSON payload inside noise, drops junk entries and clamps values. It never
 * trusts numbers as nutrition — only names and grams (numbers come from the
 * product database later).
 */
import type { FitConfidence, RecognitionResult } from './types';

const MAX_ITEMS = 25;
const MAX_GRAMS = 3000;

function clampGrams(value: unknown): number | null {
  let n: number | null = null;
  if (typeof value === 'number' && Number.isFinite(value)) n = value;
  else if (typeof value === 'string') {
    const cleaned = value.replace(',', '.').replace(/[^0-9.]/g, '');
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed)) n = parsed;
  }
  if (n === null) return null;
  // Round to whole grams; below 5 g the estimate is noise, drop the entry.
  const rounded = Math.round(n);
  return rounded < 5 ? null : Math.min(rounded, MAX_GRAMS);
}

function parseConfidence(value: unknown): FitConfidence {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (raw === 'low' || raw === 'niska' || raw === 'low-confidence') return 'low';
  if (raw === 'high' || raw === 'wysoka' || raw === 'high-confidence') return 'high';
  return 'medium';
}

function parseName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // Strip HTML-ish noise the model sometimes adds; keep it a plain label.
  const name = value
    .replace(/<[^>]*>/g, '')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return name.length > 0 && name.length <= 80 ? name : null;
}

function parseItem(entry: unknown): { name: string; grams: number; confidence: FitConfidence } | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const obj = entry as Record<string, unknown>;
  const name = parseName(obj.name ?? obj.nazwa ?? obj.food);
  const grams = clampGrams(obj.grams ?? obj.gramy ?? obj.gram ?? obj.amount ?? obj.size);
  if (!name || grams === null) return null;
  return { name, grams, confidence: parseConfidence(obj.confidence ?? obj.pewność ?? obj.pewnosc) };
}

/** Extracts the first JSON object or array embedded in arbitrary model text. */
export function extractJson(text: string): unknown | null {
  const trimmed = text.trim();
  // Try the whole payload first (common case: strict JSON answer).
  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through to scanning
  }
  // Strip markdown fences and scan for a balanced {...} or [...] block.
  const unfenced = trimmed.replace(/```(?:json)?/gi, '');
  const startObj = unfenced.indexOf('{');
  const startArr = unfenced.indexOf('[');
  let start = -1;
  let open = '';
  let close = '';
  if (startObj >= 0 && (startArr < 0 || startObj < startArr)) {
    start = startObj;
    open = '{';
    close = '}';
  } else if (startArr >= 0) {
    start = startArr;
    open = '[';
    close = ']';
  }
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < unfenced.length; i++) {
    const ch = unfenced[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) {
        const candidate = unfenced.slice(start, i + 1);
        try {
          return JSON.parse(candidate);
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Parses the model's raw answer into a clean recognition result.
 * Accepts `{ items: [...] }`, a bare array, or Polish key variants.
 * Returns null when nothing usable was found (the UI then offers manual entry).
 */
export function parseRecognition(raw: string): RecognitionResult | null {
  const json = extractJson(raw);
  if (json === null) return null;
  let entries: unknown[] | null = null;
  if (Array.isArray(json)) entries = json;
  else if (json && typeof json === 'object') {
    const obj = json as Record<string, unknown>;
    const list = obj.items ?? obj.itemsy ?? obj.potrawy ?? obj.skladniki ?? obj.foods;
    if (Array.isArray(list)) entries = list;
  }
  if (!entries) return null;
  const items = entries
    .map(parseItem)
    .filter((v): v is NonNullable<typeof v> => v !== null)
    .slice(0, MAX_ITEMS);
  if (items.length === 0) return null;
  return { items };
}