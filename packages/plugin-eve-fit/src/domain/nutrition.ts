/**
 * Nutrition math for EVE Fit — pure functions only.
 *
 * Rule of the plugin: the model NEVER provides kcal/macros. It only recognizes
 * names and estimated grams; all numbers come from a product database entry
 * (per 100 g) or from explicit manual values. Uncertainty is shown as ranges.
 */
import { ZERO_MACROS, type DayBalance, type FitGoals, type FitMacros, type Meal, type MealItem } from './types';

/** Macros of `grams` of a product with known per-100 g values. */
export function macrosForGrams(per100: FitMacros, grams: number): FitMacros {
  const factor = Math.max(0, grams) / 100;
  return {
    kcal: per100.kcal * factor,
    protein: per100.protein * factor,
    fat: per100.fat * factor,
    carbs: per100.carbs * factor,
  };
}

/** Per-100 g values actually used for an item: matched product first, then manual. */
export function itemPer100(item: MealItem): FitMacros | null {
  if (item.product) return item.product.per100;
  if (item.manualPer100) return item.manualPer100;
  return null;
}

/** Macros of one meal item (0 when it has no numbers source — shown as "no data"). */
export function itemMacros(item: MealItem): FitMacros {
  const per100 = itemPer100(item);
  return per100 ? macrosForGrams(per100, item.grams) : ZERO_MACROS;
}

export function sumMacros(list: FitMacros[]): FitMacros {
  return list.reduce<FitMacros>(
    (acc, m) => ({
      kcal: acc.kcal + m.kcal,
      protein: acc.protein + m.protein,
      fat: acc.fat + m.fat,
      carbs: acc.carbs + m.carbs,
    }),
    { ...ZERO_MACROS },
  );
}

export function mealMacros(meal: Meal): FitMacros {
  return sumMacros(meal.items.map(itemMacros));
}

/** Totals of all meals of one day. */
export function dayTotals(meals: Meal[]): FitMacros {
  return sumMacros(meals.map(mealMacros));
}

/** Remaining = goals minus totals (negative when over the goal). */
export function remainingMacros(totals: FitMacros, goals: FitGoals): FitMacros {
  return {
    kcal: goals.kcal - totals.kcal,
    protein: goals.protein - totals.protein,
    fat: goals.fat - totals.fat,
    carbs: goals.carbs - totals.carbs,
  };
}

/** kcal progress toward the goal in 0..1 (values above 1 mean the goal is exceeded). */
export function kcalProgress(totals: FitMacros, goals: FitGoals): number {
  if (goals.kcal <= 0) return 0;
  return Math.max(0, totals.kcal / goals.kcal);
}

export function dayBalance(day: string, meals: Meal[], goals: FitGoals): DayBalance {
  const totals = dayTotals(meals);
  return {
    day,
    totals,
    goals,
    remaining: remainingMacros(totals, goals),
    progress: kcalProgress(totals, goals),
  };
}

/**
 * Uncertainty range around a kcal value, driven by recognition confidence:
 * low ±30%, medium ±15%, high ±8%. The ranges are informational — they tell
 * the user how much the estimate may move, not that the numbers are exact.
 */
export function kcalRange(kcal: number, confidence: 'low' | 'medium' | 'high'): { min: number; max: number } {
  const factor = confidence === 'low' ? 0.3 : confidence === 'medium' ? 0.15 : 0.08;
  const spread = Math.abs(kcal) * factor;
  return { min: Math.max(0, kcal - spread), max: kcal + spread };
}

/** Rounds for display: whole kcal, one decimal for grams-scale macros. */
export function roundMacros(m: FitMacros): FitMacros {
  return {
    kcal: Math.round(m.kcal),
    protein: Math.round(m.protein * 10) / 10,
    fat: Math.round(m.fat * 10) / 10,
    carbs: Math.round(m.carbs * 10) / 10,
  };
}

/** Local day key (YYYY-MM-DD) for a timestamp. */
export function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}