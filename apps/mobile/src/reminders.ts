import AsyncStorage from '@react-native-async-storage/async-storage';
import { parseEveCard, type EveReminderCard } from '@eve/core';
import {
  cancelReminder as nativeCancel,
  syncReminders as nativeSync,
  type ScheduledReminderAction,
} from '@eve/runtime';

/**
 * Task reminders (category `reminder` of the local notification system).
 *
 * Flow: the model embeds an ```eve-card {"type":"reminder",...} block in its answer →
 * `useChat` ingests it after the turn completes → the reminder is stored here (AsyncStorage is
 * the source of truth, including fired/past ones for history) and armed natively via
 * `@eve/runtime` (AlarmManager mirror + reboot rescheduling). Tapping the notification opens
 * the chat it came from (`eve://chat/{id}`).
 */

const REMINDERS_KEY = 'eve.reminders.v1';

export type SavedReminder = {
  id: string;
  title: string;
  body: string;
  /** epoch milliseconds */
  at: number;
  /** eve://… opened when the notification is tapped */
  deepLink?: string;
  createdAt: number;
  /** assistant message that scheduled it (dedupe key across reloads) */
  sourceMessageID?: string;
  sessionID?: string;
  /** Notification channel group (`reminder` default, `coach` for EVE Fit coach). */
  category?: 'reminder' | 'coach';
  /** Action buttons shown on the notification (snooze, water, custom). */
  actions?: ScheduledReminderAction[];
  /** Opaque payload returned with custom actions (e.g. coach meal id). */
  payload?: string;
  /** Snooze delay in minutes for the native snooze action. */
  snoozeMinutes?: number;
};

export async function loadReminders(): Promise<SavedReminder[]> {
  try {
    const raw = await AsyncStorage.getItem(REMINDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedReminder[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function persist(list: SavedReminder[]): Promise<void> {
  await AsyncStorage.setItem(REMINDERS_KEY, JSON.stringify(list));
  pushNativeMirror(list);
}

/**
 * Serializes read-modify-write cycles. Plugins schedule whole batches of meal
 * reminders at once; without the queue concurrent calls could overwrite each
 * other's changes.
 */
let mutationQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = mutationQueue.then(task, task);
  mutationQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/** Mirrors the FUTURE reminders into the native pending store (alarms + reboot survival). */
function pushNativeMirror(list: SavedReminder[]): void {
  const now = Date.now();
  nativeSync(
    list
      .filter((r) => r.at > now)
      .map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        at: r.at,
        deepLink: r.deepLink,
        category: r.category,
        actions: r.actions,
        payload: r.payload,
        snoozeMinutes: r.snoozeMinutes,
      })),
  );
}

/** Call once at boot: restore the native mirror from local storage. */
export async function syncRemindersFromStorage(): Promise<void> {
  pushNativeMirror(await loadReminders());
}

export function addReminder(reminder: SavedReminder): Promise<void> {
  return enqueue(async () => {
    const list = await loadReminders();
    const next = [...list.filter((r) => r.id !== reminder.id), reminder];
    // persist() mirrors future reminders into the native store, which arms their alarms.
    await persist(next);
  });
}

export function removeReminder(id: string): Promise<void> {
  return enqueue(async () => {
    const list = await loadReminders();
    await persist(list.filter((r) => r.id !== id));
    nativeCancel(id);
  });
}

/** Finds every ```eve-card reminder block in an answer text. */
export function extractReminderCards(text: string): EveReminderCard[] {
  const out: EveReminderCard[] = [];
  const fence = /```eve-card[^\S\n]*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(text)) !== null) {
    const card = parseEveCard(match[1] ?? '');
    if (card && card.type === 'reminder') out.push(card);
  }
  return out;
}

/**
 * Ingests reminder cards from one completed assistant message. Deduplicates by source message
 * and by (title, time within a minute), so history reloads never re-schedule anything.
 * Returns how many reminders were scheduled.
 */
export async function ingestRemindersFromMessage(
  messageID: string,
  sessionID: string,
  text: string,
): Promise<number> {
  const cards = extractReminderCards(text);
  if (cards.length === 0) return 0;
  const existing = await loadReminders();
  if (existing.some((r) => r.sourceMessageID === messageID)) return 0;
  let added = 0;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]!;
    const duplicate = existing.some(
      (r) => r.title === card.title && Math.abs(r.at - card.at) < 60_000,
    );
    if (duplicate) continue;
    const deepLink = card.chatID?.trim() ? `eve://chat/${card.chatID.trim()}` : `eve://chat/${sessionID}`;
    await addReminder({
      id: `rem_${messageID}_${i}`,
      title: card.title,
      body: card.note ?? '',
      at: card.at,
      deepLink,
      createdAt: Date.now(),
      sourceMessageID: messageID,
      sessionID,
    });
    added += 1;
  }
  return added;
}

/** Widget row time label: "18:00" today/tomorrow, "31 gru 18:00" further out. */
export function formatReminderRowTime(at: number): string {
  const when = new Date(at);
  if (!Number.isFinite(when.getTime())) return '';
  const time = when.toLocaleString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  const now = new Date();
  const sameDay =
    when.getDate() === now.getDate() && when.getMonth() === now.getMonth() && when.getFullYear() === now.getFullYear();
  if (sameDay) return time;
  const tomorrow = new Date(now.getTime() + 86_400_000);
  const isTomorrow =
    when.getDate() === tomorrow.getDate() && when.getMonth() === tomorrow.getMonth() && when.getFullYear() === tomorrow.getFullYear();
  return isTomorrow ? `jutro ${time}` : when.toLocaleString('pl-PL', { day: 'numeric', month: 'short' }) + ` ${time}`;
}