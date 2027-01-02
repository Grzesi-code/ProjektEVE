import { describe, expect, it } from 'vitest';
import { buildFitDashboard } from '../src/domain/fitWidget';
import { generateLocalMealPlan, DEFAULT_MEAL_SURVEY, SLOT_LABELS, nextMealOccurrence } from '../src/domain/mealPlan';
import { MEAL_RECIPES } from '../src/data/mealRecipes';
import { DEFAULT_GOALS, type Meal } from '../src/domain/types';

const MONDAY_6AM = new Date(2027, 0, 4, 6, 0, 0).getTime();

describe('buildFitDashboard', () => {
  it('sums meals, formats the next planned meal and passes water/weight through', () => {
    const plan = generateLocalMealPlan(DEFAULT_MEAL_SURVEY, DEFAULT_GOALS, MEAL_RECIPES, MONDAY_6AM);
    const next = nextMealOccurrence(plan, MONDAY_6AM)!;
    const meals: Meal[] = [
      {
        id: 'm1',
        day: '2027-01-04',
        createdAt: MONDAY_6AM,
        title: 'Śniadanie',
        items: [
          {
            id: 'i1',
            name: 'Jajko',
            grams: 100,
            confidence: 'high',
            product: null,
            manualPer100: { kcal: 150, protein: 13, fat: 10, carbs: 1 },
          },
        ],
      },
    ];
    const dashboard = buildFitDashboard({
      day: '2027-01-04',
      now: MONDAY_6AM,
      meals,
      goals: DEFAULT_GOALS,
      plan,
      waterMl: 1250,
      waterGoalMl: 2500,
      weightKg: 72.4,
    });
    expect(dashboard.day).toBe('2027-01-04');
    expect(dashboard.kcalEaten).toBe(150);
    expect(dashboard.kcalGoal).toBe(DEFAULT_GOALS.kcal);
    expect(dashboard.protein).toBe(13);
    expect(dashboard.fat).toBe(10);
    expect(dashboard.carbs).toBe(1);
    expect(dashboard.waterMl).toBe(1250);
    expect(dashboard.waterGoalMl).toBe(2500);
    expect(dashboard.weightKg).toBe(72.4);
    expect(dashboard.nextMeal).toEqual({
      time: next.meal.time,
      title: `${SLOT_LABELS[next.meal.slot]}: ${next.meal.title}`,
    });
  });

  it('works without a plan or weight', () => {
    const dashboard = buildFitDashboard({
      day: '2027-01-04',
      now: MONDAY_6AM,
      meals: [],
      goals: DEFAULT_GOALS,
      plan: null,
      waterMl: 0,
      waterGoalMl: 2000,
      weightKg: null,
    });
    expect(dashboard.kcalEaten).toBe(0);
    expect(dashboard.subtitle).toBe('dziennik dnia');
    expect(dashboard.nextMeal).toBeUndefined();
    expect(dashboard.weightKg).toBeNull();
  });
});
