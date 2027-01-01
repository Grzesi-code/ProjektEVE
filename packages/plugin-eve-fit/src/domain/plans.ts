/**
 * Training plans for EVE Fit — JSON data plus pure progression helpers.
 *
 * A plan is plain JSON (days → exercises with sets/reps/rest/technique). The
 * plugin validates and normalizes it on load; nothing here touches storage.
 * Parsers accept English keys and common Polish variants (chat-made plans).
 */
import type { TrainingDay, TrainingExercise, TrainingPlan, WorkoutSession, WorkoutSetLog } from './types';

const MAX_EXERCISES_PER_DAY = 12;
const MAX_DAYS = 10;

function asString(value: unknown, max = 120): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

function asInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function firstString(obj: Record<string, unknown>, keys: string[], max = 120): string | null {
  for (const key of keys) {
    const value = asString(obj[key], max);
    if (value) return value;
  }
  return null;
}

function firstValue(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
}

function parseExercise(raw: unknown, index: number): TrainingExercise | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = firstString(obj, ['name', 'nazwa', 'cwiczenie']);
  if (!name) return null;
  const technique = firstString(obj, ['technique', 'opis', 'technika'], 400) ?? undefined;
  return {
    id: firstString(obj, ['id'], 64) ?? `ex-${index}-${name.toLowerCase().replace(/\s+/g, '-')}`,
    name,
    sets: asInt(firstValue(obj, ['sets', 'serie']), 1, 20, 3),
    reps: firstString(obj, ['reps', 'powtorzenia'], 24) ?? '8–12',
    restSec: asInt(firstValue(obj, ['restSec', 'przerwa', 'rest']), 0, 600, 90),
    technique,
  };
}

function parseDay(raw: unknown, index: number): TrainingDay | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = firstString(obj, ['name', 'dzien', 'nazwa']) ?? `Dzień ${index + 1}`;
  const rawExercises = firstValue(obj, ['exercises', 'cwiczenia']);
  if (!Array.isArray(rawExercises)) return null;
  const exercises = rawExercises
    .slice(0, MAX_EXERCISES_PER_DAY)
    .map((entry, i) => parseExercise(entry, i))
    .filter((v): v is TrainingExercise => v !== null);
  if (exercises.length === 0) return null;
  return {
    id: firstString(obj, ['id'], 64) ?? `day-${index}`,
    name,
    exercises,
  };
}

/**
 * Validates/normalizes an unknown value as a training plan. Returns null when
 * the shape is unusable (no name or no days with exercises).
 */
export function parseTrainingPlan(raw: unknown): TrainingPlan | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = firstString(obj, ['name', 'nazwa']);
  if (!name) return null;
  const rawDays = firstValue(obj, ['days', 'dni']);
  if (!Array.isArray(rawDays)) return null;
  const days = rawDays
    .slice(0, MAX_DAYS)
    .map((entry, i) => parseDay(entry, i))
    .filter((v): v is TrainingDay => v !== null);
  if (days.length === 0) return null;
  return {
    id: firstString(obj, ['id'], 64) ?? `plan-${name.toLowerCase().replace(/\s+/g, '-')}`,
    name,
    description: firstString(obj, ['description', 'opis'], 400) ?? undefined,
    builtIn: obj.builtIn === true,
    days,
  };
}

/* ------------------------------ progression ------------------------------ */

/** Total sets logged in a session (done or not). */
export function sessionSetCount(session: WorkoutSession): number {
  return session.sets.length;
}

/** Completed sets of a session. */
export function completedSets(session: WorkoutSession): number {
  return session.sets.filter((s) => s.done).length;
}

/** Completion ratio 0..1 (0 for an empty session). */
export function completionRatio(session: WorkoutSession): number {
  const total = sessionSetCount(session);
  if (total === 0) return 0;
  return completedSets(session) / total;
}

/**
 * Simple linear progression: for one exercise, the suggested weight for the
 * next session is the heaviest logged weight, plus 2.5 kg when the last
 * session completed every set of that exercise (otherwise keep the weight).
 * Bodyweight exercises (no weight logged) get no suggestion.
 */
export type ProgressionHint = {
  exerciseId: string;
  lastWeightKg: number;
  suggestedKg: number;
  increased: boolean;
};

export function progressionHints(history: WorkoutSession[], exerciseId: string): ProgressionHint | null {
  const relevant = history
    .filter((s) => s.sets.some((set) => set.exerciseId === exerciseId))
    .sort((a, b) => a.startedAt - b.startedAt);
  if (relevant.length === 0) return null;
  const last = relevant[relevant.length - 1]!;
  const lastSets = last.sets.filter((s) => s.exerciseId === exerciseId);
  const weights = lastSets.map((s) => s.weightKg).filter((w): w is number => typeof w === 'number' && w > 0);
  if (weights.length === 0) return null;
  const lastWeightKg = Math.max(...weights);
  const allDone = lastSets.length > 0 && lastSets.every((s) => s.done);
  const suggestedKg = allDone ? lastWeightKg + 2.5 : lastWeightKg;
  return { exerciseId, lastWeightKg, suggestedKg, increased: suggestedKg > lastWeightKg };
}

/** Merges a fresh set log into the history immutably (newest last). */
export function appendSession(history: WorkoutSession[], session: WorkoutSession): WorkoutSession[] {
  return [...history.filter((s) => s.id !== session.id), session].sort((a, b) => a.startedAt - b.startedAt);
}

/** Empty set log for one exercise (used when starting a workout). */
export function freshSetLog(exerciseId: string, sets: number): WorkoutSetLog[] {
  return Array.from({ length: sets }, (_, setIndex) => ({ exerciseId, setIndex, done: false }));
}