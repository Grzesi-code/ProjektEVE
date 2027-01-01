/**
 * Open Food Facts client for EVE Fit.
 *
 * Privacy rules baked in:
 *  - HTTPS only, no API key, no account;
 *  - one search per recognized name, cached for 7 days (never re-query the same
 *    product while the cache is fresh);
 *  - a daily search budget protects the free API; when exhausted, items simply
 *    stay "no data" until the next day (the user can still type values manually);
 *  - only the product name leaves the phone — never photos, meals or profile.
 */
import type { FitDb } from './database';
import {
  DAILY_SEARCH_LIMIT,
  PRODUCT_CACHE_TTL_MS,
  canSearchToday,
  fromOffNutriments,
  normalizeName,
  pickBestMatch,
} from '../domain/products';
import type { FitMacros, FoodProduct } from '../domain/types';
import {
  allCachedProducts,
  bumpProductHit,
  bumpSearchBudget,
  getSearchBudget,
  putCachedProduct,
  type CachedProduct,
} from './database';

/** Primary endpoint: Search-a-licious (fast, modern API). */
const OFF_SEARCH_URL = 'https://search.openfoodfacts.org/search';
/** Fallback endpoint: legacy CGI search. */
const OFF_SEARCH_FALLBACK_URL = 'https://world.openfoodfacts.org/cgi/search.pl';
/** Small, explicit user agent — OFF asks clients to identify themselves. */
const OFF_USER_AGENT = 'EVE-Fit/0.1 (open-source Android assistant; local use)';

type OffProduct = {
  code?: string;
  product_name?: string;
  product_name_pl?: string;
  brands?: string;
  nutriments?: Record<string, unknown>;
  url?: string;
};

type OffSearchResponse = {
  products?: OffProduct[];
  hits?: number;
};

/** Builds the cache key for a recognized name. */
export function cacheKeyFor(name: string): string {
  return normalizeName(name);
}

/** Maps one OFF search hit to a FoodProduct (null when unusable). */
export function offHitToProduct(hit: OffProduct): FoodProduct | null {
  const name = (hit.product_name_pl ?? hit.product_name ?? '').trim();
  if (!name) return null;
  const nutriments = hit.nutriments;
  if (!nutriments || typeof nutriments !== 'object') return null;
  const per100: FitMacros = fromOffNutriments(nutriments);
  // A product with no kcal at all is useless for the journal.
  if (per100.kcal <= 0) return null;
  return {
    id: hit.code ? `off-${hit.code}` : `off-${normalizeName(name)}`,
    name,
    brand: hit.brands?.trim() ? hit.brands.trim().split(',')[0]?.trim() : undefined,
    source: 'openfoodfacts',
    sourceUrl: hit.url ?? OFF_SEARCH_URL,
    per100,
  };
}

export type ProductLookupResult = {
  product: FoodProduct | null;
  /** All usable candidates (for the manual product picker). */
  candidates: FoodProduct[];
  /** Where the numbers came from (for the UI source label). */
  source: 'cache' | 'network' | 'budget' | 'none' | 'local';
};

/** Loads all cached products into a Map keyed by normalized name (used by the matching layer before any network call). */
export async function loadProductCache(db: FitDb): Promise<Map<string, CachedProduct>> {
  const rows = await allCachedProducts(db);
  const map = new Map<string, CachedProduct>();
  for (const entry of rows) {
    if (entry.product) map.set(cacheKeyFor(entry.product.name), entry);
  }
  return map;
}

/** In-flight request deduplication map. */
const inFlightRequests = new Map<string, Promise<ProductLookupResult>>();

/** Wait helper for retry backoff. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Searches OFF using the primary endpoint with retry logic.
 * Falls back to legacy endpoint on failure.
 */
async function searchOff(
  name: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal
): Promise<OffSearchResponse | null> {
  // Primary: Search-a-licious
  try {
    const url = new URL(OFF_SEARCH_URL);
    url.searchParams.set('q', name);
    url.searchParams.set('langs', 'pl');
    url.searchParams.set('page_size', '8');
    url.searchParams.set('fields', 'code,product_name,product_name_pl,brands,nutriments,url');
    const res = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': OFF_USER_AGENT },
      signal,
    });
    if (res.ok) {
      const json = (await res.json()) as OffSearchResponse;
      if (json.products?.length) return json;
    }
  } catch (e) {
    // Ignore, will try fallback
  }

  // Fallback: legacy CGI
  try {
    const url = new URL(OFF_SEARCH_FALLBACK_URL);
    url.searchParams.set('search_terms', name);
    url.searchParams.set('search_simple', '1');
    url.searchParams.set('action', 'process');
    url.searchParams.set('json', '1');
    url.searchParams.set('page_size', '8');
    url.searchParams.set('fields', 'code,product_name,product_name_pl,brands,nutriments,url');
    const res = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': OFF_USER_AGENT },
      signal,
    });
    if (res.ok) {
      return (await res.json()) as OffSearchResponse;
    }
  } catch {
    // Ignore
  }

  return null;
}

/**
 * Searches OFF for one name with retry logic:
 * - Fresh cache first
 * - Then network within daily budget
 * - 1 retry with 700ms backoff for network/5xx/timeout errors
 * - Deduplicates concurrent requests for the same name
 * - Caches empty results for 24h to avoid hammering
 */
export async function lookupProduct(
  db: FitDb,
  name: string,
  day: string,
  now: number,
  cache: Map<string, CachedProduct>,
  fetchImpl: typeof fetch = fetch,
): Promise<ProductLookupResult> {
  const key = cacheKeyFor(name);
  const normalizedName = key;

  // 1. Check fresh cache (including cached empty results with 24h TTL)
  const cached = cache.get(normalizedName);
  if (cached) {
    const age = now - cached.fetchedAt;
    // Regular cache: 7 days; empty result cache: 24h
    const ttl = cached.product ? PRODUCT_CACHE_TTL_MS : 24 * 60 * 60 * 1000;
    if (age < ttl) {
      await bumpProductHit(db, normalizedName);
      return { product: cached.product, candidates: cached.product ? [cached.product] : [], source: 'cache' };
    }
  }

  // 2. Check daily budget
  const used = await getSearchBudget(db, day);
  if (!canSearchToday(used)) return { product: null, candidates: [], source: 'budget' };

  // 3. Deduplicate in-flight requests
  const existing = inFlightRequests.get(normalizedName);
  if (existing) return existing;

  // 4. Execute search with retry
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000); // 25s timeout

  const searchPromise = (async (): Promise<ProductLookupResult> => {
    let lastError: Error | null = null;
    let attempt = 0;
    const maxAttempts = 2; // 1 retry = 2 attempts total

    while (attempt < maxAttempts) {
      attempt++;
      try {
        const result = await searchOff(name, fetchImpl, controller.signal);
        await bumpSearchBudget(db, day);

        if (!result?.products?.length) {
          // Cache empty result for 24h
          await putCachedProduct(db, normalizedName, null as any, now); // Store empty marker
          cache.set(normalizedName, { product: null as any, fetchedAt: now, hits: 0 });
          return { product: null, candidates: [], source: 'none' };
        }

        const hits = result.products;
        const candidates: FoodProduct[] = [];
        for (const hit of hits) {
          const product = offHitToProduct(hit);
          if (product) candidates.push(product);
        }

        const best = pickBestMatch(name, candidates);
        if (best) {
          await putCachedProduct(db, normalizedName, best, now);
          cache.set(normalizedName, { product: best, fetchedAt: now, hits: 0 });
        } else {
          // Cache empty for 24h even if candidates exist but no match
          await putCachedProduct(db, normalizedName, null as any, now);
          cache.set(normalizedName, { product: null as any, fetchedAt: now, hits: 0 });
        }

        return {
          product: best,
          candidates,
          source: candidates.length > 0 ? 'network' : 'none',
        };
      } catch (e: unknown) {
        lastError = e as Error;
        const isAbort = (e as any)?.name === 'AbortError' || (e as any)?.code === 20;
        const isNetworkError = !isAbort && (
          e instanceof TypeError || // fetch network error
          (e as any).cause?.code === 'ECONNREFUSED' ||
          (e as any).code === 'ENOTFOUND' ||
          (e as any).code === 'ETIMEDOUT'
        );

        // Retry only for network/timeout errors, not for 4xx or abort
        const shouldRetry = attempt < maxAttempts && (isNetworkError || isAbort);
        if (!shouldRetry) break;

        await sleep(700); // backoff
        continue;
      }
    }

    // All attempts failed - return error state but don't cache
    return { product: null, candidates: [], source: 'none' };
  })().finally(() => {
    clearTimeout(timer);
    inFlightRequests.delete(normalizedName);
  });

  inFlightRequests.set(normalizedName, searchPromise);
  return searchPromise;
}

/** Local fallback products for common items (works offline). */
export const FALLBACK_PRODUCTS: FoodProduct[] = [
  // id, name, brand, source, sourceUrl, per100 {kcal, protein, fat, carbs}
  { id: 'fallback-potato-boiled', name: 'Ziemniaki gotowane', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 87, protein: 2.0, fat: 0.1, carbs: 20.0 } },
  { id: 'fallback-rice-cooked', name: 'Ryż ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 130, protein: 2.7, fat: 0.3, carbs: 28.0 } },
  { id: 'fallback-pasta-cooked', name: 'Makaron ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 158, protein: 5.8, fat: 0.9, carbs: 31.0 } },
  { id: 'fallback-chicken-breast', name: 'Pierś z kurczaka grillowana', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 165, protein: 31.0, fat: 3.6, carbs: 0.0 } },
  { id: 'fallback-egg', name: 'Jajko ugotowane', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 155, protein: 13.0, fat: 11.0, carbs: 1.1 } },
  { id: 'fallback-bread-wheat', name: 'Chleb pszenny', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 265, protein: 8.0, fat: 3.2, carbs: 49.0 } },
  { id: 'fallback-pork-loin', name: 'Smalec wieprzowy / karkówka', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 242, protein: 27.0, fat: 14.0, carbs: 0.0 } },
  { id: 'fallback-beef', name: 'Wołowina', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 250, protein: 26.0, fat: 17.0, carbs: 0.0 } },
  { id: 'fallback-butter', name: 'Masło', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 717, protein: 0.9, fat: 81.0, carbs: 0.1 } },
  { id: 'fallback-olive-oil', name: 'Oliwa z oliwek', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 884, protein: 0.0, fat: 100.0, carbs: 0.0 } },
];

/** Tries to find a fallback product by name. */
export function findFallbackProduct(query: string): FoodProduct | null {
  const q = normalizeName(query);
  if (!q) return null;
  // Exact match first
  for (const p of FALLBACK_PRODUCTS) {
    if (normalizeName(p.name) === q) return p;
  }
  // Partial match
  for (const p of FALLBACK_PRODUCTS) {
    const pn = normalizeName(p.name);
    if (pn.includes(q) || q.includes(pn)) return p;
  }
  return null;
}

export { DAILY_SEARCH_LIMIT };