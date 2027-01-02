/**
 * Parsing of the vision model's answer about a meal photo.
 *
 * The model is asked for strict JSON (see prompts.ts); real models still add
 * fences, prose or slightly wrong shapes, so the parser is forgiving: it finds
 * the JSON payload inside noise, drops junk entries and clamps values. It never
 * trusts numbers as nutrition — only names and grams (numbers come from the
 * product database later).
 */
import type { FitConfidence, RecognitionOption, RecognitionResult, RecognizedItem } from './types';

const MAX_ITEMS = 25;
const MAX_GRAMS = 3000;
const MAX_OPTIONS = 3;
const MAX_ALTERNATIVES = 3;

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

function parseText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    .replace(/<[^>]*>/g, '')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 0 && text.length <= maxLength ? text : null;
}

function parseAlternatives(value: unknown, current: string): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>([current.toLocaleLowerCase('pl-PL')]);
  const out: string[] = [];
  for (const entry of value) {
    const name = parseName(entry);
    if (!name) continue;
    const key = name.toLocaleLowerCase('pl-PL');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
    if (out.length >= MAX_ALTERNATIVES) break;
  }
  return out.length > 0 ? out : undefined;
}

function parseItem(entry: unknown): RecognizedItem | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const obj = entry as Record<string, unknown>;
  const name = parseName(obj.name ?? obj.nazwa ?? obj.food);
  const grams = clampGrams(obj.grams ?? obj.gramy ?? obj.gram ?? obj.amount ?? obj.size);
  if (!name || grams === null) return null;
  const item: RecognizedItem = { name, grams, confidence: parseConfidence(obj.confidence ?? obj.pewność ?? obj.pewnosc) };
  const alternatives = parseAlternatives(obj.alternatives ?? obj.alternatywy ?? obj.inne ?? obj.options, name);
  if (alternatives) item.alternatives = alternatives;
  return item;
}

function parseItems(value: unknown): RecognizedItem[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(parseItem)
    .filter((v): v is RecognizedItem => v !== null)
    .slice(0, MAX_ITEMS);
}

function parseOptions(value: unknown, fallbackItems: RecognizedItem[]): RecognitionOption[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const out: RecognitionOption[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const name = parseName(obj.name ?? obj.nazwa ?? obj.dish ?? obj.title);
    if (!name) continue;
    const key = name.toLocaleLowerCase('pl-PL');
    if (seen.has(key)) continue;
    const rawItems = obj.items ?? obj.itemsy ?? obj.skladniki ?? obj.ingredients;
    const items = rawItems === undefined ? fallbackItems.map((item) => ({ ...item })) : parseItems(rawItems);
    if (items.length === 0) continue;
    seen.add(key);
    out.push({ name, items });
    if (out.length >= MAX_OPTIONS) break;
  }
  return out.length > 0 ? out : undefined;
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
  let top: Record<string, unknown> | null = null;
  if (Array.isArray(json)) entries = json;
  else if (json && typeof json === 'object') {
    top = json as Record<string, unknown>;
    const list = top.items ?? top.itemsy ?? top.potrawy ?? top.skladniki ?? top.foods;
    if (Array.isArray(list)) entries = list;
  }
  if (!entries) return null;
  const items = parseItems(entries);
  if (items.length === 0) return null;
  const result: RecognitionResult = { items };
  if (top) {
    const dish = parseName(top.dish ?? top.danie ?? top.title ?? top.nazwa);
    if (dish) result.dish = dish;
    const confidenceRaw = top.confidence ?? top.pewność ?? top.pewnosc;
    if (confidenceRaw !== undefined) result.confidence = parseConfidence(confidenceRaw);
    const question = parseText(top.question ?? top.pytanie ?? top.dopytaj, 240);
    if (question) result.question = question;
    const options = parseOptions(top.options ?? top.opcje ?? top.warianty ?? top.suggestions, items);
    if (options) result.options = options;
  }
  return result;
}