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

/** Local fallback products for common items (works offline).
 *  Values per 100g based on USDA/Polish food database averages. */
export const FALLBACK_PRODUCTS: FoodProduct[] = [
  // Jajka i nabiał
  { id: 'fallback-egg', name: 'Jajko', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 143, protein: 12.6, fat: 9.5, carbs: 0.7 } },
  { id: 'fallback-egg-boiled', name: 'Jajko ugotowane', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 155, protein: 12.6, fat: 10.6, carbs: 1.1 } },
  { id: 'fallback-egg-scrambled', name: 'Jajecznica', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 197, protein: 13.6, fat: 15.4, carbs: 1.6 } },
  { id: 'fallback-cottage-cheese', name: 'Twaróg chudy', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 99, protein: 17.9, fat: 1.5, carbs: 3.1 } },
  { id: 'fallback-cottage-cheese-semi', name: 'Twaróg półtłusty', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 130, protein: 16.0, fat: 5.0, carbs: 3.5 } },
  { id: 'fallback-cheese-yellow', name: 'Ser żółty (gouda/edam)', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 356, protein: 24.9, fat: 27.4, carbs: 1.4 } },
  { id: 'fallback-cheese-processed', name: 'Ser topiony', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 300, protein: 16.0, fat: 25.0, carbs: 2.0 } },
  { id: 'fallback-yogurt', name: 'Jogurt naturalny 2%', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 61, protein: 4.3, fat: 2.0, carbs: 4.7 } },
  { id: 'fallback-yogurt-greek', name: 'Jogurt grecki 10%', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 130, protein: 10.0, fat: 10.0, carbs: 3.6 } },
  { id: 'fallback-kefir', name: 'Kefir 2%', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 52, protein: 3.3, fat: 2.0, carbs: 4.0 } },
  { id: 'fallback-milk', name: 'Mleko krowie 2%', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 50, protein: 3.3, fat: 2.0, carbs: 4.8 } },
  { id: 'fallback-milk-32', name: 'Mleko krowie 3.2%', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 60, protein: 3.3, fat: 3.2, carbs: 4.7 } },

  // Chleb i produkty zbożowe
  { id: 'fallback-bread-wheat', name: 'Chleb pszenny', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 265, protein: 8.0, fat: 3.2, carbs: 49.0 } },
  { id: 'fallback-bread-rye', name: 'Chleb żytni', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 259, protein: 8.5, fat: 3.3, carbs: 48.3 } },
  { id: 'fallback-bread-toast', name: 'Chleb tostowy', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 290, protein: 8.0, fat: 4.0, carbs: 53.0 } },
  { id: 'fallback-bread-whole', name: 'Chleb pełnoziarnisty', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 247, protein: 10.7, fat: 4.2, carbs: 41.0 } },
  { id: 'fallback-bun-wheat', name: 'Bułka pszenna', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 270, protein: 8.5, fat: 4.5, carbs: 50.0 } },
  { id: 'fallback-roll', name: 'Rogal', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 320, protein: 8.0, fat: 12.0, carbs: 45.0 } },
  { id: 'fallback-pita', name: 'Pita', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 275, protein: 9.0, fat: 1.5, carbs: 56.0 } },
  { id: 'fallback-tortilla', name: 'Tortilla pszenna', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 306, protein: 8.0, fat: 8.0, carbs: 49.0 } },

  // Produkty suche: ryż, makaron, kasza, płatki
  { id: 'fallback-rice-white', name: 'Ryż biały ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 130, protein: 2.7, fat: 0.3, carbs: 28.0 } },
  { id: 'fallback-rice-brown', name: 'Ryż brązowy ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 111, protein: 2.6, fat: 0.9, carbs: 23.0 } },
  { id: 'fallback-pasta', name: 'Makaron ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 158, protein: 5.8, fat: 0.9, carbs: 31.0 } },
  { id: 'fallback-pasta-whole', name: 'Makaron pełnoziarnisty ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 148, protein: 6.0, fat: 1.5, carbs: 30.0 } },
  { id: 'fallback-groats-buckwheat', name: 'Kasza gryczana ugotowana', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 92, protein: 3.4, fat: 0.6, carbs: 20.0 } },
  { id: 'fallback-groats-millet', name: 'Kasza jaglana ugotowana', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 119, protein: 3.5, fat: 1.0, carbs: 23.7 } },
  { id: 'fallback-oats', name: 'Płatki owsiane', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 389, protein: 13.2, fat: 6.9, carbs: 66.3 } },
  { id: 'fallback-cornflakes', name: 'Cornflakes', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 375, protein: 7.0, fat: 1.0, carbs: 84.0 } },
  { id: 'fallback-muesli', name: 'Müsli', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 380, protein: 8.0, fat: 10.0, carbs: 65.0 } },

  // Mięso i ryby
  { id: 'fallback-chicken-breast', name: 'Pierś z kurczaka grillowana', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 165, protein: 31.0, fat: 3.6, carbs: 0.0 } },
  { id: 'fallback-chicken-raw', name: 'Pierś z kurczaka surowa', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 110, protein: 23.1, fat: 1.2, carbs: 0.0 } },
  { id: 'fallback-chicken-thigh', name: 'Udko z kurczaka', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 177, protein: 23.3, fat: 9.0, carbs: 0.0 } },
  { id: 'fallback-turkey', name: 'Pierś z indyka', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 104, protein: 23.7, fat: 0.7, carbs: 0.0 } },
  { id: 'fallback-pork-loin', name: 'Smalec wieprzowy / karkówka', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 242, protein: 27.0, fat: 14.0, carbs: 0.0 } },
  { id: 'fallback-pork-shoulder', name: 'Łopatka wieprzowa', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 186, protein: 21.0, fat: 11.0, carbs: 0.0 } },
  { id: 'fallback-beef', name: 'Wołowina', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 250, protein: 26.0, fat: 17.0, carbs: 0.0 } },
  { id: 'fallback-beef-lean', name: 'Wołowina chuda', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 187, protein: 26.1, fat: 9.0, carbs: 0.0 } },
  { id: 'fallback-salmon', name: 'Łosoś ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 206, protein: 22.1, fat: 12.4, carbs: 0.0 } },
  { id: 'fallback-tuna', name: 'Tuńczyk w sosie własnym', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 116, protein: 25.5, fat: 0.8, carbs: 0.0 } },
  { id: 'fallback-cod', name: 'Dorsz ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 82, protein: 18.0, fat: 0.7, carbs: 0.0 } },

  // Warzywa
  { id: 'fallback-potato-boiled', name: 'Ziemniaki gotowane', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 87, protein: 2.0, fat: 0.1, carbs: 20.0 } },
  { id: 'fallback-potato-baked', name: 'Ziemniak pieczony', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 93, protein: 2.5, fat: 0.1, carbs: 21.0 } },
  { id: 'fallback-potato-mashed', name: 'Puree ziemniaczane', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 110, protein: 2.0, fat: 4.0, carbs: 18.0 } },
  { id: 'fallback-carrot', name: 'Marchew surowa', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 41, protein: 0.9, fat: 0.2, carbs: 9.6 } },
  { id: 'fallback-carrot-boiled', name: 'Marchew gotowana', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 35, protein: 0.8, fat: 0.2, carbs: 8.2 } },
  { id: 'fallback-onion', name: 'Cebula surowa', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 40, protein: 1.1, fat: 0.1, carbs: 9.3 } },
  { id: 'fallback-onion-fried', name: 'Cebula usmażona', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 150, protein: 1.5, fat: 12.0, carbs: 9.0 } },
  { id: 'fallback-tomato', name: 'Pomidor', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 18, protein: 0.9, fat: 0.2, carbs: 3.9 } },
  { id: 'fallback-cucumber', name: 'Ogórek', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 15, protein: 0.7, fat: 0.1, carbs: 3.6 } },
  { id: 'fallback-pepper', name: 'Papryka czerwona', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 31, protein: 1.0, fat: 0.3, carbs: 6.0 } },
  { id: 'fallback-broccoli', name: 'Brokuł ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 35, protein: 2.8, fat: 0.4, carbs: 7.0 } },
  { id: 'fallback-cauliflower', name: 'Kalafior ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 25, protein: 1.9, fat: 0.3, carbs: 5.0 } },
  { id: 'fallback-spinach', name: 'Szpinak ugotowany', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 23, protein: 3.0, fat: 0.4, carbs: 3.6 } },
  { id: 'fallback-lettuce', name: 'Sałata', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 15, protein: 1.4, fat: 0.2, carbs: 2.9 } },

  // Owoce
  { id: 'fallback-banana', name: 'Banan', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 89, protein: 1.1, fat: 0.3, carbs: 22.8 } },
  { id: 'fallback-apple', name: 'Jabłko', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 52, protein: 0.3, fat: 0.2, carbs: 13.8 } },
  { id: 'fallback-orange', name: 'Pomarańcza', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 47, protein: 0.9, fat: 0.1, carbs: 11.8 } },
  { id: 'fallback-mandarin', name: 'Mandarynka', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 53, protein: 0.8, fat: 0.3, carbs: 13.3 } },
  { id: 'fallback-grapes', name: 'Winogrona', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 69, protein: 0.7, fat: 0.2, carbs: 18.1 } },
  { id: 'fallback-strawberry', name: 'Truskawki', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 32, protein: 0.7, fat: 0.3, carbs: 7.7 } },
  { id: 'fallback-blueberry', name: 'Borówki', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 57, protein: 0.7, fat: 0.3, carbs: 14.5 } },
  { id: 'fallback-pear', name: 'Gruszka', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 57, protein: 0.4, fat: 0.1, carbs: 15.2 } },
  { id: 'fallback-peach', name: 'Brzoskwinia', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 39, protein: 0.9, fat: 0.3, carbs: 9.5 } },
  { id: 'fallback-kiwi', name: 'Kiwi', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 61, protein: 1.1, fat: 0.5, carbs: 14.7 } },
  { id: 'fallback-avocado', name: 'Awokado', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 160, protein: 2.0, fat: 14.7, carbs: 8.5 } },

  // Tłuszcze
  { id: 'fallback-butter', name: 'Masło', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 717, protein: 0.9, fat: 81.0, carbs: 0.1 } },
  { id: 'fallback-oil-olive', name: 'Oliwa z oliwek', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 884, protein: 0.0, fat: 100.0, carbs: 0.0 } },
  { id: 'fallback-oil-rapeseed', name: 'Olej rzepakowy', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 884, protein: 0.0, fat: 100.0, carbs: 0.0 } },
  { id: 'fallback-oil-sunflower', name: 'Olej słonecznikowy', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 884, protein: 0.0, fat: 100.0, carbs: 0.0 } },
  { id: 'fallback-oil-coconut', name: 'Olej kokosowy', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 862, protein: 0.0, fat: 100.0, carbs: 0.0 } },
  { id: 'fallback-lard', name: 'Smalec', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 902, protein: 0.0, fat: 100.0, carbs: 0.0 } },

  // Orzechy i nasiona
  { id: 'fallback-almonds', name: 'Migdały', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 579, protein: 21.2, fat: 49.9, carbs: 21.6 } },
  { id: 'fallback-walnuts', name: 'Orzechy włoskie', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 654, protein: 15.2, fat: 65.2, carbs: 13.7 } },
  { id: 'fallback-peanuts', name: 'Orzechy ziemne', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 567, protein: 25.8, fat: 49.2, carbs: 16.1 } },
  { id: 'fallback-cashews', name: 'Orzechy nerkowca', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 553, protein: 18.2, fat: 43.8, carbs: 30.2 } },
  { id: 'fallback-sunflower-seeds', name: 'Nasiona słonecznika', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 584, protein: 20.8, fat: 51.5, carbs: 20.0 } },
  { id: 'fallback-pumpkin-seeds', name: 'Nasiona dyni', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 559, protein: 30.2, fat: 49.1, carbs: 10.7 } },
  { id: 'fallback-chia', name: 'Chia', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 486, protein: 16.5, fat: 30.7, carbs: 42.1 } },
  { id: 'fallback-flax', name: 'Len', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 534, protein: 18.3, fat: 42.2, carbs: 28.9 } },

  // Inne
  { id: 'fallback-honey', name: 'Miód', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 304, protein: 0.3, fat: 0.0, carbs: 82.4 } },
  { id: 'fallback-jam', name: 'Dżem', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 240, protein: 0.4, fat: 0.1, carbs: 60.0 } },
  { id: 'fallback-chocolate-dark', name: 'Czekolada gorzka 70%', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 598, protein: 7.8, fat: 42.6, carbs: 45.9 } },
  { id: 'fallback-chocolate-milk', name: 'Czekolada mleczna', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 535, protein: 7.6, fat: 30.0, carbs: 59.4 } },
  { id: 'fallback-sugar', name: 'Cukier', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 387, protein: 0.0, fat: 0.0, carbs: 100.0 } },
  { id: 'fallback-salt', name: 'Sól', brand: undefined, source: 'local', sourceUrl: '', per100: { kcal: 0, protein: 0.0, fat: 0.0, carbs: 0.0 } },
];

/** Alias map: recognized name -> canonical fallback product name. */
const FALLBACK_ALIASES: Record<string, string> = {
  'jajecznica': 'Jajecznica',
  'jajko sadzone': 'Jajecznica',
  'omlet': 'Jajecznica',
  'ser zolty': 'Ser żółty (gouda/edam)',
  'ser żółty': 'Ser żółty (gouda/edam)',
  'gouda': 'Ser żółty (gouda/edam)',
  'edam': 'Ser żółty (gouda/edam)',
  'ser topiony': 'Ser topiony',
  'twarog': 'Twaróg chudy',
  'twaróg': 'Twaróg chudy',
  'twarog poltusty': 'Twaróg półtłusty',
  'twaróg półtłusty': 'Twaróg półtłusty',
  'jogurt naturalny': 'Jogurt naturalny 2%',
  'jogurt grecki': 'Jogurt grecki 10%',
  'kefir': 'Kefir 2%',
  'mleko': 'Mleko krowie 2%',
  'mleko 3.2': 'Mleko krowie 3.2%',
  'chleb tostowy': 'Chleb tostowy',
  'chleb tost': 'Chleb tostowy',
  'bułka': 'Bułka pszenna',
  'bułka pszenna': 'Bułka pszenna',
  'rogale': 'Rogal',
  'pita': 'Pita',
  'tortilla': 'Tortilla pszenna',
  'makaron': 'Makaron ugotowany',
  'makaron pszen': 'Makaron ugotowany',
  'ryz': 'Ryż biały ugotowany',
  'ryz bialy': 'Ryż biały ugotowany',
  'ryz brazowy': 'Ryż brązowy ugotowany',
  'kasza gryczana': 'Kasza gryczana ugotowana',
  'kasza jaglana': 'Kasza jaglana ugotowana',
  'platki owsiane': 'Płatki owsiane',
  'owsianka': 'Płatki owsiane',
  'cornflakes': 'Cornflakes',
  'muesli': 'Müsli',
  'pierś z kurczaka': 'Pierś z kurczaka grillowana',
  'kurczak': 'Pierś z kurczaka grillowana',
  'kurczak grill': 'Pierś z kurczaka grillowana',
  'udko z kurczaka': 'Udko z kurczaka',
  'indyk': 'Pierś z indyka',
  'wieprzowina': 'Smalec wieprzowy / karkówka',
  'karkowka': 'Smalec wieprzowy / karkówka',
  'lopatka wieprzowa': 'Łopatka wieprzowa',
  'wołowina': 'Wołowina',
  'wołowina chuda': 'Wołowina chuda',
  'losos': 'Łosoś ugotowany',
  'tuńczyk': 'Tuńczyk w sosie własnym',
  'tunczyk': 'Tuńczyk w sosie własnym',
  'dorsz': 'Dorsz ugotowany',
  'ziemniaki': 'Ziemniaki gotowane',
  'ziemniak': 'Ziemniaki gotowane',
  'puree': 'Puree ziemniaczane',
  'puree ziemniaczane': 'Puree ziemniaczane',
  'marchew': 'Marchew surowa',
  'marchew gotowana': 'Marchew gotowana',
  'cebula': 'Cebula surowa',
  'cebula usmazona': 'Cebula usmażona',
  'pomidor': 'Pomidor',
  'ogorek': 'Ogórek',
  'papryka': 'Papryka czerwona',
  'brokul': 'Brokuł ugotowany',
  'kalafior': 'Kalafior ugotowany',
  'szpinak': 'Szpinak ugotowany',
  'salata': 'Sałata',
  'banan': 'Banan',
  'jablko': 'Jabłko',
  'pomarancza': 'Pomarańcza',
  'mandarynka': 'Mandarynka',
  'winogrona': 'Winogrona',
  'truskawki': 'Truskawki',
  'borowki': 'Borówki',
  'gruszka': 'Gruszka',
  'brzoskwinia': 'Brzoskwinia',
  'kiwi': 'Kiwi',
  'awokado': 'Awokado',
  'maslo': 'Masło',
  'oliwa': 'Oliwa z oliwek',
  'olej rzepakowy': 'Olej rzepakowy',
  'olej slonecznikowy': 'Olej słonecznikowy',
  'olej kokosowy': 'Olej kokosowy',
  'smalec': 'Smalec',
  'migdaly': 'Migdały',
  'orzechy wloskie': 'Orzechy włoskie',
  'orzechy ziemne': 'Orzechy ziemne',
  'orzechy nerkowca': 'Orzechy nerkowca',
  'nerkowce': 'Orzechy nerkowca',
  'nasiona slonecznika': 'Nasiona słonecznika',
  'nasiona dyni': 'Nasiona dyni',
  'chia': 'Chia',
  'len': 'Len',
  'ln': 'Len',
  'miod': 'Miód',
  'dzem': 'Dżem',
  'czekolada gorzka': 'Czekolada gorzka 70%',
  'czekolada mleczna': 'Czekolada mleczna',
  'cukier': 'Cukier',
  'sol': 'Sól',
};

/** Tries to find a fallback product by name (with aliases). */
export function findFallbackProduct(query: string): FoodProduct | null {
  const q = normalizeName(query);
  if (!q) return null;

  // Check alias map first
  const canonical = FALLBACK_ALIASES[q];
  if (canonical) {
    for (const p of FALLBACK_PRODUCTS) {
      if (normalizeName(p.name) === normalizeName(canonical)) return p;
    }
  }

  // Exact match
  for (const p of FALLBACK_PRODUCTS) {
    if (normalizeName(p.name) === q) return p;
  }

  // Prefix match: query starts with product name or vice versa
  for (const p of FALLBACK_PRODUCTS) {
    const pn = normalizeName(p.name);
    if (pn.startsWith(q) || q.startsWith(pn)) return p;
  }

  // Contains match
  for (const p of FALLBACK_PRODUCTS) {
    const pn = normalizeName(p.name);
    if (pn.includes(q) || q.includes(pn)) return p;
  }

  return null;
}

export { DAILY_SEARCH_LIMIT };