import { describe, expect, it } from 'vitest';
import {
  FIT_CONTEXT_KEY,
  FIT_PERSONA_KEY,
  FIT_PERSONA_PROMPT,
  MEAL_RECOGNITION_PROMPT,
  buildFitContext,
} from '../src/domain/prompts';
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
  it('demands strict JSON with names, grams and confidence', () => {
    expect(MEAL_RECOGNITION_PROMPT).toContain('{"items":[{"name":"');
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
});