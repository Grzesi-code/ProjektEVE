import { describe, expect, it } from 'vitest';
import {
  dayBalance,
  dayKey,
  itemMacros,
  kcalProgress,
  kcalRange,
  macrosForGrams,
  mealMacros,
  roundMacros,
} from '../src/domain/nutrition';
import { DEFAULT_GOALS, type Meal, type MealItem } from '../src/domain/types';

const PRODUCT_PER100 = { kcal: 200, protein: 20, fat: 10, carbs: 5 };

function item(overrides: Partial<MealItem> = {}): MealItem {
  return {
    id: 'i1',
    name: 'Test',
    grams: 100,
    confidence: 'medium',
    product: { id: 'p1', name: 'Test', source: 'openfoodfacts', per100: PRODUCT_PER100 },
    ...overrides,
  };
}

function meal(items: MealItem[], overrides: Partial<Meal> = {}): Meal {
  return { id: 'm1', day: '2027-01-01', createdAt: 0, items, ...overrides };
}

describe('macrosForGrams / itemMacros', () => {
  it('scales per-100 g values linearly', () => {
    expect(macrosForGrams(PRODUCT_PER100, 50)).toEqual({ kcal: 100, protein: 10, fat: 5, carbs: 2.5 });
    expect(macrosForGrams(PRODUCT_PER100, 250)).toEqual({ kcal: 500, protein: 50, fat: 25, carbs: 12.5 });
  });

  it('treats negative grams as zero', () => {
    expect(macrosForGrams(PRODUCT_PER100, -20).kcal).toBe(0);
  });

  it('computes item macros from the matched product', () => {
    expect(itemMacros(item({ grams: 150 }))).toEqual({ kcal: 300, protein: 30, fat: 15, carbs: 7.5 });
  });

  it('prefers the product over manual values', () => {
    const withBoth = item({ manualPer100: { kcal: 999, protein: 0, fat: 0, carbs: 0 } });
    expect(itemMacros(withBoth).kcal).toBe(200);
  });

  it('uses manual per-100 g values when no product matched', () => {
    const manual = item({ product: null, manualPer100: { kcal: 300, protein: 10, fat: 8, carbs: 40 }, grams: 50 });
    expect(itemMacros(manual)).toEqual({ kcal: 150, protein: 5, fat: 4, carbs: 20 });
  });

  it('returns zeros for an item without any numbers source', () => {
    expect(itemMacros(item({ product: null }))).toEqual({ kcal: 0, protein: 0, fat: 0, carbs: 0 });
  });
});

describe('mealMacros / dayBalance', () => {
  it('sums items inside a meal', () => {
    const totals = mealMacros(meal([item({ grams: 100 }), item({ grams: 50, name: 'Drugi' })]));
    expect(totals.kcal).toBe(300);
  });

  it('computes the day balance against goals', () => {
    const goals = { ...DEFAULT_GOALS, kcal: 2000, protein: 100, fat: 70, carbs: 200 };
    const balance = dayBalance('2027-01-01', [meal([item({ grams: 200 })])], goals);
    expect(balance.totals.kcal).toBe(400);
    expect(balance.remaining.kcal).toBe(1600);
    expect(balance.progress).toBeCloseTo(0.2);
  });

  it('reports negative remaining when the goal is exceeded', () => {
    const balance = dayBalance('2027-01-01', [meal([item({ grams: 1500 })])], { ...DEFAULT_GOALS, kcal: 2000 });
    expect(balance.remaining.kcal).toBe(-1000);
    expect(kcalProgress({ kcal: 3000, protein: 0, fat: 0, carbs: 0 }, DEFAULT_GOALS)).toBeCloseTo(3000 / 2200);
  });

  it('handles a zero kcal goal without dividing by zero', () => {
    expect(kcalProgress({ kcal: 100, protein: 0, fat: 0, carbs: 0 }, { ...DEFAULT_GOALS, kcal: 0 })).toBe(0);
  });
});

describe('kcalRange', () => {
  it('widens the range with lower confidence', () => {
    expect(kcalRange(1000, 'high')).toEqual({ min: 920, max: 1080 });
    expect(kcalRange(1000, 'medium')).toEqual({ min: 850, max: 1150 });
    expect(kcalRange(1000, 'low')).toEqual({ min: 700, max: 1300 });
  });

  it('never goes below zero', () => {
    expect(kcalRange(0, 'low')).toEqual({ min: 0, max: 0 });
    expect(kcalRange(100, 'low').min).toBeGreaterThanOrEqual(0);
  });
});

describe('roundMacros', () => {
  it('rounds kcal to whole numbers and macros to one decimal', () => {
    expect(roundMacros({ kcal: 123.6, protein: 12.34, fat: 5.67, carbs: 8.91 })).toEqual({
      kcal: 124,
      protein: 12.3,
      fat: 5.7,
      carbs: 8.9,
    });
  });
});

describe('dayKey', () => {
  it('formats the local day as YYYY-MM-DD with zero padding', () => {
    expect(dayKey(new Date(2027, 0, 5, 23, 30))).toBe('2027-01-05');
    expect(dayKey(new Date(2027, 11, 31))).toBe('2027-12-31');
  });
});