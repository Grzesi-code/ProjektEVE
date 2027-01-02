/** EVE Fit domain types — pure data, no React Native, no SQLite. */

/** Recognition confidence reported by the vision model (or assigned by matching). */
export type FitConfidence = 'low' | 'medium' | 'high';

/** Nutrition values, always per 100 g of product. */
export type FitMacros = {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
};

export const ZERO_MACROS: FitMacros = { kcal: 0, protein: 0, fat: 0, carbs: 0 };

/** Where a product's numbers come from. Values are never invented by the model. */
export type ProductSource = 'openfoodfacts' | 'usda' | 'manual' | 'local' | 'cache';

/** A product from a nutrition database (or a manual entry). */
export type FoodProduct = {
  id: string;
  name: string;
  brand?: string;
  source: ProductSource;
  sourceUrl?: string;
  per100: FitMacros;
};

/** One ingredient/food inside a meal. */
export type MealItem = {
  id: string;
  name: string;
  grams: number;
  confidence: FitConfidence;
  /** Matched product (numbers source); null for manual items without a database match. */
  product?: FoodProduct | null;
  /** Manual per-100 g values used when no product matched. */
  manualPer100?: FitMacros | null;
};

/** A logged meal: a title plus its items. */
export type Meal = {
  id: string;
  /** Local day key, YYYY-MM-DD. */
  day: string;
  createdAt: number;
  title?: string;
  /** URI of a photo the user chose to keep; undefined when the photo was discarded. */
  photoUri?: string;
  items: MealItem[];
};

/** Daily nutrition target set by the user in the Fit profile. */
export type FitGoals = FitMacros;

export const DEFAULT_GOALS: FitGoals = { kcal: 2200, protein: 110, fat: 75, carbs: 250 };

/** Aggregated totals for one day versus the goals. */
export type DayBalance = {
  day: string;
  totals: FitMacros;
  goals: FitGoals;
  /** goals minus totals; negative means over the goal. */
  remaining: FitMacros;
  /** kcal progress toward the goal, 0..1 (can exceed 1 when over). */
  progress: number;
};

/** One recognized ingredient before product matching. */
export type RecognizedItem = {
  name: string;
  grams: number;
  confidence: FitConfidence;
  /** Other products the model considered for this item (for the configurator). */
  alternatives?: string[];
};

/** One full interpretation of the photographed meal suggested by the model. */
export type RecognitionOption = {
  name: string;
  items: RecognizedItem[];
};

/** Parsed vision-model output for a meal photo. */
export type RecognitionResult = {
  /** Suggested dish name, e.g. "Pierś z kurczaka z ryżem". */
  dish?: string;
  /** Overall certainty of the recognition; medium/low triggers a clarifying question. */
  confidence?: FitConfidence;
  /** Short question the model asks when it is not sure what is in the meal. */
  question?: string;
  items: RecognizedItem[];
  /** Up to three alternative interpretations/options for the configurator. */
  options?: RecognitionOption[];
};

/* ------------------------------ training ------------------------------ */

export type TrainingExercise = {
  id: string;
  name: string;
  sets: number;
  /** Rep range shown to the user, e.g. "8–12". */
  reps: string;
  /** Rest after the set, seconds. */
  restSec: number;
  technique?: string;
};

export type TrainingDay = {
  id: string;
  name: string;
  exercises: TrainingExercise[];
};

export type TrainingPlan = {
  id: string;
  name: string;
  description?: string;
  builtIn: boolean;
  days: TrainingDay[];
};

/** One completed (or skipped) set inside a workout session. */
export type WorkoutSetLog = {
  exerciseId: string;
  setIndex: number;
  done: boolean;
  weightKg?: number;
  reps?: number;
};

/** A finished (or in-progress) training session stored in the history. */
export type WorkoutSession = {
  id: string;
  planId?: string;
  dayName?: string;
  /** Local day key, YYYY-MM-DD. */
  date: string;
  startedAt: number;
  finishedAt?: number;
  sets: WorkoutSetLog[];
};