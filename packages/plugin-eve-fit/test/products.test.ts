import { describe, expect, it } from 'vitest';
import {
  DAILY_SEARCH_LIMIT,
  MATCH_THRESHOLD,
  PRODUCT_CACHE_TTL_MS,
  canSearchToday,
  decideLookup,
  fromOffNutriments,
  isCacheFresh,
  matchScore,
  normalizeName,
  pickBestMatch,
  type CacheEntry,
} from '../src/domain/products';
import type { FoodProduct } from '../src/domain/types';

function product(name: string, brand?: string): FoodProduct {
  return {
    id: `p-${name}`,
    name,
    brand,
    source: 'openfoodfacts',
    per100: { kcal: 100, protein: 5, fat: 3, carbs: 12 },
  };
}

describe('normalizeName', () => {
  it('lowercases, trims and strips diacritics', () => {
    expect(normalizeName('  Pierś z Kurczaka ')).toBe('piers z kurczaka');
    expect(normalizeName('Żółw')).toBe('zolw');
  });

  it('collapses punctuation and whitespace', () => {
    expect(normalizeName('  jajka  -tłoczone, ')).toBe('jajka tloczone');
  });
});

describe('matchScore', () => {
  it('gives 1 for an exact normalized match', () => {
    expect(matchScore('Pierś z kurczaka', 'PIERS Z KURCZAKA')).toBe(1);
  });

  it('gives partial credit for token overlap', () => {
    const score = matchScore('ryż jaśminowy', 'ryż czerwony');
    expect(score).toBeGreaterThan(0.4);
    expect(score).toBeLessThan(1);
  });

  it('rewards a prefix match', () => {
    expect(matchScore('jajk', 'Jajka kurze')).toBeGreaterThan(matchScore('jajk', 'Przetwory jajeczne'));
  });

  it('returns 0 for empty input or no overlap', () => {
    expect(matchScore('', 'ryż')).toBe(0);
    expect(matchScore('ryż', '')).toBe(0);
    expect(matchScore('masło', 'napój cola')).toBe(0);
  });

  it('penalizes extra tokens in product name even for prefix matches', () => {
    // "kurczak" should not auto-match "kurczaki wieprzowe" (extra token "wieprzowe")
    const score = matchScore('kurczak', 'Kurczaki wieprzowe');
    expect(score).toBeLessThan(0.5); // Extra token penalty
    expect(score).toBeGreaterThan(0.1); // But prefix gives some credit
  });

  it('strongly penalizes category-changing suffixes for short queries', () => {
    // "masło" should not auto-match "masło orzechowe", "masło roślinne", etc.
    expect(matchScore('masło', 'Masło orzechowe')).toBeLessThan(0.3);
    expect(matchScore('masło', 'Masło roślinne')).toBeLessThan(0.3);
    expect(matchScore('masło', 'Masło kakaowe')).toBeLessThan(0.3);
    expect(matchScore('masło', 'Masło migdałowe')).toBeLessThan(0.3);
    expect(matchScore('masło', 'Masło klarowane')).toBeLessThan(0.3);

    // "mleko" should not auto-match plant milks
    expect(matchScore('mleko', 'Mleko kokosowe')).toBeLessThan(0.3);
    expect(matchScore('mleko', 'Mleko migdałowe')).toBeLessThan(0.3);
    expect(matchScore('mleko', 'Mleko czekoladowe')).toBeLessThan(0.3);

    // "chleb" should not auto-match "chleb bezglutenowy"
    expect(matchScore('chleb', 'Chleb bezglutenowy')).toBeLessThan(0.3);

    // "ser" should not auto-match "ser topiony"
    expect(matchScore('ser', 'Ser topiony')).toBeLessThan(0.3);
  });

  it('allows exact match for category-changing suffix when explicitly named', () => {
    // If user explicitly types the full name, it should match
    expect(matchScore('masło orzechowe', 'Masło orzechowe')).toBe(1);
    expect(matchScore('mleko migdałowe', 'Mleko migdałowe')).toBe(1);
  });
});

describe('pickBestMatch', () => {
  it('picks the closest candidate above the threshold', () => {
    const best = pickBestMatch('Pierś z kurczaka', [product('Zupa pomidorowa'), product('Pierś z kurczaka'), product('Masło')]);
    expect(best?.name).toBe('Pierś z kurczaka');
  });

  it('returns null when nothing reaches the threshold', () => {
    expect(pickBestMatch('masło', [product('Cola'), product('Chleb razowy')])).toBeNull();
    expect(pickBestMatch('masło', [])).toBeNull();
  });

  it('threshold adapts to query length (multi-word queries are more specific)', () => {
    // 3+ tokens: 0.45 threshold
    expect(pickBestMatch('ryż jaśminowy długi', [product('ryż jaśminowy')])?.name).toBe('ryż jaśminowy');
    // 2 tokens: 0.5 threshold - "ryż" matches 1 of 2 tokens = 0.5 >= 0.5
    expect(pickBestMatch('ryż jaśminowy', [product('ryż')])?.name).toBe('ryż');
    // 1 token: 0.6 threshold (original MATCH_THRESHOLD)
    expect(pickBestMatch('ryż', [product('ryż')])?.name).toBe('ryż');
  });
});

describe('fromOffNutriments', () => {
  it('maps kcal/protein/fat/carbs per 100 g', () => {
    const macros = fromOffNutriments({
      'energy-kcal_100g': 250,
      proteins_100g: 12.5,
      fat_100g: 8,
      carbohydrates_100g: 30,
    });
    expect(macros).toEqual({ kcal: 250, protein: 12.5, fat: 8, carbs: 30 });
  });

  it('parses string values with comma decimals', () => {
    const macros = fromOffNutriments({ 'energy-kcal_100g': '250,5', proteins_100g: '12,5' });
    expect(macros.kcal).toBeCloseTo(250.5);
    expect(macros.protein).toBeCloseTo(12.5);
  });

  it('falls back to kJ when kcal is missing', () => {
    const macros = fromOffNutriments({ energy_100g: 1000 });
    expect(macros.kcal).toBeCloseTo(1000 / 4.184);
  });

  it('treats missing fields as zero', () => {
    expect(fromOffNutriments({})).toEqual({ kcal: 0, protein: 0, fat: 0, carbs: 0 });
  });
});

describe('cache freshness and search budget', () => {
  const entry = (fetchedAt: number): CacheEntry => ({ product: product('ryż'), fetchedAt, hits: 0 });

  it('accepts entries younger than the TTL', () => {
    const now = 1_000_000;
    expect(isCacheFresh(entry(now - PRODUCT_CACHE_TTL_MS + 1), now)).toBe(true);
    expect(isCacheFresh(entry(now - PRODUCT_CACHE_TTL_MS - 1), now)).toBe(false);
  });

  it('enforces the daily search limit', () => {
    expect(canSearchToday(DAILY_SEARCH_LIMIT - 1)).toBe(true);
    expect(canSearchToday(DAILY_SEARCH_LIMIT)).toBe(false);
    expect(canSearchToday(DAILY_SEARCH_LIMIT + 10)).toBe(false);
  });
});

describe('decideLookup', () => {
  const now = 5_000_000;

  it('uses a fresh cache entry without spending the budget', () => {
    const cache = new Map([['ryz', { product: product('Ryż'), fetchedAt: now - 1000, hits: 2 }]]);
    expect(decideLookup('ryz', cache, DAILY_SEARCH_LIMIT, now)).toEqual({ action: 'cache', product: product('Ryż') });
  });

  it('refetches a stale cache entry while the budget remains', () => {
    const cache = new Map([['ryz', { product: product('Ryż'), fetchedAt: now - PRODUCT_CACHE_TTL_MS - 1, hits: 5 }]]);
    expect(decideLookup('ryz', cache, 3, now)).toEqual({ action: 'search', product: null });
  });

  it('falls back to manual values when the budget is exhausted', () => {
    expect(decideLookup('ryz', new Map(), DAILY_SEARCH_LIMIT, now)).toEqual({ action: 'manual', product: null });
  });

  it('searches for unknown names within budget', () => {
    expect(decideLookup('ryz', new Map(), 0, now)).toEqual({ action: 'search', product: null });
  });
});