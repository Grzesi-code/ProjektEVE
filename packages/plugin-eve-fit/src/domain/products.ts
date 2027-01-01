/**
 * Product matching for EVE Fit.
 *
 * The vision model proposes names; this module decides which database product
 * (if any) the numbers come from. Matching is deterministic and testable:
 * normalize → score candidates → pick the best above a threshold. The Open Food
 * Facts client itself (network + cache + daily limit) lives in ../data.
 */
import type { FitMacros, FoodProduct } from './types';

/** Lowercase, trim, collapse whitespace, strip Polish diacritics for matching. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replaceAll('ą', 'a')
    .replaceAll('ć', 'c')
    .replaceAll('ę', 'e')
    .replaceAll('ł', 'l')
    .replaceAll('ń', 'n')
    .replaceAll('ó', 'o')
    .replaceAll('ś', 's')
    .replaceAll('ź', 'z')
    .replaceAll('ż', 'z')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Similarity of a recognized name to a product name, 0..1.
 * Exact match wins; otherwise token overlap (recognized tokens covered by the
 * product name) with a small bonus when the product name starts with the query.
 */
export function matchScore(query: string, productName: string): number {
  const q = normalizeName(query);
  const p = normalizeName(productName);
  if (!q || !p) return 0;
  if (q === p) return 1;
  const qTokens = q.split(' ').filter(Boolean);
  const pTokens = new Set(p.split(' ').filter(Boolean));
  if (qTokens.length === 0) return 0;
  let covered = 0;
  for (const token of qTokens) {
    if (pTokens.has(token)) covered += 1;
    else if ([...pTokens].some((pt) => pt.startsWith(token) && token.length >= 4)) covered += 0.75;
  }
  let score = covered / qTokens.length;
  if (p.startsWith(q)) score = Math.min(1, score + 0.1);
  return score;
}

/** Minimum score for accepting a match; below it the item stays "no data". */
export const MATCH_THRESHOLD = 0.55;

/** Returns the effective threshold based on query complexity (multi-word queries are more specific). */
export function effectiveThreshold(query: string): number {
  const tokens = normalizeName(query).split(' ').filter(Boolean);
  // Multi-word queries: lower threshold since they're more specific
  if (tokens.length >= 3) return 0.45;
  if (tokens.length === 2) return 0.5;
  return MATCH_THRESHOLD;
}

export type ProductCandidate = FoodProduct;

/** Picks the best matching product above the threshold, or null. */
export function pickBestMatch(query: string, candidates: ProductCandidate[]): FoodProduct | null {
  let best: FoodProduct | null = null;
  let bestScore = 0;
  for (const candidate of candidates) {
    const score = matchScore(query, candidate.name);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  const threshold = effectiveThreshold(query);
  return bestScore >= threshold ? best : null;
}

/** Maps Open Food Facts nutriments (per 100 g) to FitMacros, missing fields → 0. */
export function fromOffNutriments(nutriments: Record<string, unknown>): FitMacros {
  const num = (value: unknown): number => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number.parseFloat(value.replace(',', '.'));
      return Number.isFinite(parsed) ? parsed : 0;
    }
    return 0;
  };
  const kcalValue = num(nutriments['energy-kcal_100g']);
  const kjValue = num(nutriments['energy_100g']);
  return {
    // OFF sometimes only has kJ; convert when kcal is absent.
    kcal: kcalValue > 0 ? kcalValue : kjValue / 4.184,
    protein: num(nutriments.proteins_100g ?? nutriments.proteins),
    fat: num(nutriments.fat_100g ?? nutriments.fat),
    carbs: num(nutriments.carbohydrates_100g ?? nutriments.carbohydrates),
  };
}

/* ------------------------- cache & query budget ------------------------- */

/** Cache entries older than this are refetched (7 days). */
export const PRODUCT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Maximum product searches per local day (protects the free OFF API). */
export const DAILY_SEARCH_LIMIT = 60;

export type CacheEntry = {
  product: FoodProduct;
  fetchedAt: number;
  /** Number of times this entry saved a network call. */
  hits: number;
};

export function isCacheFresh(entry: CacheEntry, now: number): boolean {
  return now - entry.fetchedAt < PRODUCT_CACHE_TTL_MS;
}

/** True when the daily search budget still allows one more query. */
export function canSearchToday(searchesToday: number): boolean {
  return searchesToday < DAILY_SEARCH_LIMIT;
}

/**
 * Decides what to do for one recognized name. Pure: the caller (data layer)
 * provides the cache state and today's counter; network work happens outside.
 */
export type LookupDecision =
  | { action: 'cache'; product: FoodProduct }
  | { action: 'search'; product: null }
  | { action: 'manual'; product: null };

export function decideLookup(
  normalizedName: string,
  cache: Map<string, CacheEntry>,
  searchesToday: number,
  now: number,
): LookupDecision {
  const entry = cache.get(normalizedName);
  if (entry && isCacheFresh(entry, now)) return { action: 'cache', product: entry.product };
  if (!canSearchToday(searchesToday)) return { action: 'manual', product: null };
  return { action: 'search', product: null };
}