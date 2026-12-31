import { updateWidget } from '@eve/runtime';
import { formatReminderRowTime, loadReminders } from './reminders';

/**
 * Rebuilds the home-screen widget from stored reminders: up to three upcoming (or fired within
 * the last hour) entries, each row deep-linking back to its chat. Called at boot and after
 * every reminder change; failures are swallowed — the widget is optional ornament.
 */
export async function refreshWidget(): Promise<void> {
  try {
    const list = await loadReminders();
    const now = Date.now();
    const upcoming = list
      .filter((r) => r.at >= now - 3_600_000)
      .sort((a, b) => a.at - b.at)
      .slice(0, 3);
    updateWidget({
      empty: upcoming.length === 0,
      rows: upcoming.map((r) => ({ line1: formatReminderRowTime(r.at), line2: r.title, deepLink: r.deepLink })),
    });
  } catch {
    // never break the app for the widget
  }
}