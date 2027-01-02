/**
 * Meal-plan schedule: local reminders (next 7 days) and the EVE widget rows.
 *
 * Reminders are one-shot local notifications scheduled through the host for
 * each upcoming planned meal (10 minutes before the meal time). The list of
 * scheduled ids is kept in plugin settings so a plan change, deactivation or
 * uninstall can cancel exactly the reminders this plugin created. The schedule
 * is refreshed on every plugin activation (app start), which extends the
 * 7-day window and re-arms alarms after a reboot.
 */
import type { PluginHost } from '@eve/plugin-sdk';
import { buildCoachWidgetRows } from '../domain/coach';
import { buildMealWidgetRows, upcomingMealOccurrences, type MealPlan } from '../domain/mealPlan';
import { dayKey } from '../domain/nutrition';
import { deleteSetting, getCoachPlan, getSetting, setSetting, type FitDb } from './database';
import { syncFitDashboard } from './fitWidget';

const REMINDER_IDS_KEY = 'mealReminderIds';
const ACTIVE_KEY = 'mealReminderActive';
const REMINDER_LEAD_MS = 10 * 60_000;
const DEEP_LINK = 'eve://fit';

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

async function cancelStored(host: PluginHost, db: FitDb): Promise<boolean> {
  const previous = await readScheduledIds(db);
  const active = (await getSetting(db, ACTIVE_KEY)) === '1';
  if (active || previous.length > 0) {
    for (const id of previous) host.notifications.cancelReminder(id);
  }
  await deleteSetting(db, REMINDER_IDS_KEY);
  await deleteSetting(db, ACTIVE_KEY);
  return active || previous.length > 0;
}

/** Cancels only the meal-plan reminders stored in settings (used by the coach schedule). */
export async function cancelMealReminders(host: PluginHost, db: FitDb): Promise<void> {
  await cancelStored(host, db);
}

/**
 * Cancels the previously scheduled meal reminders and (when the plan has
 * reminders enabled and notifications are on) schedules the next 7 days.
 * Always refreshes the widget rows (next two planned meals). When an active
 * EVE Coach plan exists for today, the coach owns the widget rows and
 * reminders, so the meal plan does not schedule its own.
 */
export async function syncMealSchedule(
  host: PluginHost,
  db: FitDb,
  plan: MealPlan | null,
  now: number = Date.now(),
): Promise<void> {
  await cancelStored(host, db);

  const storedCoach = await getCoachPlan(db);
  const coach = storedCoach && storedCoach.day === dayKey(new Date(now)) ? storedCoach : null;
  if (coach) {
    host.widget.setRows(buildCoachWidgetRows(coach, now, 2));
    await syncFitDashboard(host, db, plan, now, coach);
    return;
  }

  if (!plan) {
    host.widget.setRows([]);
    await syncFitDashboard(host, db, null, now, null);
    return;
  }

  host.widget.setRows(buildMealWidgetRows(plan, now, 2));
  await syncFitDashboard(host, db, plan, now, null);

  if (!plan.remindersEnabled) return;

  // Scheduled regardless of the current system permission (like chat reminders):
  // the native store drops the notification if permission is still missing, and
  // alarms armed now fire as soon as the user grants it.
  const occurrences = upcomingMealOccurrences(plan, now, 7);
  const scheduled: string[] = [];
  for (const occurrence of occurrences) {
    const leadAt = occurrence.at - REMINDER_LEAD_MS;
    const at = leadAt > now + 30_000 ? leadAt : occurrence.at;
    if (at <= now + 30_000) continue;
    const macros = Math.round(occurrence.meal.macros.kcal);
    const ok = host.notifications.scheduleReminder({
      id: occurrence.id,
      title: `${occurrence.meal.time} · ${occurrence.meal.title}`,
      body: `Zaplanowany posiłek: ${occurrence.meal.description} (${macros} kcal). Otwórz Fit, aby zobaczyć przepis.`,
      at,
      deepLink: DEEP_LINK,
    });
    if (ok) scheduled.push(occurrence.id);
  }
  if (scheduled.length > 0) {
    await setSetting(db, REMINDER_IDS_KEY, JSON.stringify(scheduled));
    await setSetting(db, ACTIVE_KEY, '1');
  }
}

/** Cancels all meal reminders and removes this plugin's widget contributions. */
export async function clearMealSchedule(host: PluginHost, db: FitDb): Promise<void> {
  await cancelStored(host, db);
  host.widget.setRows([]);
  host.widget.setDashboard(null);
}
