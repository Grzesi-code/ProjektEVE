/**
 * EVE Fit dashboard widget snapshot - pure builder.
 *
 * Numbers come from the same local nutrition math as the home screen; the
 * model is never involved. The native widget only renders the preformatted
 * values and queues the water quick-add action.
 */
import type { PluginProgressNotification, PluginWidgetDashboard } from '@eve/plugin-sdk';
import { coachDashboardNextMeal, nextCoachAction, nextCoachMeal, type CoachPlan } from './coach';
import { dayBalance } from './nutrition';
import { SLOT_LABELS, nextMealOccurrence, type MealPlan } from './mealPlan';
import type { FitGoals, Meal } from './types';

export type FitDashboardInput = {
  day: string;
  now: number;
  meals: Meal[];
  goals: FitGoals;
  plan: MealPlan | null;
  coachPlan?: CoachPlan | null;
  waterMl: number;
  waterGoalMl: number;
  weightKg: number | null;
};

export function buildFitDashboard(input: FitDashboardInput): PluginWidgetDashboard {
  const balance = dayBalance(input.day, input.meals, input.goals);
  const coach = input.coachPlan && input.coachPlan.day === input.day ? input.coachPlan : null;
  let nextMeal: { time: string; title: string } | undefined;
  if (coach) {
    nextMeal = coachDashboardNextMeal(coach, input.now) ?? undefined;
  } else if (input.plan) {
    const next = nextMealOccurrence(input.plan, input.now);
    nextMeal = next
      ? { time: next.meal.time, title: `${SLOT_LABELS[next.meal.slot]}: ${next.meal.title}` }
      : undefined;
  }
  const next = coach ? nextCoachAction(coach, input.now) : null;
  const nextCoachMealEntry = coach ? nextCoachMeal(coach, input.now) : null;
  return {
    day: input.day,
    subtitle: coach ? 'trener EVE' : input.plan ? 'plan żywieniowy' : 'dziennik dnia',
    focus: coach?.focus,
    kcalEaten: Math.round(balance.totals.kcal),
    kcalGoal: Math.round(input.goals.kcal),
    protein: Math.round(balance.totals.protein),
    carbs: Math.round(balance.totals.carbs),
    fat: Math.round(balance.totals.fat),
    proteinGoal: Math.round(input.goals.protein),
    carbsGoal: Math.round(input.goals.carbs),
    fatGoal: Math.round(input.goals.fat),
    waterMl: Math.max(0, Math.round(input.waterMl)),
    waterGoalMl: Math.max(0, Math.round(coach ? coach.hydrationMl : input.waterGoalMl)),
    weightKg: input.weightKg,
    nextMeal,
    nextMealId: nextCoachMealEntry?.id ?? (next?.kind === 'meal' ? next.mealId : undefined),
    nextAction: next ? { time: next.time, title: next.title } : undefined,
  };
}

/** Persistent ongoing notification content derived from the dashboard snapshot. */
export function buildProgressNotification(
  dashboard: PluginWidgetDashboard | null | undefined,
): PluginProgressNotification | null {
  if (!dashboard) return null;
  const remaining = Math.round(dashboard.kcalGoal - dashboard.kcalEaten);
  const title = 'EVE Fit - postęp dnia';
  const nextText = dashboard.nextAction
    ? `${dashboard.nextAction.time ? `${dashboard.nextAction.time} ` : ''}${dashboard.nextAction.title}`
    : dashboard.nextMeal
      ? `${dashboard.nextMeal.time} ${dashboard.nextMeal.title}`
      : undefined;
  const kcalPart =
    dashboard.kcalGoal > 0
      ? remaining >= 0
        ? `zostało ${remaining} kcal`
        : `przekroczono ${-remaining} kcal`
      : `${dashboard.kcalEaten} kcal`;
  return {
    title,
    body: [kcalPart, nextText].filter(Boolean).join(' · '),
    deepLink: 'eve://fit',
    kcalEaten: dashboard.kcalEaten,
    kcalGoal: dashboard.kcalGoal,
    waterMl: dashboard.waterMl,
    waterGoalMl: dashboard.waterGoalMl,
    nextText,
  };
}
