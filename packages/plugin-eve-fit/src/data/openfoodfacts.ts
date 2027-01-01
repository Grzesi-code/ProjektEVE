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

const OFF_SEARCH_URL = 'https://world.openfoodfacts.org/cgi/search.pl';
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
  source: 'cache' | 'network' | 'budget' | 'none';
};

/**
 * Loads all cached products into a Map keyed by normalized name (used by the
 * matching layer before any network call).
 */
export async function loadProductCache(db: FitDb): Promise<Map<string, CachedProduct>> {
  const rows = await allCachedProducts(db);
  const map = new Map<string, CachedProduct>();
  for (const entry of rows) map.set(cacheKeyFor(entry.product.name), entry);
  return map;
}

/**
 * Searches OFF for one name: fresh cache first, then the network within the
 * daily budget. Caches the best-scoring hit under the normalized name so the
 * same product is never queried again while the cache is fresh.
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
  const cached = cache.get(key);
  if (cached && Date.now() - cached.fetchedAt < PRODUCT_CACHE_TTL_MS) {
    void bumpProductHit(db, key);
    return { product: cached.product, candidates: [cached.product], source: 'cache' };
  }
  const used = await getSearchBudget(db, day);
  if (!canSearchToday(used)) return { product: null, candidates: [], source: 'budget' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const url = new URL(OFF_SEARCH_URL);
    url.searchParams.set('search_terms', name);
    url.searchParams.set('search_simple', '1');
    url.searchParams.set('action', 'process');
    url.searchParams.set('json', '1');
    url.searchParams.set('page_size', '8');
    url.searchParams.set('fields', 'code,product_name,product_name_pl,brands,nutriments,url');
    const res = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': OFF_USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return { product: null, candidates: [], source: 'none' };
    const json = (await res.json()) as OffSearchResponse;
    await bumpSearchBudget(db, day);
    const hits = Array.isArray(json.products) ? json.products : [];
    const candidates: FoodProduct[] = [];
    for (const hit of hits) {
      const product = offHitToProduct(hit);
      if (product) candidates.push(product);
    }
    const best = pickBestMatch(name, candidates);
    if (best) {
      await putCachedProduct(db, key, best, now);
      cache.set(key, { product: best, fetchedAt: now, hits: 0 });
    }
    return { product: best, candidates, source: candidates.length > 0 ? 'network' : 'none' };
  } catch {
    return { product: null, candidates: [], source: 'none' };
  } finally {
    clearTimeout(timer);
  }
}

export { DAILY_SEARCH_LIMIT };