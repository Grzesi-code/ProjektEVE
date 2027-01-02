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
 * Uses symmetric token coverage (F1-like) with penalty for extra product tokens.
 * Exact match wins; category-changing suffixes are penalized for short queries.
 */
export function matchScore(query: string, productName: string): number {
  const q = normalizeName(query);
  const p = normalizeName(productName);
  if (!q || !p) return 0;
  if (q === p) return 1;

  const qTokens = q.split(' ').filter(Boolean);
  const pTokens = p.split(' ').filter(Boolean);
  const pTokenSet = new Set(pTokens);
  if (qTokens.length === 0) return 0;

  // Category-changing suffixes that should not auto-match short queries
  // Pre-normalized (diacritics stripped) for matching against normalized tokens
  const CATEGORY_CHANGING_SUFFIXES = new Set([
    'orzechowe', 'roslinne', 'klarowane', 'kakaowe', 'migdalowe',
    'bezglutenowy', 'bezglutenowa', 'bezglutenowe',
    'topiony', 'topiona', 'topione',
    'czekoladowy', 'czekoladowa', 'czekoladowe',
    'migdalowy', 'migdalowa', 'migdalowe',
    'kokosowy', 'kokosowa', 'kokosowe',
    'sojowy', 'sojowa', 'sojowe',
    'owocowy', 'owocowa', 'owocowe',
    'ziarnisty', 'ziarnista', 'ziarniste',
    'pelnoziarnisty', 'pelnoziarnista', 'pelnoziarniste',
    'lamany', 'lamana', 'lamane',
    'tostowy', 'tostowa', 'tostowe',
    'swiezy', 'swieza', 'swieze',
    'uht', 'pasturyzowany', 'pasturyzowana', 'pasturyzowane',
  ]);

  // Check for category-changing suffix: if query is 1-2 tokens and product
  // has a category-changing suffix not in query, penalize heavily
  const queryTokenCount = qTokens.length;
  if (queryTokenCount <= 2) {
    for (const token of pTokens) {
      if (CATEGORY_CHANGING_SUFFIXES.has(token) && !qTokens.includes(token)) {
        // Strong penalty - this product changes the category
        return 0.15;
      }
    }
  }

  // Symmetric token coverage (F1-like): precision * recall / (precision + recall) * 2
  // Precision = covered query tokens / product tokens
  // Recall = covered query tokens / query tokens
  let covered = 0;
  for (const token of qTokens) {
    if (pTokenSet.has(token)) covered += 1;
    else if ([...pTokenSet].some((pt) => pt.startsWith(token) && token.length >= 4)) covered += 0.5; // Reduced partial match
  }

  const precision = covered / Math.max(1, pTokens.length);
  const recall = covered / Math.max(1, qTokens.length);
  let score = (precision + recall) > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  // Small bonus for exact prefix match (product starts with query)
  if (p.startsWith(q)) score = Math.min(1, score + 0.05);

  // Penalty for extra tokens in product (longer names are less precise)
  const extraTokens = pTokens.length - qTokens.length;
  if (extraTokens > 0) {
    score *= Math.max(0.5, 1 - extraTokens * 0.08); // Up to ~40% penalty for 5 extra tokens
  }

  return Math.max(0, Math.min(1, score));
}

/** Minimum score for accepting a match; below it the item stays "no data". */
export const MATCH_THRESHOLD = 0.6;

/** Returns the effective threshold based on query complexity (multi-word queries are more specific). */
export function effectiveThreshold(query: string): number {
  const tokens = normalizeName(query).split(' ').filter(Boolean);
  // Short queries need higher threshold to avoid false matches
  if (tokens.length === 1) return 0.7;   // "masło" needs strong match
  if (tokens.length === 2) return 0.65;  // "ser żółty"
  if (tokens.length >= 3) return 0.5;    // longer queries are more specific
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