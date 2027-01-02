/**
 * Daily water intake log - pure helpers.
 *
 * Stored as a small JSON map of day key -> millilitres, pruned to the latest
 * two weeks. The widget's "+250 ml" button queues native actions that are
 * drained through the same add function, so widget and app stay consistent.
 */

export type WaterLog = Record<string, number>;

export const WATER_MIN_PER_DAY = 0;
export const WATER_MAX_PER_DAY = 15000;
export const WATER_ACTION_MIN = 50;
export const WATER_ACTION_MAX = 2000;
const KEEP_DAYS = 14;

function clampAmount(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.max(WATER_ACTION_MIN, Math.min(WATER_ACTION_MAX, Math.round(amount)));
}

/** Parses the stored water log, dropping invalid entries. */
export function parseWaterLog(raw: string | null | undefined): WaterLog {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: WaterLog = {};
    for (const [day, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
      out[day] = Math.min(WATER_MAX_PER_DAY, Math.round(value));
    }
    return out;
  } catch {
    return {};
  }
}

export function waterForDay(log: WaterLog, day: string): number {
  return log[day] ?? 0;
}

/** Adds a glass of water to a day (clamped to a sane daily maximum) and prunes old days. */
export function addWaterToLog(log: WaterLog, day: string, amount: number): WaterLog {
  const delta = clampAmount(amount);
  if (delta <= 0) return { ...log };
  const next: WaterLog = {
    ...log,
    [day]: Math.min(WATER_MAX_PER_DAY, Math.max(WATER_MIN_PER_DAY, (log[day] ?? 0) + delta)),
  };
  const days = Object.keys(next).sort();
  for (let i = 0; i < days.length - KEEP_DAYS; i += 1) {
    delete next[days[i]!];
  }
  return next;
}
