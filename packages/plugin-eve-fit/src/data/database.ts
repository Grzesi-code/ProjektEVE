/**
 * EVE Fit local database (SQLite, expo-sqlite).
 *
 * The database file lives in the app's private data dir (`eve-fit.db`), which
 * Android only exposes to EVE. Everything the plugin knows — meals, product
 * cache, plans, workout history, goals — is here. Uninstall deletes the file.
 *
 * Row shapes are mapped to/from the pure domain types; no domain logic lives
 * in this file.
 */
import * as SQLite from 'expo-sqlite';
import type {
  FitGoals,
  FitMacros,
  FoodProduct,
  Meal,
  MealItem,
  TrainingPlan,
  WorkoutSession,
} from '../domain/types';
import { DEFAULT_GOALS } from '../domain/types';
import { parseStoredMealPlan, type MealPlan } from '../domain/mealPlan';
import { parseStoredCoachPlan, type CoachPlan } from '../domain/coach';
import { parseBodyProfile, parseWeightLog, type BodyProfile, type WeightEntry } from '../domain/body';

export const FIT_DATABASE_NAME = 'eve-fit.db';
const SCHEMA_VERSION = 1;

/** The plugin database handle (expo-sqlite connection). */
export type FitDb = SQLite.SQLiteDatabase;

const SCHEMA = `
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS meals (
  id TEXT PRIMARY KEY NOT NULL,
  day TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  title TEXT,
  photo_uri TEXT
);
CREATE INDEX IF NOT EXISTS idx_meals_day ON meals(day);
CREATE TABLE IF NOT EXISTS meal_items (
  id TEXT PRIMARY KEY NOT NULL,
  meal_id TEXT NOT NULL REFERENCES meals(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  grams REAL NOT NULL,
  confidence TEXT NOT NULL DEFAULT 'medium',
  product_json TEXT,
  manual_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_items_meal ON meal_items(meal_id);
CREATE TABLE IF NOT EXISTS product_cache (
  key TEXT PRIMARY KEY NOT NULL,
  product_json TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  hits INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS search_budget (
  day TEXT PRIMARY KEY NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY NOT NULL,
  built_in INTEGER NOT NULL DEFAULT 0,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS workouts (
  id TEXT PRIMARY KEY NOT NULL,
  started_at INTEGER NOT NULL,
  json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/** Opens (once per app run) the plugin database and applies the schema. */
export function openFitDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(FIT_DATABASE_NAME);
      await db.execAsync(SCHEMA);
      const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      const current = version?.user_version ?? 0;
      if (current < SCHEMA_VERSION) {
        await db.withTransactionAsync(async () => {
          // v1 is the initial schema; future migrations add steps here.
          await db.execAsync(`PRAGMA user_version = ${SCHEMA_VERSION}`);
        });
      }
      return db;
    })();
  }
  return dbPromise;
}

/** Test/uninstall hook: drops the cached connection (the file stays until deleted). */
export async function closeFitDatabase(): Promise<void> {
  if (!dbPromise) return;
  const db = await dbPromise.catch(() => null);
  dbPromise = null;
  await db?.closeAsync().catch(() => {});
}

/** Deletes the database file (uninstall). Call after closeFitDatabase. */
export async function deleteFitDatabase(): Promise<void> {
  await closeFitDatabase();
  await SQLite.deleteDatabaseAsync(FIT_DATABASE_NAME).catch(() => {});
}

/* --------------------------------- mapping --------------------------------- */

type MealRow = { id: string; day: string; created_at: number; title: string | null; photo_uri: string | null };
type ItemRow = {
  id: string;
  meal_id: string;
  name: string;
  grams: number;
  confidence: string;
  product_json: string | null;
  manual_json: string | null;
};

function parseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function rowToItem(row: ItemRow): MealItem {
  return {
    id: row.id,
    name: row.name,
    grams: row.grams,
    confidence: row.confidence === 'low' || row.confidence === 'high' ? row.confidence : 'medium',
    product: parseJson<FoodProduct>(row.product_json),
    manualPer100: parseJson<FitMacros>(row.manual_json),
  };
}

/* ---------------------------------- meals ---------------------------------- */

export async function saveMeal(db: SQLite.SQLiteDatabase, meal: Meal): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync(
      'INSERT INTO meals (id, day, created_at, title, photo_uri) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET day = excluded.day, title = excluded.title, photo_uri = excluded.photo_uri',
      meal.id,
      meal.day,
      meal.createdAt,
      meal.title ?? null,
      meal.photoUri ?? null,
    );
    await txn.runAsync('DELETE FROM meal_items WHERE meal_id = ?', meal.id);
    for (const item of meal.items) {
      await txn.runAsync(
        'INSERT INTO meal_items (id, meal_id, name, grams, confidence, product_json, manual_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
        item.id,
        meal.id,
        item.name,
        item.grams,
        item.confidence,
        item.product ? JSON.stringify(item.product) : null,
        item.manualPer100 ? JSON.stringify(item.manualPer100) : null,
      );
    }
  });
}

export async function listMeals(db: SQLite.SQLiteDatabase, day: string): Promise<Meal[]> {
  const mealRows = await db.getAllAsync<MealRow>('SELECT * FROM meals WHERE day = ? ORDER BY created_at ASC', day);
  if (mealRows.length === 0) return [];
  const itemRows = await db.getAllAsync<ItemRow>(
    'SELECT * FROM meal_items WHERE meal_id IN (SELECT id FROM meals WHERE day = ?)',
    day,
  );
  const byMeal = new Map<string, MealItem[]>();
  for (const row of itemRows) {
    const list = byMeal.get(row.meal_id) ?? [];
    list.push(rowToItem(row));
    byMeal.set(row.meal_id, list);
  }
  return mealRows.map((row) => ({
    id: row.id,
    day: row.day,
    createdAt: row.created_at,
    title: row.title ?? undefined,
    photoUri: row.photo_uri ?? undefined,
    items: byMeal.get(row.id) ?? [],
  }));
}

export async function deleteMeal(db: SQLite.SQLiteDatabase, mealID: string): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.runAsync('DELETE FROM meal_items WHERE meal_id = ?', mealID);
    await txn.runAsync('DELETE FROM meals WHERE id = ?', mealID);
  });
}

/* ------------------------------- product cache ------------------------------ */

export type CachedProduct = { product: FoodProduct | null; fetchedAt: number; hits: number };

export async function getCachedProduct(db: SQLite.SQLiteDatabase, key: string): Promise<CachedProduct | null> {
  const row = await db.getFirstAsync<{ product_json: string; fetched_at: number; hits: number }>(
    'SELECT product_json, fetched_at, hits FROM product_cache WHERE key = ?',
    key,
  );
  if (!row) return null;
  const product = row.product_json ? parseJson<FoodProduct>(row.product_json) : null;
  return { product, fetchedAt: row.fetched_at, hits: row.hits };
}

export async function putCachedProduct(db: SQLite.SQLiteDatabase, key: string, product: FoodProduct | null, now: number): Promise<void> {
  await db.runAsync(
    'INSERT INTO product_cache (key, product_json, fetched_at, hits) VALUES (?, ?, ?, 0) ON CONFLICT(key) DO UPDATE SET product_json = excluded.product_json, fetched_at = excluded.fetched_at',
    key,
    product ? JSON.stringify(product) : null,
    now,
  );
}

export async function bumpProductHit(db: SQLite.SQLiteDatabase, key: string): Promise<void> {
  await db.runAsync('UPDATE product_cache SET hits = hits + 1 WHERE key = ?', key);
}

export async function allCachedProducts(db: SQLite.SQLiteDatabase): Promise<CachedProduct[]> {
  const rows = await db.getAllAsync<{ product_json: string; fetched_at: number; hits: number }>(
    'SELECT product_json, fetched_at, hits FROM product_cache',
  );
  const out: CachedProduct[] = [];
  for (const row of rows) {
    const product = row.product_json ? parseJson<FoodProduct>(row.product_json) : null;
    out.push({ product, fetchedAt: row.fetched_at, hits: row.hits });
  }
  return out;
}

export async function getSearchBudget(db: SQLite.SQLiteDatabase, day: string): Promise<number> {
  const row = await db.getFirstAsync<{ used: number }>('SELECT used FROM search_budget WHERE day = ?', day);
  return row?.used ?? 0;
}

export async function bumpSearchBudget(db: SQLite.SQLiteDatabase, day: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO search_budget (day, used) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET used = used + 1',
    day,
  );
}

/* ---------------------------------- plans ---------------------------------- */

export async function savePlan(db: SQLite.SQLiteDatabase, plan: TrainingPlan): Promise<void> {
  await db.runAsync(
    'INSERT INTO plans (id, built_in, json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET built_in = excluded.built_in, json = excluded.json',
    plan.id,
    plan.builtIn ? 1 : 0,
    JSON.stringify(plan),
  );
}

export async function listPlans(db: SQLite.SQLiteDatabase): Promise<TrainingPlan[]> {
  const rows = await db.getAllAsync<{ json: string }>('SELECT json FROM plans ORDER BY rowid ASC');
  const plans: TrainingPlan[] = [];
  for (const row of rows) {
    const plan = parseJson<TrainingPlan>(row.json);
    if (plan) plans.push(plan);
  }
  return plans;
}

export async function deletePlan(db: SQLite.SQLiteDatabase, planID: string): Promise<void> {
  await db.runAsync('DELETE FROM plans WHERE id = ?', planID);
}

/* --------------------------------- workouts -------------------------------- */

export async function saveWorkout(db: SQLite.SQLiteDatabase, session: WorkoutSession): Promise<void> {
  await db.runAsync(
    'INSERT INTO workouts (id, started_at, json) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET started_at = excluded.started_at, json = excluded.json',
    session.id,
    session.startedAt,
    JSON.stringify(session),
  );
}

export async function listWorkouts(db: SQLite.SQLiteDatabase): Promise<WorkoutSession[]> {
  const rows = await db.getAllAsync<{ json: string }>('SELECT json FROM workouts ORDER BY started_at ASC');
  const out: WorkoutSession[] = [];
  for (const row of rows) {
    const session = parseJson<WorkoutSession>(row.json);
    if (session) out.push(session);
  }
  return out;
}

/* --------------------------------- settings -------------------------------- */

export async function getGoals(db: SQLite.SQLiteDatabase): Promise<FitGoals> {
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key = 'goals'");
  const goals = parseJson<Partial<FitGoals>>(row?.value ?? null);
  if (!goals) return { ...DEFAULT_GOALS };
  return {
    kcal: Number.isFinite(goals.kcal) && (goals.kcal as number) > 0 ? (goals.kcal as number) : DEFAULT_GOALS.kcal,
    protein: Number.isFinite(goals.protein) && (goals.protein as number) > 0 ? (goals.protein as number) : DEFAULT_GOALS.protein,
    fat: Number.isFinite(goals.fat) && (goals.fat as number) > 0 ? (goals.fat as number) : DEFAULT_GOALS.fat,
    carbs: Number.isFinite(goals.carbs) && (goals.carbs as number) > 0 ? (goals.carbs as number) : DEFAULT_GOALS.carbs,
  };
}

export async function setGoals(db: SQLite.SQLiteDatabase, goals: FitGoals): Promise<void> {
  await db.runAsync(
    "INSERT INTO settings (key, value) VALUES ('goals', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    JSON.stringify(goals),
  );
}

/** Arbitrary plugin setting (e.g. the Fit chat session id). */
export async function getSetting(db: SQLite.SQLiteDatabase, key: string): Promise<string | null> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(db: SQLite.SQLiteDatabase, key: string, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

export async function deleteSetting(db: SQLite.SQLiteDatabase, key: string): Promise<void> {
  await db.runAsync('DELETE FROM settings WHERE key = ?', key);
}

/** Raw JSON of the daily water log (see domain/water.ts). */
export async function getWaterLogRaw(db: SQLite.SQLiteDatabase): Promise<string | null> {
  return getSetting(db, 'waterLog');
}

export async function saveWaterLogRaw(db: SQLite.SQLiteDatabase, raw: string): Promise<void> {
  await setSetting(db, 'waterLog', raw);
}

/** Saved body profile used by the BMI / calorie calculator (null when not set). */
export async function getBodyProfile(db: SQLite.SQLiteDatabase): Promise<BodyProfile | null> {
  return parseBodyProfile(await getSetting(db, 'bodyProfile'));
}

export async function saveBodyProfile(db: SQLite.SQLiteDatabase, profile: BodyProfile): Promise<void> {
  await setSetting(db, 'bodyProfile', JSON.stringify(profile));
}

/** Saved weighings, sorted by day (one entry per day). */
export async function getWeightLog(db: SQLite.SQLiteDatabase): Promise<WeightEntry[]> {
  return parseWeightLog(await getSetting(db, 'weightLog'));
}

export async function saveWeightLog(db: SQLite.SQLiteDatabase, entries: WeightEntry[]): Promise<void> {
  await setSetting(db, 'weightLog', JSON.stringify(entries));
}

/** Stored 7-day meal plan (single active plan, JSON in settings). */
export async function getMealPlan(db: SQLite.SQLiteDatabase): Promise<MealPlan | null> {
  const raw = await getSetting(db, 'mealPlan');
  return parseStoredMealPlan(raw);
}

export async function saveMealPlan(db: SQLite.SQLiteDatabase, plan: MealPlan): Promise<void> {
  await setSetting(db, 'mealPlan', JSON.stringify(plan));
}

export async function deleteMealPlan(db: SQLite.SQLiteDatabase): Promise<void> {
  await deleteSetting(db, 'mealPlan');
}

/** Active EVE Coach day plan (single plan per day, JSON in settings). */
export async function getCoachPlan(db: SQLite.SQLiteDatabase): Promise<CoachPlan | null> {
  const raw = await getSetting(db, 'coachPlan');
  return parseStoredCoachPlan(raw);
}

export async function saveCoachPlan(db: SQLite.SQLiteDatabase, plan: CoachPlan): Promise<void> {
  await setSetting(db, 'coachPlan', JSON.stringify(plan));
}

export async function deleteCoachPlan(db: SQLite.SQLiteDatabase): Promise<void> {
  await deleteSetting(db, 'coachPlan');
}