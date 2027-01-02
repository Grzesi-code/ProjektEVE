/**
 * EVE Coach data layer: gathers the full local context, asks the local model
 * for a day plan (falling back to the deterministic local planner) and keeps
 * the active plan in SQLite settings.
 */
import type { PluginHost } from '@eve/plugin-sdk';
import {
  COACH_SYSTEM_PROMPT,
  buildCoachPrompt,
  coachSurvey,
  generateLocalCoachPlan,
  parseAiCoachPlan,
  type CoachInput,
  type CoachPlan,
  type CoachCheckIn,
} from '../domain/coach';
import { dayKey } from '../domain/nutrition';
import {
  getBodyProfile,
  getCoachPlan,
  getGoals,
  getMealPlan,
  getWeightLog,
  listMeals,
  listPlans,
  listWorkouts,
  saveCoachPlan,
  type FitDb,
} from './database';
import { MEAL_RECIPES } from './mealRecipes';
import { readWaterMl } from './fitWidget';

/** Gathers every local input the planner (AI or offline) needs for one day. */
export async function buildCoachInput(
  db: FitDb,
  day: string,
  now: number,
  checkIn: CoachCheckIn | null,
): Promise<CoachInput> {
  const [goals, meals, waterMl, mealPlan, bodyProfile, weightLog, plans, history] = await Promise.all([
    getGoals(db),
    listMeals(db, day),
    readWaterMl(db, day),
    getMealPlan(db),
    getBodyProfile(db),
    getWeightLog(db),
    listPlans(db),
    listWorkouts(db),
  ]);
  return {
    day,
    now,
    goals,
    survey: coachSurvey(mealPlan?.answers),
    meals,
    waterMl,
    bodyProfile,
    weightLog,
    plans,
    history,
    checkIn,
  };
}

/** The stored plan if it belongs to `day`, otherwise null. */
export function coachPlanForDay(plan: CoachPlan | null | undefined, day: string): CoachPlan | null {
  return plan && plan.day === day ? plan : null;
}

/**
 * Asks the local model for today's plan. Any failure or invalid answer falls
 * back to the deterministic local plan; the result is always persisted.
 */
export async function generateCoachPlan(
  host: PluginHost,
  db: FitDb,
  checkIn: CoachCheckIn | null,
  now: number = Date.now(),
): Promise<{ plan: CoachPlan; notice: string }> {
  const day = dayKey(new Date(now));
  const input = await buildCoachInput(db, day, now, checkIn);
  const previous = await getCoachPlan(db);
  const local = generateLocalCoachPlan(input, MEAL_RECIPES, input.plans, now);
  let plan = local;
  let notice = 'Plan dnia ułożony lokalnie.';
  try {
    const raw = await host.ai.generateText(buildCoachPrompt(input, MEAL_RECIPES, input.plans), {
      system: COACH_SYSTEM_PROMPT,
    });
    const parsed = parseAiCoachPlan(raw, input, MEAL_RECIPES, input.plans, now);
    if (parsed) {
      plan = parsed;
      notice = 'Plan dnia ułożony przez AI.';
    } else {
      notice = 'Model nie zwrócił poprawnego planu — plan ułożony lokalnie.';
    }
  } catch {
    notice = 'Silnik AI niedostępny — plan ułożony lokalnie.';
  }
  plan = { ...plan, remindersEnabled: previous?.remindersEnabled ?? true };
  await saveCoachPlan(db, plan);
  return { plan, notice };
}

/**
 * Moves an existing plan to a new day: a stale plan from a previous day is
 * replaced by a fresh local plan (check-in cleared, reminder preference kept).
 * Returns the stored plan for today or null when the user never used the coach.
 */
export async function rolloverCoachPlan(db: FitDb, now: number = Date.now()): Promise<CoachPlan | null> {
  const existing = await getCoachPlan(db);
  if (!existing) return null;
  const day = dayKey(new Date(now));
  if (existing.day === day) return existing;
  const input = await buildCoachInput(db, day, now, null);
  const plan: CoachPlan = {
    ...generateLocalCoachPlan(input, MEAL_RECIPES, input.plans, now),
    remindersEnabled: existing.remindersEnabled,
  };
  await saveCoachPlan(db, plan);
  return plan;
}
