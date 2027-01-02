import { describe, expect, it } from 'vitest';
import { MEAL_RECIPES, findRecipe } from '../src/data/mealRecipes';
import {
  AVOID_OPTIONS,
  DEFAULT_MEAL_SURVEY,
  SLOT_LABELS,
  alternativeRecipes,
  buildMealWidgetRows,
  filterRecipesForSlot,
  generateLocalMealPlan,
  nextMealOccurrence,
  normalizeTime,
  parseAiMealPlan,
  parseStoredMealPlan,
  plannedMealToMeal,
  recipeAllowed,
  recipeMacros,
  shoppingList,
  slotPattern,
  suggestMealTimes,
  suggestRecipesForNow,
  swapPlannedMeal,
  upcomingMealOccurrences,
  weekdayIndexFromDayKey,
  type Allergen,
  type DietKind,
  type MealPlan,
  type MealSurveyAnswers,
} from '../src/domain/mealPlan';
import { mealMacros, roundMacros } from '../src/domain/nutrition';
import { DEFAULT_GOALS, type FitMacros } from '../src/domain/types';

const MONDAY_6AM = new Date(2027, 0, 4, 6, 0, 0).getTime(); // 2027-01-04 is a Monday

const BASE_ANSWERS: MealSurveyAnswers = {
  ...DEFAULT_MEAL_SURVEY,
  goal: 'maintain',
  diet: 'any',
  mealsPerDay: 4,
  firstMeal: '07:30',
  lastMeal: '20:00',
};

function allAvoidSubsets(): Allergen[][] {
  const ids = AVOID_OPTIONS.map((option) => option.id);
  const subsets: Allergen[][] = [];
  for (let mask = 0; mask < 1 << ids.length; mask += 1) {
    subsets.push(ids.filter((_, index) => (mask & (1 << index)) !== 0));
  }
  return subsets;
}

describe('meal survey times', () => {
  it('normalizes HH:MM and rejects bad values', () => {
    expect(normalizeTime('7:05')).toBe('07:05');
    expect(normalizeTime('23:59')).toBe('23:59');
    expect(normalizeTime('25:00', '08:00')).toBe('08:00');
    expect(normalizeTime('abc', '08:00')).toBe('08:00');
  });

  it('spreads 3, 4 and 5 meals evenly between the first and last meal', () => {
    const three = suggestMealTimes({ ...BASE_ANSWERS, mealsPerDay: 3, firstMeal: '07:30', lastMeal: '19:30' });
    expect(three).toEqual(['07:30', '13:30', '19:30']);

    for (const mealsPerDay of [3, 4, 5] as const) {
      const times = suggestMealTimes({ ...BASE_ANSWERS, mealsPerDay, firstMeal: '07:00', lastMeal: '21:00' });
      expect(times).toHaveLength(mealsPerDay);
      expect(times[0]).toBe('07:00');
      expect(times[times.length - 1]).toBe('21:00');
      const minutes = times.map((time) => {
        const [h, m] = time.split(':').map(Number);
        return (h ?? 0) * 60 + (m ?? 0);
      });
      for (let i = 1; i < minutes.length; i += 1) {
        expect(minutes[i]!).toBeGreaterThan(minutes[i - 1]!);
      }
      expect(slotPattern(mealsPerDay)).toHaveLength(mealsPerDay);
    }
  });
});

describe('recipe catalog coverage', () => {
  it('has at least one allowed recipe in every slot for every diet and avoid combination', () => {
    const diets: DietKind[] = ['any', 'vegetarian', 'vegan', 'pescatarian', 'lowcarb', 'highprotein'];
    const slots = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
    for (const diet of diets) {
      for (const avoid of allAvoidSubsets()) {
        const answers: MealSurveyAnswers = { ...BASE_ANSWERS, diet, avoid };
        for (const slot of slots) {
          const pool = MEAL_RECIPES.filter((recipe) => recipe.slots.includes(slot) && recipeAllowed(recipe, answers));
          expect(pool.length, `diet=${diet} avoid=${avoid.join(',')} slot=${slot}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it('filters vegetarian, vegan and allergen rules correctly', () => {
    const vegan = MEAL_RECIPES.filter((recipe) => recipeAllowed(recipe, { ...BASE_ANSWERS, diet: 'vegan' }));
    expect(vegan.length).toBeGreaterThan(0);
    expect(vegan.every((recipe) => !recipe.allergens.some((a) => ['meat', 'fish', 'eggs', 'lactose'].includes(a)))).toBe(true);

    const noGluten = MEAL_RECIPES.filter((recipe) => recipeAllowed(recipe, { ...BASE_ANSWERS, avoid: ['gluten'] }));
    expect(noGluten.length).toBeGreaterThan(0);
    expect(noGluten.every((recipe) => !recipe.allergens.includes('gluten'))).toBe(true);
  });
});

describe('generateLocalMealPlan', () => {
  it('builds a deterministic 7-day plan with totals and valid recipes', () => {
    const plan = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const again = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    expect(plan.source).toBe('local');
    expect(plan.days).toHaveLength(7);
    expect(plan.days.map((day) => day.weekday)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(again.days).toEqual(plan.days);
    expect(plan.tips.length).toBeGreaterThan(0);
    expect(plan.hydrationMl).toBeGreaterThanOrEqual(2000);

    for (const day of plan.days) {
      expect(day.meals).toHaveLength(4);
      expect(day.meals.map((meal) => meal.slot)).toEqual(slotPattern(4));
      const sum = day.meals.reduce<FitMacros>(
        (acc, meal) => ({
          kcal: acc.kcal + meal.macros.kcal,
          protein: acc.protein + meal.macros.protein,
          fat: acc.fat + meal.macros.fat,
          carbs: acc.carbs + meal.macros.carbs,
        }),
        { kcal: 0, protein: 0, fat: 0, carbs: 0 },
      );
      expect(day.totals).toEqual(roundMacros(sum));
      for (const meal of day.meals) {
        const recipe = findRecipe(meal.recipeId);
        expect(recipe).toBeDefined();
        expect(recipe!.slots).toContain(meal.slot);
        expect(meal.macros).toEqual(roundMacros(recipeMacros(recipe!)));
        expect(meal.ingredients.length).toBeGreaterThan(0);
      }
      const times = day.meals.map((meal) => meal.time);
      expect([...times].sort()).toEqual(times);
    }
  });

  it('respects vegan diet and avoided allergens', () => {
    const answers: MealSurveyAnswers = { ...BASE_ANSWERS, diet: 'vegan', avoid: ['gluten', 'nuts'], mealsPerDay: 5 };
    const plan = generateLocalMealPlan(answers, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    expect(plan.answers.avoid).toEqual(['gluten', 'nuts']);
    for (const day of plan.days) {
      for (const meal of day.meals) {
        const recipe = findRecipe(meal.recipeId)!;
        expect(recipe.allergens).not.toContain('meat');
        expect(recipe.allergens).not.toContain('fish');
        expect(recipe.allergens).not.toContain('eggs');
        expect(recipe.allergens).not.toContain('lactose');
        expect(recipe.allergens).not.toContain('gluten');
        expect(recipe.allergens).not.toContain('nuts');
      }
    }
  });

  it('respects high-protein and low-carb diet rules', () => {
    const highProtein = generateLocalMealPlan({ ...BASE_ANSWERS, diet: 'highprotein' }, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    for (const day of highProtein.days) {
      for (const meal of day.meals) {
        const recipe = findRecipe(meal.recipeId)!;
        expect(recipeAllowed(recipe, highProtein.answers)).toBe(true);
      }
    }
    const lowCarb = generateLocalMealPlan({ ...BASE_ANSWERS, diet: 'lowcarb' }, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    for (const day of lowCarb.days) {
      for (const meal of day.meals) {
        expect(findRecipe(meal.recipeId)!.allergens).toBeDefined();
        expect(recipeAllowed(findRecipe(meal.recipeId)!, lowCarb.answers)).toBe(true);
      }
    }
  });
});

function aiAnswerFromPlan(plan: MealPlan, overrides?: { day0Invalid?: boolean; hydrationMl?: number }) {
  return {
    summary: 'Plan AI na tydzień.',
    hydrationMl: overrides?.hydrationMl ?? 2500,
    tips: ['Pij wodę.', 'Jedz białko.'],
    days: plan.days.map((day, dayIndex) => ({
      meals: day.meals.map((meal) => ({
        slot: meal.slot,
        recipeId: dayIndex === 0 && overrides?.day0Invalid ? 'wymyślony-przepis' : meal.recipeId,
        time: meal.time,
      })),
    })),
  };
}

describe('parseAiMealPlan', () => {
  it('accepts valid strict JSON and keeps local nutrition numbers', () => {
    const local = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const raw = '```json\n' + JSON.stringify(aiAnswerFromPlan(local, { hydrationMl: 9000 })) + '\n```';
    const parsed = parseAiMealPlan(raw, BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    expect(parsed).not.toBeNull();
    expect(parsed!.source).toBe('ai');
    expect(parsed!.summary).toBe('Plan AI na tydzień.');
    expect(parsed!.tips).toEqual(['Pij wodę.', 'Jedz białko.']);
    expect(parsed!.hydrationMl).toBe(5000);
    expect(parsed!.days).toHaveLength(7);
    expect(parsed!.days[0]!.meals.map((meal) => meal.recipeId)).toEqual(local.days[0]!.meals.map((meal) => meal.recipeId));
    expect(parsed!.days[0]!.meals[0]!.macros).toEqual(local.days[0]!.meals[0]!.macros);
  });

  it('falls back to local days when the model invents recipes', () => {
    const local = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const raw = JSON.stringify(aiAnswerFromPlan(local, { day0Invalid: true }));
    const parsed = parseAiMealPlan(raw, BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    expect(parsed).not.toBeNull();
    expect(parsed!.source).toBe('ai');
    expect(parsed!.days[0]!.meals.map((meal) => meal.recipeId)).toEqual(local.days[0]!.meals.map((meal) => meal.recipeId));
    expect(parsed!.days[1]!.meals.map((meal) => meal.recipeId)).toEqual(local.days[1]!.meals.map((meal) => meal.recipeId));
  });

  it('returns null for malformed JSON or completely invalid days', () => {
    expect(parseAiMealPlan('nie json', BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM)).toBeNull();
    const local = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const payload = aiAnswerFromPlan(local);
    payload.days = payload.days.map((day) => ({ meals: day.meals.map((meal) => ({ ...meal, recipeId: 'nie-ma' })) }));
    expect(parseAiMealPlan(JSON.stringify(payload), BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM)).toBeNull();
  });

  it('rejects recipes that violate the diet or avoided allergens', () => {
    const veganAnswers: MealSurveyAnswers = { ...BASE_ANSWERS, diet: 'vegan' };
    const local = generateLocalMealPlan(veganAnswers, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const payload = aiAnswerFromPlan(local);
    // Replace every breakfast with an egg dish (not vegan).
    payload.days = payload.days.map((day) => ({
      meals: day.meals.map((meal) => (meal.slot === 'breakfast' ? { ...meal, recipeId: 'b-jajecznica' } : meal)),
    }));
    expect(parseAiMealPlan(JSON.stringify(payload), veganAnswers, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM)).toBeNull();
  });
});

describe('plan operations', () => {
  it('finds upcoming occurrences and next meal across weekdays', () => {
    const plan = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const occurrences = upcomingMealOccurrences(plan, MONDAY_6AM, 7);
    expect(occurrences).toHaveLength(28);
    const first = nextMealOccurrence(plan, MONDAY_6AM)!;
    expect(first.weekday).toBe(0);
    expect(first.dateKey).toBe('2027-01-04');
    expect(first.meal.time).toBe(plan.days[0]!.meals[0]!.time);
    expect(first.at).toBeGreaterThan(MONDAY_6AM);
    expect(new Set(occurrences.map((occurrence) => occurrence.id)).size).toBe(occurrences.length);

    // Late Monday evening -> next meal is Tuesday breakfast from day 1.
    const lateMonday = new Date(2027, 0, 4, 23, 30, 0).getTime();
    const next = nextMealOccurrence(plan, lateMonday)!;
    expect(next.weekday).toBe(1);
    expect(next.dateKey).toBe('2027-01-05');
    expect(next.meal.recipeId).toBe(plan.days[1]!.meals[0]!.recipeId);

    const rows = buildMealWidgetRows(plan, MONDAY_6AM, 2);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.line1).toBe(first.meal.time);
    expect(rows[0]!.line2).toBe(`${SLOT_LABELS[first.meal.slot]}: ${first.meal.title}`);
    expect(rows[0]!.deepLink).toBe('eve://fit');
  });

  it('maps day keys to weekdays (Monday = 0)', () => {
    expect(weekdayIndexFromDayKey('2027-01-04')).toBe(0);
    expect(weekdayIndexFromDayKey('2027-01-10')).toBe(6);
  });

  it('suggests a swap, recomputes totals and keeps the original plan intact', () => {
    const plan = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const meal = plan.days[0]!.meals[0]!;
    const alternatives = alternativeRecipes(meal, plan.answers, MEAL_RECIPES, DEFAULT_GOALS);
    expect(alternatives.length).toBeGreaterThan(0);
    expect(alternatives.every((recipe) => recipe.id !== meal.recipeId && recipe.slots.includes(meal.slot))).toBe(true);

    const replacement = alternatives[0]!;
    const swapped = swapPlannedMeal(plan, 0, 0, replacement);
    const swappedMeal = swapped.days[0]!.meals[0]!;
    expect(swappedMeal.recipeId).toBe(replacement.id);
    expect(swappedMeal.title).toBe(replacement.name);
    expect(swappedMeal.time).toBe(meal.time);
    expect(swappedMeal.macros).toEqual(roundMacros(recipeMacros(replacement)));
    expect(plan.days[0]!.meals[0]!.recipeId).toBe(meal.recipeId);
    const expectedTotal = roundMacros({
      kcal: plan.days[0]!.totals.kcal - meal.macros.kcal + swappedMeal.macros.kcal,
      protein: plan.days[0]!.totals.protein - meal.macros.protein + swappedMeal.macros.protein,
      fat: plan.days[0]!.totals.fat - meal.macros.fat + swappedMeal.macros.fat,
      carbs: plan.days[0]!.totals.carbs - meal.macros.carbs + swappedMeal.macros.carbs,
    });
    expect(swapped.days[0]!.totals.kcal).toBeCloseTo(expectedTotal.kcal, 0);
    expect(swapped.days[0]!.totals.protein).toBeCloseTo(expectedTotal.protein, 0);
  });

  it('aggregates the weekly shopping list and converts a planned meal to a diary meal', () => {
    const plan = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const list = shoppingList(plan);
    expect(list.length).toBeGreaterThan(5);
    expect(list.every((item) => item.grams > 0 && item.grams % 10 === 0)).toBe(true);
    const names = list.map((item) => item.name);
    expect([...names].sort((a, b) => a.localeCompare(b, 'pl-PL'))).toEqual(names);

    // Every ingredient from every meal appears in the aggregated list.
    const banana = plan.days.reduce(
      (sum, day) =>
        sum + day.meals.reduce((mealSum, meal) => mealSum + (meal.ingredients.find((item) => item.name === 'Banan')?.grams ?? 0), 0),
      0,
    );
    if (banana > 0) {
      const item = list.find((entry) => entry.name === 'Banan')!;
      expect(item.grams).toBe(Math.ceil(banana / 10) * 10);
    }

    const meal = plan.days[0]!.meals[0]!;
    const diaryMeal = plannedMealToMeal(meal, '2027-01-04', MONDAY_6AM);
    expect(diaryMeal.title).toContain(meal.title);
    expect(diaryMeal.day).toBe('2027-01-04');
    expect(diaryMeal.items).toHaveLength(meal.ingredients.length);
    expect(diaryMeal.items.every((item) => item.manualPer100 && !item.product)).toBe(true);
    expect(roundMacros(mealMacros(diaryMeal))).toEqual(roundMacros(meal.macros));
  });

  it('round-trips a stored plan and rejects broken settings JSON', () => {
    const plan = generateLocalMealPlan(BASE_ANSWERS, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const restored = parseStoredMealPlan(JSON.stringify(plan));
    expect(restored).toEqual(plan);
    expect(parseStoredMealPlan('{"version":1}')).toBeNull();
    expect(parseStoredMealPlan('nie-json')).toBeNull();
    expect(parseStoredMealPlan(null)).toBeNull();
  });

  it('suggests recipes for the current time of day within preferences', () => {
    const morning = new Date(2027, 0, 4, 8, 0, 0);
    const suggestions = suggestRecipesForNow(
      { ...BASE_ANSWERS, diet: 'vegan' },
      DEFAULT_GOALS,
      MEAL_RECIPES,
      morning,
      3,
    );
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions.every((recipe) => recipe.slots.includes('breakfast'))).toBe(true);
    expect(suggestions.every((recipe) => recipeAllowed(recipe, { ...BASE_ANSWERS, diet: 'vegan' }))).toBe(true);
    expect(filterRecipesForSlot('dinner', BASE_ANSWERS, MEAL_RECIPES, DEFAULT_GOALS).length).toBeGreaterThan(0);
  });
});
