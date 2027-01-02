import { describe, expect, it } from 'vitest';
import {
  FIT_CONTEXT_KEY,
  FIT_PERSONA_KEY,
  FIT_PERSONA_PROMPT,
  MEAL_PLAN_SYSTEM_PROMPT,
  MEAL_RECOGNITION_PROMPT,
  buildFitContext,
  buildMealPlanPrompt,
} from '../src/domain/prompts';
import { MEAL_RECIPES } from '../src/data/mealRecipes';
import { DEFAULT_MEAL_SURVEY, generateLocalMealPlan } from '../src/domain/mealPlan';
import type { BodyProfile, WeightEntry } from '../src/domain/body';
import { DEFAULT_GOALS, type Meal } from '../src/domain/types';

const MEALS: Meal[] = [
  {
    id: 'm1',
    day: '2027-01-01',
    createdAt: 1,
    title: 'Śniadanie',
    items: [
      {
        id: 'i1',
        name: 'Owsianka',
        grams: 200,
        confidence: 'high',
        product: {
          id: 'p1',
          name: 'Owsianka',
          source: 'openfoodfacts',
          per100: { kcal: 100, protein: 4, fat: 3, carbs: 15 },
        },
      },
      { id: 'i2', name: 'Dżem', grams: 30, confidence: 'medium', product: null },
    ],
  },
];

describe('FIT_PERSONA_PROMPT', () => {
  it('forbids diagnoses and invented numbers', () => {
    expect(FIT_PERSONA_PROMPT).toContain('Nie stawiasz diagnoz');
    expect(FIT_PERSONA_PROMPT).toContain('Nie wymyślasz liczb');
    expect(FIT_PERSONA_PROMPT).toContain('kierujesz do lekarza');
  });

  it('points nutrition values at the context block only', () => {
    expect(FIT_PERSONA_PROMPT).toContain('bloku kontekstu');
  });

  it('uses stable instruction keys', () => {
    expect(FIT_PERSONA_KEY).toBe('eve.plugin.fit.persona');
    expect(FIT_CONTEXT_KEY).toBe('eve.plugin.fit.context');
  });
});

describe('MEAL_RECOGNITION_PROMPT', () => {
  it('demands strict JSON with names, grams, confidence, dish and three options', () => {
    expect(MEAL_RECOGNITION_PROMPT).toContain('"dish"');
    expect(MEAL_RECOGNITION_PROMPT).toContain('"items":[{"name":"');
    expect(MEAL_RECOGNITION_PROMPT).toContain('"options"');
    expect(MEAL_RECOGNITION_PROMPT).toContain('"alternatives"');
    expect(MEAL_RECOGNITION_PROMPT).toContain('"question"');
    expect(MEAL_RECOGNITION_PROMPT).toContain('grams');
    expect(MEAL_RECOGNITION_PROMPT).toContain('confidence');
  });

  it('explicitly forbids kcal output from the model', () => {
    expect(MEAL_RECOGNITION_PROMPT).toContain('NIE podawaj kalorii');
  });
});

describe('buildFitContext', () => {
  it('includes goals, today totals and remaining kcal', () => {
    const context = buildFitContext({ day: '2027-01-01', goals: DEFAULT_GOALS, meals: MEALS });
    expect(context).toContain('Cel dnia: 2200 kcal');
    // Owsianka 200 g × 100 kcal/100 g = 200 kcal; dżem has no data.
    expect(context).toContain('Zjedzone dziś: 200 kcal');
    expect(context).toContain('Pozostało do celu: 2000 kcal');
  });

  it('lists meals with items and flags items without product data', () => {
    const context = buildFitContext({ day: '2027-01-01', goals: DEFAULT_GOALS, meals: MEALS });
    expect(context).toContain('Śniadanie');
    expect(context).toContain('Owsianka 200 g');
    expect(context).toContain('Dżem 30 g (brak danych o produkcie)');
  });

  it('mentions an empty day explicitly', () => {
    const context = buildFitContext({ day: '2027-01-02', goals: DEFAULT_GOALS, meals: [] });
    expect(context).toContain('Posiłki dzisiaj: brak.');
  });

  it('includes the active plan and the last workout when provided', () => {
    const context = buildFitContext({
      day: '2027-01-01',
      goals: DEFAULT_GOALS,
      meals: [],
      plan: {
        id: 'p',
        name: 'FBW Start',
        builtIn: true,
        days: [{ id: 'd1', name: 'Trening A', exercises: [] }],
      },
      history: [{ id: 'w1', date: '2026-12-30', dayName: 'Trening B', startedAt: 1, sets: [] }],
    });
    expect(context).toContain('Plan treningowy: FBW Start');
    expect(context).toContain('Ostatni trening: 2026-12-30 (Trening B)');
  });

  it('shows the uncertainty range for the day total', () => {
    const context = buildFitContext({ day: '2027-01-01', goals: DEFAULT_GOALS, meals: MEALS });
    expect(context).toContain('niepewności');
    expect(context).toMatch(/170–230 kcal/);
  });

  it('includes the meal plan for today and its preferences when provided', () => {
    const mealPlan = generateLocalMealPlan(
      { ...DEFAULT_MEAL_SURVEY, diet: 'vegan', avoid: ['gluten'], notes: 'bez szpinaku' },
      DEFAULT_GOALS,
      MEAL_RECIPES,
      new Date(2027, 0, 1, 8, 0, 0).getTime(),
    );
    const friday = mealPlan.days[4]!; // 2027-01-01 is a Friday (weekday 4)
    const context = buildFitContext({ day: '2027-01-01', goals: DEFAULT_GOALS, meals: [], mealPlan });
    expect(context).toContain('Plan żywieniowy: cel utrzymanie masy, dieta wegańska');
    expect(context).toContain('unika: gluten');
    expect(context).toContain('Uwagi do planu: bez szpinaku.');
    expect(context).toContain('Zaplanowane posiłki na dziś:');
    expect(context).toContain(friday.meals[0]!.title);
  });

  it('includes the body profile, calculator results and weight trend', () => {
    const bodyProfile: BodyProfile = {
      sex: 'female',
      age: 30,
      heightCm: 165,
      weightKg: 62,
      activity: 'light',
      goal: 'lose',
    };
    const weightLog: WeightEntry[] = [
      { id: 'a', day: '2027-01-01', weightKg: 63.5, createdAt: 1 },
      { id: 'b', day: '2027-01-20', weightKg: 62, createdAt: 2 },
    ];
    const context = buildFitContext({ day: '2027-01-20', goals: DEFAULT_GOALS, meals: [], bodyProfile, weightLog });
    expect(context).toContain('Profil ciała: kobieta, 30 lat, wzrost 165 cm, masa 62 kg');
    expect(context).toContain('BMI 22.8 (prawidłowa masa)');
    expect(context).toContain('TDEE');
    expect(context).toContain('cel kaloryczny');
    expect(context).toContain('Ostatnie ważenie: 62 kg (2027-01-20)');
    expect(context).toContain('zmiana z ostatnich 30 dni: -1.5 kg');
  });
});

describe('meal plan prompt', () => {
  it('keeps the persona safe and demands strict JSON', () => {
    expect(MEAL_PLAN_SYSTEM_PROMPT).toContain('Nie stawiasz diagnoz');
    expect(MEAL_PLAN_SYSTEM_PROMPT).toContain('WYŁĄCZNIE recipeId');
    expect(MEAL_PLAN_SYSTEM_PROMPT).toContain('JSON');
  });

  it('lists only recipes allowed by the survey and includes the meal pattern', () => {
    const answers = { ...DEFAULT_MEAL_SURVEY, diet: 'vegan' as const, avoid: ['nuts' as const], mealsPerDay: 5 as const };
    const prompt = buildMealPlanPrompt(answers, DEFAULT_GOALS, MEAL_RECIPES);
    expect(prompt).toContain('wzór slotów: breakfast, snack, lunch, snack, dinner');
    expect(prompt).toContain('b-tofu-scramble');
    expect(prompt).not.toContain('b-jajecznica');
    expect(prompt).not.toContain('s-jablko-orzech');
    expect(prompt).toContain('"days"');
    expect(prompt).toContain('dokładnie 7 dni');
    expect(prompt).toContain('dokładnie 5 posiłków');
  });

  it('adds body profile metrics when the profile is saved', () => {
    const prompt = buildMealPlanPrompt(DEFAULT_MEAL_SURVEY, DEFAULT_GOALS, MEAL_RECIPES, {
      sex: 'male',
      age: 30,
      heightCm: 180,
      weightKg: 80,
      activity: 'moderate',
      goal: 'maintain',
    });
    expect(prompt).toContain('Profil ciała: mężczyzna, 30 lat, 180 cm, 80 kg, BMI 24.7 (prawidłowa masa)');
    expect(prompt).toContain('TDEE ok. 2759 kcal');
  });
});