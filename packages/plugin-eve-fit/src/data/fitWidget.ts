/**
 * Synchronizes the EVE Fit dashboard widget with the plugin database and applies
 * interactions queued by its native buttons (water quick-add).
 */
import type { PluginHost } from '@eve/plugin-sdk';
import { calculateBody } from '../domain/body';
import { buildFitDashboard } from '../domain/fitWidget';
import { dayKey } from '../domain/nutrition';
import { addWaterToLog, parseWaterLog, waterForDay } from '../domain/water';
import { coachMealToMeal, markCoachMealDone, type CoachPlan } from '../domain/coach';
import type { MealPlan } from '../domain/mealPlan';
import {
  getBodyProfile,
  getCoachPlan,
  getGoals,
  getWaterLogRaw,
  getWeightLog,
  listMeals,
  saveCoachPlan,
  saveMeal,
  saveWaterLogRaw,
  type FitDb,
} from './database';

const DEFAULT_WATER_GOAL_ML = 2000;

export async function readWaterMl(db: FitDb, day: string): Promise<number> {
  return waterForDay(parseWaterLog(await getWaterLogRaw(db)), day);
}

/** Adds water for a day and persists the pruned log. */
export async function addWaterMl(db: FitDb, day: string, amount: number): Promise<number> {
  const log = parseWaterLog(await getWaterLogRaw(db));
  const next = addWaterToLog(log, day, amount);
  await saveWaterLogRaw(db, JSON.stringify(next));
  return waterForDay(next, day);
}

/** Rebuilds and pushes the dashboard snapshot from the current database state. */
export async function syncFitDashboard(
  host: PluginHost,
  db: FitDb,
  plan: MealPlan | null,
  now: number = Date.now(),
  coachPlan?: CoachPlan | null,
): Promise<void> {
  const day = dayKey(new Date(now));
  const [meals, goals, waterMl, body, weightLog, storedCoach] = await Promise.all([
    listMeals(db, day),
    getGoals(db),
    readWaterMl(db, day),
    getBodyProfile(db),
    getWeightLog(db),
    coachPlan === undefined ? getCoachPlan(db) : Promise.resolve(coachPlan),
  ]);
  const coach = storedCoach && storedCoach.day === day ? storedCoach : null;
  const waterGoalMl = body ? calculateBody(body).waterMl : DEFAULT_WATER_GOAL_ML;
  const latestWeight =
    weightLog.length > 0 ? weightLog[weightLog.length - 1]!.weightKg : (body?.weightKg ?? null);
  host.widget.setDashboard(
    buildFitDashboard({
      day,
      now,
      meals,
      goals,
      plan,
      coachPlan: coach,
      waterMl,
      waterGoalMl,
      weightKg: latestWeight,
    }),
  );
}

/**
 * Drains native widget buttons and notification quick actions into the database:
 *  - `water` adds the requested millilitres to the action's day,
 *  - `coach-meal-done` logs the planned coach meal (payload = meal id) once and
 *    marks it done in the active plan.
 * Returns how many actions were applied.
 */
export async function applyWidgetActions(
  host: PluginHost,
  db: FitDb,
  now: number = Date.now(),
): Promise<number> {
  const actions = await host.widget.takeActions();
  let applied = 0;
  for (const action of actions) {
    const at = Number.isFinite(action.at) ? action.at : now;
    const day = dayKey(new Date(at));
    if (action.type === 'water') {
      await addWaterMl(db, day, action.amount ?? 250);
      applied += 1;
      continue;
    }
    if (action.type === 'coach-meal-done') {
      const mealId = action.payload ?? '';
      if (!mealId) continue;
      const plan = await getCoachPlan(db);
      if (!plan || plan.day !== day) continue;
      const meal = plan.meals.find((item) => item.id === mealId);
      if (!meal || meal.done) continue;
      await saveMeal(db, coachMealToMeal(meal, day, at));
      await saveCoachPlan(db, markCoachMealDone(plan, mealId));
      applied += 1;
    }
  }
  return applied;
}
