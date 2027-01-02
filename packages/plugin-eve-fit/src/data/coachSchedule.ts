/**
 * EVE Coach schedule: local reminders for today's coach plan, widget rows and
 * dashboard snapshot. When the coach plan is active for today it takes over
 * the widget rows and reminders from the 7-day meal plan; removing or
 * disabling it restores the meal-plan schedule.
 */
import type { PluginHost } from '@eve/plugin-sdk';
import {
  buildCoachWidgetRows,
  coachReminderOccurrences,
  type CoachPlan,
} from '../domain/coach';
import { dayKey } from '../domain/nutrition';
import type { MealPlan } from '../domain/mealPlan';
import { deleteSetting, getMealPlan, getSetting, setSetting, type FitDb } from './database';
import { cancelMealReminders, syncMealSchedule } from './mealSchedule';
import { syncFitDashboard } from './fitWidget';

const REMINDER_IDS_KEY = 'coachReminderIds';

async function readScheduledIds(db: FitDb): Promise<string[]> {
  const raw = await getSetting(db, REMINDER_IDS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export async function cancelCoachReminders(host: PluginHost, db: FitDb): Promise<void> {
  const previous = await readScheduledIds(db);
  for (const id of previous) host.notifications.cancelReminder(id);
  await deleteSetting(db, REMINDER_IDS_KEY);
}

/**
 * Replaces today's coach reminders, widget rows and dashboard snapshot.
 * Falls back to the meal plan schedule when the plan is missing or stale.
 */
export async function syncCoachSchedule(
  host: PluginHost,
  db: FitDb,
  plan: CoachPlan | null,
  now: number = Date.now(),
  mealPlan?: MealPlan | null,
): Promise<void> {
  await cancelCoachReminders(host, db);
  const day = dayKey(new Date(now));
  const active = plan && plan.day === day ? plan : null;
  const storedMealPlan = mealPlan === undefined ? await getMealPlan(db) : mealPlan;

  if (!active) {
    await syncMealSchedule(host, db, storedMealPlan, now);
    return;
  }

  // The coach owns the day: drop meal-plan reminders and widget rows.
  await cancelMealReminders(host, db);
  host.widget.setRows(buildCoachWidgetRows(active, now, 2));
  await syncFitDashboard(host, db, storedMealPlan, now, active);

  if (!active.remindersEnabled) return;

  const scheduled: string[] = [];
  for (const occurrence of coachReminderOccurrences(active, now)) {
    const ok = host.notifications.scheduleReminder({
      id: occurrence.id,
      title: occurrence.title,
      body: occurrence.body,
      at: occurrence.at,
      deepLink: occurrence.deepLink,
      category: occurrence.category,
      actions: occurrence.actions,
      payload: occurrence.payload,
      snoozeMinutes: occurrence.snoozeMinutes,
    });
    if (ok) scheduled.push(occurrence.id);
  }
  if (scheduled.length > 0) {
    await setSetting(db, REMINDER_IDS_KEY, JSON.stringify(scheduled));
  }
}

/** Cancels all coach reminders (deactivation / uninstall). */
export async function clearCoachSchedule(host: PluginHost, db: FitDb): Promise<void> {
  await cancelCoachReminders(host, db);
}
