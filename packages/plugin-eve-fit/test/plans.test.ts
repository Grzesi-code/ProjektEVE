import { describe, expect, it } from 'vitest';
import {
  appendSession,
  completedSets,
  completionRatio,
  freshSetLog,
  parseTrainingPlan,
  progressionHints,
  sessionSetCount,
} from '../src/domain/plans';
import { builtInPlans } from '../src/data/seedPlans';
import type { WorkoutSession } from '../src/domain/types';

describe('parseTrainingPlan', () => {
  it('normalizes a valid English-key plan', () => {
    const plan = parseTrainingPlan({
      name: 'FBW',
      description: 'Trzy dni w tygodniu',
      days: [
        {
          name: 'Dzień A',
          exercises: [{ name: 'Przysiad', sets: 3, reps: '8–12', restSec: 120, technique: 'Plecy prosto' }],
        },
      ],
    });
    expect(plan?.name).toBe('FBW');
    expect(plan?.days).toHaveLength(1);
    expect(plan?.days[0]?.exercises[0]).toMatchObject({ name: 'Przysiad', sets: 3, reps: '8–12', restSec: 120 });
  });

  it('accepts Polish key variants (nazwa, serie, powtorzenia, przerwa, dni, cwiczenia)', () => {
    const plan = parseTrainingPlan({
      nazwa: 'Plan z czatu',
      dni: [{ nazwa: 'Poniedziałek', cwiczenia: [{ nazwa: 'Wyciskanie', serie: 4, powtorzenia: '5', przerwa: 180 }] }],
    });
    expect(plan?.name).toBe('Plan z czatu');
    expect(plan?.days[0]?.exercises[0]).toMatchObject({ name: 'Wyciskanie', sets: 4, reps: '5', restSec: 180 });
  });

  it('applies defaults and clamps out-of-range values', () => {
    const plan = parseTrainingPlan({
      name: 'X',
      days: [{ exercises: [{ name: 'Ćwiczenie', sets: 99, restSec: -5 }, { name: '', sets: 3 }] }],
    });
    const exercises = plan?.days[0]?.exercises ?? [];
    expect(exercises).toHaveLength(1); // the nameless one is dropped
    expect(exercises[0]?.sets).toBe(20);
    expect(exercises[0]?.restSec).toBe(0);
    expect(exercises[0]?.reps).toBe('8–12');
  });

  it('rejects unusable shapes', () => {
    expect(parseTrainingPlan(null)).toBeNull();
    expect(parseTrainingPlan('plan')).toBeNull();
    expect(parseTrainingPlan({})).toBeNull();
    expect(parseTrainingPlan({ name: 'Bez dni' })).toBeNull();
    expect(parseTrainingPlan({ name: 'X', days: [] })).toBeNull();
    expect(parseTrainingPlan({ name: 'X', days: [{ exercises: [] }] })).toBeNull();
  });

  it('caps days and exercises per day', () => {
    const days = Array.from({ length: 15 }, (_, i) => ({ name: `D${i}`, exercises: Array.from({ length: 20 }, (_, j) => ({ name: `E${j}` })) }));
    const plan = parseTrainingPlan({ name: 'X', days });
    expect(plan?.days).toHaveLength(10);
    expect(plan?.days[0]?.exercises).toHaveLength(12);
  });
});

describe('built-in seeds', () => {
  it('ships two valid built-in plans', () => {
    const plans = builtInPlans();
    expect(plans).toHaveLength(2);
    for (const plan of plans) {
      expect(plan.builtIn).toBe(true);
      expect(plan.days.length).toBeGreaterThan(0);
      for (const day of plan.days) {
        expect(day.exercises.length).toBeGreaterThan(0);
        for (const exercise of day.exercises) {
          expect(exercise.name.length).toBeGreaterThan(0);
          expect(exercise.sets).toBeGreaterThan(0);
          expect(exercise.restSec).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });
});

describe('session helpers', () => {
  it('counts sets and completion', () => {
    const session: WorkoutSession = {
      id: 'w1',
      date: '2027-01-01',
      startedAt: 1,
      sets: [
        { exerciseId: 'e1', setIndex: 0, done: true },
        { exerciseId: 'e1', setIndex: 1, done: true },
        { exerciseId: 'e1', setIndex: 2, done: false },
      ],
    };
    expect(sessionSetCount(session)).toBe(3);
    expect(completedSets(session)).toBe(2);
    expect(completionRatio(session)).toBeCloseTo(2 / 3);
    expect(completionRatio({ ...session, sets: [] })).toBe(0);
  });

  it('freshSetLog creates the right number of open sets', () => {
    const log = freshSetLog('e1', 3);
    expect(log).toHaveLength(3);
    expect(log.every((s) => !s.done && s.exerciseId === 'e1')).toBe(true);
  });

  it('appendSession replaces by id and sorts by start time', () => {
    const a: WorkoutSession = { id: 'a', date: '2027-01-01', startedAt: 200, sets: [] };
    const b: WorkoutSession = { id: 'b', date: '2027-01-02', startedAt: 100, sets: [] };
    const merged = appendSession(appendSession([], a), b);
    expect(merged.map((s) => s.id)).toEqual(['b', 'a']);
    const replaced = appendSession(merged, { ...a, startedAt: 300 });
    expect(replaced).toHaveLength(2);
    expect(replaced[1]!.startedAt).toBe(300);
  });
});

describe('progressionHints', () => {
  const session = (id: string, startedAt: number, sets: WorkoutSession['sets']): WorkoutSession => ({
    id,
    date: '2027-01-01',
    startedAt,
    sets,
  });

  it('returns null without history or weights', () => {
    expect(progressionHints([], 'e1')).toBeNull();
    expect(
      progressionHints([session('w1', 1, [{ exerciseId: 'e1', setIndex: 0, done: true }])], 'e1'),
    ).toBeNull();
  });

  it('keeps the weight when the last session was not fully completed', () => {
    const history = [
      session('w1', 1, [
        { exerciseId: 'e1', setIndex: 0, done: true, weightKg: 60 },
        { exerciseId: 'e1', setIndex: 1, done: true, weightKg: 60 },
      ]),
      session('w2', 2, [
        { exerciseId: 'e1', setIndex: 0, done: true, weightKg: 60 },
        { exerciseId: 'e1', setIndex: 1, done: false, weightKg: 60 },
      ]),
    ];
    const hint = progressionHints(history, 'e1');
    expect(hint).toMatchObject({ lastWeightKg: 60, suggestedKg: 60, increased: false });
  });

  it('suggests +2.5 kg when every set was completed', () => {
    const history = [
      session('w1', 1, [
        { exerciseId: 'e1', setIndex: 0, done: true, weightKg: 60 },
        { exerciseId: 'e1', setIndex: 1, done: true, weightKg: 62.5 },
      ]),
    ];
    expect(progressionHints(history, 'e1')).toMatchObject({ lastWeightKg: 62.5, suggestedKg: 65, increased: true });
  });

  it('uses the most recent session only', () => {
    const history = [
      session('w1', 1, [{ exerciseId: 'e1', setIndex: 0, done: true, weightKg: 40 }]),
      session('w2', 5, [{ exerciseId: 'e1', setIndex: 0, done: true, weightKg: 80 }]),
      session('w3', 3, [{ exerciseId: 'e1', setIndex: 0, done: false, weightKg: 50 }]),
    ];
    // Sorted by startedAt: w1(1), w3(3), w2(5) → the latest is w2 → 80 + 2.5.
    expect(progressionHints(history, 'e1')).toMatchObject({ lastWeightKg: 80, suggestedKg: 82.5 });
  });
});