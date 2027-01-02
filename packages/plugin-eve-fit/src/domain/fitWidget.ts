/**
 * EVE Fit dashboard widget snapshot - pure builder.
 *
 * Numbers come from the same local nutrition math as the home screen; the
 * model is never involved. The native widget only renders the preformatted
 * values and queues the water quick-add action.
 */
import type { PluginWidgetDashboard } from '@eve/plugin-sdk';
import { dayBalance } from './nutrition';
import { SLOT_LABELS, nextMealOccurrence, type MealPlan } from './mealPlan';
import type { FitGoals, Meal } from './types';

export type FitDashboardInput = {
  day: string;
  now: number;
  meals: Meal[];
  goals: FitGoals;
  plan: MealPlan | null;
  waterMl: number;
  waterGoalMl: number;
  weightKg: number | null;
};

export function buildFitDashboard(input: FitDashboardInput): PluginWidgetDashboard {
  const balance = dayBalance(input.day, input.meals, input.goals);
  const next = input.plan ? nextMealOccurrence(input.plan, input.now) : null;
  return {
    day: input.day,
    subtitle: input.plan ? 'plan żywieniowy' : 'dziennik dnia',
    kcalEaten: Math.round(balance.totals.kcal),
    kcalGoal: Math.round(input.goals.kcal),
    protein: Math.round(balance.totals.protein),
    carbs: Math.round(balance.totals.carbs),
    fat: Math.round(balance.totals.fat),
    proteinGoal: Math.round(input.goals.protein),
    carbsGoal: Math.round(input.goals.carbs),
    fatGoal: Math.round(input.goals.fat),
    waterMl: Math.max(0, Math.round(input.waterMl)),
    waterGoalMl: Math.max(0, Math.round(input.waterGoalMl)),
    weightKg: input.weightKg,
    nextMeal: next
      ? { time: next.meal.time, title: `${SLOT_LABELS[next.meal.slot]}: ${next.meal.title}` }
      : undefined,
  };
}
