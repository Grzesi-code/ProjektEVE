import { describe, expect, it } from 'vitest';
import { MEAL_RECIPES } from '../src/data/mealRecipes';
import { builtInPlans } from '../src/data/seedPlans';
import {
  COACH_SYSTEM_PROMPT,
  buildCoachPrompt,
  buildCoachWeeklyReview,
  buildCoachWidgetRows,
  coachDashboardNextMeal,
  coachMealToMeal,
  coachReminderOccurrences,
  estimateWeeklyWeightTrend,
  generateLocalCoachPlan,
  markCoachMealDone,
  nextCoachAction,
  nextCoachMeal,
  parseAiCoachPlan,
  parseStoredCoachPlan,
  suggestAdaptiveGoals,
  workoutStreak,
  type CoachInput,
  type CoachPlan,
} from '../src/domain/coach';
import { buildFitDashboard, buildProgressNotification } from '../src/domain/fitWidget';
import { dayBalance, dayKey, mealMacros, roundMacros } from '../src/domain/nutrition';
import {
  DEFAULT_MEAL_SURVEY,
  filterRecipesForSlot,
  recipeMacros,
  type MealSurveyAnswers,
} from '../src/domain/mealPlan';
import { buildFitContext } from '../src/domain/prompts';
import { DEFAULT_GOALS, type Meal } from '../src/domain/types';

const NOW = new Date(2027, 0, 4, 6, 0, 0).getTime();
const DAY = dayKey(new Date(NOW));

const SURVEY: MealSurveyAnswers = {
  ...DEFAULT_MEAL_SURVEY,
  goal: 'maintain',
  diet: 'any',
  mealsPerDay: 3,
  firstMeal: '07:30',
  lastMeal: '19:00',
};

const PLANS = builtInPlans();

function baseInput(overrides: Partial<CoachInput> = {}): CoachInput {
  return {
    day: DAY,
    now: NOW,
    goals: DEFAULT_GOALS,
    survey: SURVEY,
    meals: [],
    waterMl: 0,
    bodyProfile: null,
    weightLog: [],
    plans: PLANS,
    history: [],
    checkIn: null,
    ...overrides,
  };
}

function sampleMeal(): Meal {
  return {
    id: 'm1',
    day: DAY,
    createdAt: NOW,
    title: 'Owsianka',
    items: [
      {
        id: 'i1',
        name: 'Owsianka',
        grams: 200,
        confidence: 'high',
        product: null,
        manualPer100: { kcal: 100, protein: 5, fat: 2, carbs: 18 },
      },
    ],
  };
}

describe('EVE Coach local planner', () => {
  it('builds a complete local plan for the rest of the day', () => {
    const plan = generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW);
    expect(plan.version).toBe(1);
    expect(plan.day).toBe(DAY);
    expect(plan.source).toBe('local');
    expect(plan.focus.length).toBeGreaterThan(0);
    expect(plan.hydrationMl).toBeGreaterThanOrEqual(1500);
    expect(plan.hydrationMl).toBeLessThanOrEqual(4500);
    expect(plan.meals.length).toBeLessThanOrEqual(5);
    for (const meal of plan.meals) {
      expect(meal.portion).toBeGreaterThanOrEqual(0.5);
      expect(meal.portion).toBeLessThanOrEqual(2);
      expect(meal.macros.kcal).toBeGreaterThan(0);
      expect(meal.ingredients.length).toBeGreaterThan(0);
    }
    if (plan.training.kind === 'plan') {
      const training = plan.training;
      const planRow = PLANS.find((p) => p.id === training.planId);
      expect(planRow).toBeTruthy();
      expect(planRow!.days.some((d) => d.id === training.dayId)).toBe(true);
    } else {
      expect(plan.training.activity.length).toBeGreaterThan(0);
    }
  });

  it('skips meals after the day is already eaten and respects allergens', () => {
    const eaten = baseInput({ meals: [sampleMeal(), sampleMeal(), sampleMeal()] });
    const plan = generateLocalCoachPlan(eaten, MEAL_RECIPES, PLANS, NOW);
    expect(plan.meals.length).toBeLessThanOrEqual(1);

    const vegan = baseInput({ survey: { ...SURVEY, diet: 'vegan', avoid: ['nuts'] } });
    const veganPlan = generateLocalCoachPlan(vegan, MEAL_RECIPES, PLANS, NOW);
    for (const meal of veganPlan.meals) {
      const recipe = MEAL_RECIPES.find((item) => item.id === meal.recipeId)!;
      expect(recipe.allergens).not.toContain('meat');
      expect(recipe.allergens).not.toContain('fish');
      expect(recipe.allergens).not.toContain('eggs');
      expect(recipe.allergens).not.toContain('lactose');
      expect(recipe.allergens).not.toContain('nuts');
    }
  });

  it('does not schedule reminders in the past and keeps rest after a workout today', () => {
    const later = new Date(2027, 0, 4, 15, 30, 0).getTime();
    const input = baseInput({
      now: later,
      history: [
        {
          id: 'w1',
          planId: 'plan-fbw-start',
          dayName: 'Trening A',
          date: DAY,
          startedAt: later - 3600_000,
          finishedAt: later - 600_000,
          sets: [],
        },
      ],
    });
    const plan = generateLocalCoachPlan(input, MEAL_RECIPES, PLANS, later);
    expect(plan.training.kind).toBe('rest');
    for (const reminder of plan.reminders) {
      const [h, m] = reminder.time.split(':').map(Number);
      expect((h ?? 0) * 60 + (m ?? 0)).toBeGreaterThan(15 * 60 + 30);
    }
  });
});

describe('EVE Coach prompt and AI parsing', () => {
  it('builds a prompt with the catalog, check-in and JSON schema', () => {
    const prompt = buildCoachPrompt(
      baseInput({ checkIn: { energy: 'low', timeMin: 15, note: 'boli kolano' }, waterMl: 500 }),
      MEAL_RECIPES,
      PLANS,
    );
    expect(COACH_SYSTEM_PROMPT).toContain('JSON');
    expect(prompt).toContain('boli kolano');
    expect(prompt).toContain('15 min');
    expect(prompt).toContain('recipeId');
    expect(prompt).toContain(MEAL_RECIPES[0]!.id);
    expect(prompt).toContain(PLANS[0]!.id);
  });

  it('accepts a valid AI answer and computes macros locally from the recipe', () => {
    const recipe = filterRecipesForSlot('lunch', SURVEY, MEAL_RECIPES, DEFAULT_GOALS)[0]!;
    const raw = JSON.stringify({
      focus: 'Lekki dzień',
      rationale: 'Utrzymanie celu.',
      hydrationMl: 2600,
      meals: [{ slot: 'lunch', time: '13:00', recipeId: recipe.id, portion: 1.5, reason: 'Białko' }],
      training: { kind: 'rest', activity: 'Spacer 20 min', time: '17:00', note: 'Regeneracja' },
      reminders: [{ time: '12:50', title: 'Obiad', body: 'Za chwilę lunch.' }],
    });
    const input = baseInput();
    const plan = parseAiCoachPlan(raw, input, MEAL_RECIPES, PLANS, NOW);
    expect(plan).not.toBeNull();
    expect(plan!.source).toBe('ai');
    expect(plan!.focus).toBe('Lekki dzień');
    expect(plan!.hydrationMl).toBe(2600);
    expect(plan!.meals).toHaveLength(1);
    expect(plan!.meals[0]!.portion).toBe(1.5);
    const expected = roundMacros(recipeMacros(recipe));
    expect(plan!.meals[0]!.macros.kcal).toBeCloseTo(expected.kcal * 1.5, 0);
    expect(plan!.training).toMatchObject({ kind: 'rest', activity: 'Spacer 20 min' });
    expect(plan!.reminders).toHaveLength(1);
  });

  it('rejects unknown recipes and clamps portions to the allowed range', () => {
    const recipe = filterRecipesForSlot('breakfast', SURVEY, MEAL_RECIPES, DEFAULT_GOALS)[0]!;
    const raw = JSON.stringify({
      focus: 'Test',
      meals: [
        { slot: 'breakfast', time: '08:00', recipeId: 'nie-ma-takiego', portion: 1 },
        { slot: 'breakfast', time: '09:00', recipeId: recipe.id, portion: 99 },
      ],
      training: { kind: 'plan', planId: 'brak', dayId: 'brak' },
      reminders: [{ time: '00:01', title: 'Przeszłość', body: 'Nie powinno być.' }],
    });
    const plan = parseAiCoachPlan(raw, baseInput(), MEAL_RECIPES, PLANS, NOW);
    expect(plan).not.toBeNull();
    expect(plan!.meals).toHaveLength(1);
    expect(plan!.meals[0]!.recipeId).toBe(recipe.id);
    expect(plan!.meals[0]!.portion).toBe(2);
    const training = plan!.training;
    if (training.kind === 'plan') {
      expect(PLANS.some((p) => p.id === training.planId)).toBe(true);
    }
    expect(plan!.reminders.every((r) => {
      const [h, m] = r.time.split(':').map(Number);
      return (h ?? 0) * 60 + (m ?? 0) > 6 * 60;
    })).toBe(true);
  });

  it('returns null for non-JSON answers and validates stored plans', () => {
    expect(parseAiCoachPlan('Brak planu, przykro mi.', baseInput(), MEAL_RECIPES, PLANS, NOW)).toBeNull();
    expect(parseStoredCoachPlan('{')).toBeNull();
    expect(parseStoredCoachPlan(JSON.stringify({ version: 2, day: DAY, meals: [], reminders: [] }))).toBeNull();
    const plan = generateLocalCoachPlan(baseInput({ checkIn: { energy: 'high', timeMin: 45 } }), MEAL_RECIPES, PLANS, NOW);
    const parsed = parseStoredCoachPlan(JSON.stringify(plan));
    expect(parsed).not.toBeNull();
    expect(parsed!.day).toBe(plan.day);
    expect(parsed!.meals).toHaveLength(plan.meals.length);
    expect(parsed!.checkIn).toEqual({ energy: 'high', timeMin: 45 });
  });
});

describe('EVE Coach plan operations and widget', () => {
  it('logs a planned meal once and marks it done', () => {
    const plan: CoachPlan = generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW);
    const meal = plan.meals[0]!;
    const diary = coachMealToMeal(meal, DAY, NOW);
    expect(diary.items.map((item) => item.grams)).toEqual(meal.ingredients.map((ingredient) => ingredient.grams));
    expect(roundMacros(mealMacros(diary)).kcal).toBeCloseTo(Math.round(meal.macros.kcal), 0);

    const next = markCoachMealDone(plan, meal.id);
    expect(next.meals.find((item) => item.id === meal.id)!.done).toBe(true);
    expect(markCoachMealDone(next, meal.id)).toEqual(next);
    expect(next.meals.filter((item) => item.id !== meal.id).every((item) => !item.done)).toBe(true);
  });

  it('picks the next upcoming meal and skips done or past ones', () => {
    const plan: CoachPlan = {
      ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW),
      meals: [
        { ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW).meals[0]!, id: 'a', time: '08:00', done: false },
        { ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW).meals[0]!, id: 'b', time: '12:00', done: true },
        { ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW).meals[0]!, id: 'c', time: '18:00', done: false },
      ],
      training: { kind: 'rest', activity: 'Spacer', time: '16:00' },
      reminders: [
        { id: 'r1', time: '10:00', title: 'Woda', body: 'Wypij szklankę.' },
        { id: 'r2', time: '17:00', title: 'Spacer', body: 'Idź na spacer.' },
      ],
    };
    expect(nextCoachMeal(plan, NOW)!.id).toBe('a');
    expect(nextCoachMeal(plan, new Date(2027, 0, 4, 9, 0, 0).getTime())!.id).toBe('c');
    expect(nextCoachMeal(plan, new Date(2027, 0, 4, 20, 0, 0).getTime())).toBeNull();
    expect(nextCoachMeal(plan, NOW + 24 * 3600_000)).toBeNull();
    const rows = buildCoachWidgetRows(plan, NOW, 2);
    expect(rows).toHaveLength(2);
    expect(rows[0]!.line1).toBe('08:00');
    expect(rows[0]!.deepLink).toBe('eve://fit');
    const next = coachDashboardNextMeal(plan, NOW);
    expect(next?.time).toBe('08:00');
    expect(next?.title.length).toBeGreaterThan(0);
  });

  it('emits reminder occurrences only when enabled and still in the future', () => {
    const plan: CoachPlan = {
      ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW),
      reminders: [
        { id: 'r1', time: '09:00', title: 'Woda', body: 'Wypij szklankę.' },
        { id: 'r2', time: '05:00', title: 'Przeszłość', body: 'Za późno.' },
      ],
    };
    const enabled = coachReminderOccurrences(plan, NOW);
    expect(enabled).toHaveLength(1);
    expect(enabled[0]!.id).toBe(`coach-${DAY}-r1`);
    expect(enabled[0]!.at).toBe(new Date(2027, 0, 4, 9, 0, 0).getTime());
    expect(coachReminderOccurrences({ ...plan, remindersEnabled: false }, NOW)).toEqual([]);
  });

  it('overrides the dashboard snapshot when the coach plan is active today', () => {
    const plan: CoachPlan = {
      ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW),
      hydrationMl: 3000,
      meals: [
        { ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW).meals[0]!, id: 'a', time: '09:30', title: 'Jajecznica', done: false },
      ],
    };
    const dashboard = buildFitDashboard({
      day: DAY,
      now: NOW,
      meals: [],
      goals: DEFAULT_GOALS,
      plan: null,
      coachPlan: plan,
      waterMl: 500,
      waterGoalMl: 2000,
      weightKg: 80,
    });
    expect(dashboard.subtitle).toBe('trener EVE');
    expect(dashboard.nextMeal).toEqual({ time: '09:30', title: expect.stringContaining('Jajecznica') });
    expect(dashboard.waterGoalMl).toBe(3000);

    const stale = buildFitDashboard({
      day: DAY,
      now: NOW,
      meals: [],
      goals: DEFAULT_GOALS,
      plan: null,
      coachPlan: { ...plan, day: '2027-01-03' },
      waterMl: 500,
      waterGoalMl: 2000,
      weightKg: 80,
    });
    expect(stale.subtitle).toBe('dziennik dnia');
    expect(stale.nextMeal).toBeUndefined();
    expect(stale.waterGoalMl).toBe(2000);
  });

  it('attaches coach category, reminder kinds and action buttons to occurrences', () => {
    const plan: CoachPlan = {
      ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW),
      meals: [{ ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW).meals[0]!, id: 'meal-1', time: '09:00', done: false }],
      reminders: [
        { id: 'r1', time: '08:50', title: 'Śniadanie', body: 'Zaplanowany posiłek.', kind: 'meal', mealId: 'meal-1' },
        { id: 'r2', time: '11:00', title: 'Woda', body: 'Wypij szklankę.', kind: 'water' },
        { id: 'r3', time: '17:30', title: 'Trening', body: 'Trening o 18:00.', kind: 'training' },
      ],
    };
    const occurrences = coachReminderOccurrences(plan, NOW);
    expect(occurrences).toHaveLength(3);
    const meal = occurrences.find((item) => item.id.endsWith('r1'))!;
    expect(meal.category).toBe('coach');
    expect(meal.payload).toBe('meal-1');
    expect(meal.actions.map((action) => action.kind)).toEqual(['custom', 'snooze']);
    expect(meal.actions[0]!.action).toBe('coach-meal-done');
    const water = occurrences.find((item) => item.id.endsWith('r2'))!;
    expect(water.actions.map((action) => action.kind)).toEqual(['water', 'snooze']);
    const training = occurrences.find((item) => item.id.endsWith('r3'))!;
    expect(training.actions.map((action) => action.kind)).toEqual(['snooze']);

    const stored = parseStoredCoachPlan(JSON.stringify(plan));
    expect(stored!.reminders[0]).toMatchObject({ kind: 'meal', mealId: 'meal-1' });
    expect(nextCoachAction(plan, NOW)).toMatchObject({ kind: 'meal', mealId: 'meal-1', time: '09:00' });
    expect(nextCoachAction(plan, new Date(2027, 0, 4, 8, 55, 0).getTime())).toMatchObject({
      kind: 'meal',
      mealId: 'meal-1',
      time: '09:00',
    });
  });

  it('adapts daily goals from the recent weight trend (MacroFactor-style)', () => {
    const profile = {
      sex: 'male' as const,
      age: 30,
      heightCm: 180,
      weightKg: 90,
      activity: 'moderate' as const,
      goal: 'lose' as const,
    };
    const weightLog = [
      { id: 'w1', day: '2026-12-15', weightKg: 90, createdAt: NOW },
      { id: 'w2', day: '2026-12-22', weightKg: 90.2, createdAt: NOW },
      { id: 'w3', day: '2026-12-29', weightKg: 90.4, createdAt: NOW },
      { id: 'w4', day: '2027-01-03', weightKg: 90.6, createdAt: NOW },
    ];
    const trend = estimateWeeklyWeightTrend(weightLog, NOW);
    expect(trend).not.toBeNull();
    expect(trend!).toBeGreaterThan(0);
    expect(estimateWeeklyWeightTrend(weightLog.slice(0, 1), NOW)).toBeNull();
    const suggestion = suggestAdaptiveGoals({ kcal: 2200, protein: 170, fat: 70, carbs: 250 }, profile, weightLog, NOW);
    expect(suggestion).not.toBeNull();
    expect(suggestion!.deltaKcal).toBeLessThan(0);
    expect(suggestion!.deltaKcal).toBeGreaterThanOrEqual(-250);
    expect(suggestion!.goals.kcal).toBe(2200 + suggestion!.deltaKcal);
    expect(suggestAdaptiveGoals({ kcal: 2200, protein: 170, fat: 70, carbs: 250 }, null, weightLog, NOW)).toBeNull();
    const onTarget = suggestAdaptiveGoals(
      { kcal: 2200, protein: 170, fat: 70, carbs: 250 },
      profile,
      [
        { id: 'a', day: '2026-12-20', weightKg: 90.5, createdAt: NOW },
        { id: 'b', day: '2027-01-03', weightKg: 89.5, createdAt: NOW },
      ],
      NOW,
    );
    expect(onTarget).toBeNull();
  });

  it('computes workout streaks and the weekly review', () => {
    const history = [
      { id: '1', planId: 'p', date: '2027-01-02', title: 'A', sets: [] },
      { id: '2', planId: 'p', date: '2027-01-03', title: 'B', sets: [] },
      { id: '3', planId: 'p', date: '2027-01-04', title: 'C', sets: [] },
    ] as unknown as CoachInput['history'];
    expect(workoutStreak(history, NOW)).toBe(3);
    const review = buildCoachWeeklyReview(history, [], NOW);
    expect(review.workouts7d).toBe(3);
    expect(review.activeDays7d).toBe(3);
    expect(review.trainingStreak).toBe(3);
    expect(review.weightDeltaKg).toBeNull();
    expect(review.summary.length).toBeGreaterThan(0);
  });

  it('drops the planned session on low energy or zero training time', () => {
    const low = generateLocalCoachPlan(baseInput({ checkIn: { energy: 'low', timeMin: 30 } }), MEAL_RECIPES, PLANS, NOW);
    expect(low.training.kind).toBe('rest');
    const none = generateLocalCoachPlan(baseInput({ checkIn: { energy: 'high', timeMin: 0 } }), MEAL_RECIPES, PLANS, NOW);
    expect(none.training.kind).toBe('rest');
    const ready = generateLocalCoachPlan(baseInput({ checkIn: { energy: 'high', timeMin: 45 } }), MEAL_RECIPES, PLANS, NOW);
    expect(ready.training.kind).toBe('plan');
  });

  it('builds progress notification content and next action for widgets', () => {
    const plan: CoachPlan = {
      ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW),
      focus: 'Plan spokojny',
      meals: [{ ...generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW).meals[0]!, id: 'm7', time: '09:30', title: 'Owsianka', done: false }],
      training: { kind: 'rest', activity: 'Spacer', time: '16:00' },
      reminders: [],
    };
    const dashboard = buildFitDashboard({
      day: DAY,
      now: NOW,
      meals: [],
      goals: DEFAULT_GOALS,
      plan: null,
      coachPlan: plan,
      waterMl: 500,
      waterGoalMl: 2000,
      weightKg: null,
    });
    expect(dashboard.focus).toBe('Plan spokojny');
    expect(dashboard.nextMealId).toBe('m7');
    expect(dashboard.nextAction).toEqual({ time: '09:30', title: expect.stringContaining('Owsianka') });
    const progress = buildProgressNotification(dashboard);
    expect(progress).not.toBeNull();
    expect(progress!.kcalEaten).toBe(0);
    expect(progress!.waterMl).toBe(500);
    expect(progress!.nextText).toContain('Owsianka');
    expect(buildProgressNotification(null)).toBeNull();
  });

  it('includes the active coach plan in the chat context block', () => {
    const plan = generateLocalCoachPlan(baseInput(), MEAL_RECIPES, PLANS, NOW);
    const context = buildFitContext({
      day: DAY,
      goals: DEFAULT_GOALS,
      meals: [],
      coachPlan: plan,
    });
    expect(context).toContain('Plan trenera EVE na dziś');
    expect(context).toContain(plan.focus);
    const otherDay = buildFitContext({ day: DAY, goals: DEFAULT_GOALS, meals: [], coachPlan: { ...plan, day: '2027-01-03' } });
    expect(otherDay).not.toContain('Plan trenera EVE');
  });
});
