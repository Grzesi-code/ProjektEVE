import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  takeWidgetActions,
  updateCoachWidget,
  updateFitWidget,
  updateProgressNotification,
  updateWidget,
  type CoachWidgetPayload,
  type FitWidgetPayload,
  type WidgetRow,
} from '@eve/runtime';
import type { PluginWidgetAction, PluginWidgetDashboard, PluginWidgetRow } from '@eve/plugin-sdk';
import { formatReminderRowTime, loadReminders } from './reminders';

/** Persisted rows contributed by enabled plugins, keyed by plugin id. */
const CONTRIBUTIONS_KEY = 'eve.widget.contributions.v1';
const DASHBOARDS_KEY = 'eve.widget.dashboards.v1';

type Contributions = Record<string, PluginWidgetRow[]>;
type Dashboards = Record<string, PluginWidgetDashboard>;

async function loadContributions(): Promise<Contributions> {
  try {
    const raw = await AsyncStorage.getItem(CONTRIBUTIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Contributions = {};
    for (const [id, rows] of Object.entries(parsed as Record<string, unknown>)) {
      if (!Array.isArray(rows)) continue;
      out[id] = rows
        .filter(
          (row): row is PluginWidgetRow =>
            !!row &&
            typeof row === 'object' &&
            typeof (row as PluginWidgetRow).line1 === 'string' &&
            typeof (row as PluginWidgetRow).line2 === 'string',
        )
        .map((row) => ({
          line1: row.line1,
          line2: row.line2,
          deepLink: typeof row.deepLink === 'string' ? row.deepLink : undefined,
        }));
    }
    return out;
  } catch {
    return {};
  }
}

/** Serializes contribution updates so rapid plan/reminder changes cannot clobber each other. */
let contributionQueue: Promise<unknown> = Promise.resolve();

/**
 * Replaces the home-screen widget rows contributed by one plugin and refreshes
 * the widget immediately. An empty array removes the plugin's contribution.
 */
export function setPluginWidgetRows(pluginID: string, rows: PluginWidgetRow[]): Promise<void> {
  const run = contributionQueue.then(
    async () => {
      const current = await loadContributions();
      if (rows.length === 0) delete current[pluginID];
      else current[pluginID] = rows.slice(0, 3);
      try {
        await AsyncStorage.setItem(CONTRIBUTIONS_KEY, JSON.stringify(current));
      } catch {
        // widget is optional ornament; never break plugin logic
      }
      await refreshWidget();
    },
    async () => {
      await refreshWidget();
    },
  );
  contributionQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function loadDashboards(): Promise<Dashboards> {
  try {
    const raw = await AsyncStorage.getItem(DASHBOARDS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Dashboards = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      const item = value as Partial<PluginWidgetDashboard>;
      if (typeof item.day !== 'string' || typeof item.kcalGoal !== 'number') continue;
      out[id] = item as PluginWidgetDashboard;
    }
    return out;
  } catch {
    return {};
  }
}

async function pushDashboards(dashboards: Dashboards): Promise<void> {
  const active = Object.values(dashboards)[0] ?? null;
  const payload: FitWidgetPayload | null = active
    ? {
        day: active.day,
        subtitle: active.subtitle,
        focus: active.focus,
        kcalEaten: active.kcalEaten,
        kcalGoal: active.kcalGoal,
        kcalBurned: active.kcalBurned,
        protein: active.protein,
        carbs: active.carbs,
        fat: active.fat,
        proteinGoal: active.proteinGoal,
        carbsGoal: active.carbsGoal,
        fatGoal: active.fatGoal,
        waterMl: active.waterMl,
        waterGoalMl: active.waterGoalMl,
        weightKg: active.weightKg ?? null,
        nextMeal: active.nextMeal,
        nextMealId: active.nextMealId,
        nextAction: active.nextAction,
      }
    : null;
  updateFitWidget(payload);
  const coach: CoachWidgetPayload | null = active
    ? {
        day: active.day,
        focus: active.focus,
        nextAction: active.nextAction ?? active.nextMeal,
        nextMealId: active.nextMealId,
        waterMl: active.waterMl,
        waterGoalMl: active.waterGoalMl,
        kcalEaten: active.kcalEaten,
        kcalGoal: active.kcalGoal,
        subtitle: active.subtitle,
      }
    : null;
  updateCoachWidget(coach);
  updateProgressNotification(
    active
      ? {
          title: 'EVE Fit - postęp dnia',
          body: `${Math.max(0, Math.round(active.kcalGoal - active.kcalEaten))} kcal do celu`,
          deepLink: 'eve://fit',
          kcalEaten: active.kcalEaten,
          kcalGoal: active.kcalGoal,
          waterMl: active.waterMl,
          waterGoalMl: active.waterGoalMl,
          nextText: active.nextAction
            ? `${active.nextAction.time ? `${active.nextAction.time} ` : ''}${active.nextAction.title}`
            : active.nextMeal
              ? `${active.nextMeal.time} ${active.nextMeal.title}`
              : undefined,
        }
      : null,
  );
}

let dashboardQueue: Promise<unknown> = Promise.resolve();

/** Replaces the dashboard snapshot contributed by one plugin; null removes it. */
export function setPluginWidgetDashboard(
  pluginID: string,
  dashboard: PluginWidgetDashboard | null,
): Promise<void> {
  const run = dashboardQueue.then(async () => {
    const current = await loadDashboards();
    if (dashboard) current[pluginID] = dashboard;
    else delete current[pluginID];
    try {
      await AsyncStorage.setItem(DASHBOARDS_KEY, JSON.stringify(current));
    } catch {
      // widget is optional ornament; never break plugin logic
    }
    await pushDashboards(current);
  });
  dashboardQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Drains interactive widget button actions queued by the native receiver. */
export function takePluginWidgetActions(): PluginWidgetAction[] {
  return takeWidgetActions();
}

/**
 * Rebuilds the home-screen widget from enabled plugin contributions and stored
 * reminders: up to three upcoming (or recently fired) entries. Plugin rows
 * (e.g. the EVE Fit meal plan) come first, reminders fill the remaining slots.
 * Called at boot and after every reminder/widget change; failures are swallowed.
 */
export async function refreshWidget(): Promise<void> {
  try {
    const [list, contributions, dashboards] = await Promise.all([
      loadReminders(),
      loadContributions(),
      loadDashboards(),
    ]);
    // Keep the dashboard widget in sync with the persisted snapshot (e.g. after reboot).
    void pushDashboards(dashboards);
    const now = Date.now();
    const pluginRows: WidgetRow[] = Object.values(contributions)
      .flat()
      .slice(0, 2)
      .map((row) => ({ line1: row.line1, line2: row.line2, deepLink: row.deepLink }));
    const reminderRows: WidgetRow[] = list
      .filter((r) => r.at >= now - 3_600_000)
      .sort((a, b) => a.at - b.at)
      .map((r) => ({ line1: formatReminderRowTime(r.at), line2: r.title, deepLink: r.deepLink }));
    const rows = [...pluginRows, ...reminderRows].slice(0, 3);
    const subtitle =
      pluginRows.length > 0 && rows.length > pluginRows.length
        ? 'plan i przypomnienia'
        : pluginRows.length > 0
          ? 'plan dnia'
          : 'przypomnienia';
    updateWidget({
      empty: rows.length === 0,
      rows,
      subtitle,
    });
  } catch {
    // never break the app for the widget
  }
}
