/**
 * Body profile and energy calculator for EVE Fit — pure functions only.
 *
 * BMI uses the WHO adult cut-offs, BMR uses the Mifflin-St Jeor equation and
 * TDEE applies a standard activity multiplier. Daily calories and macros are
 * derived locally; the chat model only quotes these numbers from the context
 * block and never estimates them on its own. The calculator is informational
 * and does not replace medical advice.
 */
import { roundMacros } from './nutrition';
import type { FitGoals, FitMacros } from './types';

export type BiologicalSex = 'female' | 'male';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active';
export type BodyGoal = 'lose' | 'maintain' | 'gain';
export type BmiCategory = 'underweight' | 'normal' | 'overweight' | 'obesity';

export type BodyProfile = {
  sex: BiologicalSex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: BodyGoal;
};

/** One saved weighing (one entry per day; the newest wins). */
export type WeightEntry = {
  id: string;
  /** Local day key, YYYY-MM-DD. */
  day: string;
  weightKg: number;
  createdAt: number;
};

export const DEFAULT_BODY_PROFILE: BodyProfile = {
  sex: 'male',
  age: 30,
  heightCm: 175,
  weightKg: 75,
  activity: 'moderate',
  goal: 'maintain',
};

export const SEX_LABELS: Record<BiologicalSex, string> = {
  female: 'kobieta',
  male: 'mężczyzna',
};

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'siedzący (praca biurowa, brak treningu)',
  light: 'lekki (1–2 treningi w tygodniu)',
  moderate: 'umiarkowany (3–4 treningi w tygodniu)',
  active: 'aktywny (5–6 treningów w tygodniu)',
  very_active: 'bardzo aktywny (codzienny trening, praca fizyczna)',
};

export const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const BODY_GOAL_LABELS: Record<BodyGoal, string> = {
  lose: 'redukcja masy',
  maintain: 'utrzymanie masy',
  gain: 'budowa masy',
};

export const BMI_CATEGORY_LABELS: Record<BmiCategory, string> = {
  underweight: 'niedowaga',
  normal: 'prawidłowa masa',
  overweight: 'nadwaga',
  obesity: 'otyłość',
};

export type BodyCalculation = {
  bmi: number;
  bmiCategory: BmiCategory;
  /** Healthy weight range for the height (BMI 18.5–24.9). */
  healthyWeightMinKg: number;
  healthyWeightMaxKg: number;
  /** Mifflin-St Jeor basal metabolic rate, kcal/day. */
  bmr: number;
  /** Total daily energy expenditure, kcal/day. */
  tdee: number;
  /** Daily calorie target after the goal adjustment, kcal/day. */
  targetKcal: number;
  /** kcal below (negative) or above (positive) maintenance per day. */
  deltaKcal: number;
  /** Rough weekly weight change implied by the calorie delta, kg/week. */
  weeklyChangeKg: number;
  /** Daily macro targets derived from the calorie target and body weight. */
  macros: FitGoals;
  /** Daily water hint, ml (30 ml per kg, clamped to 1500–4000). */
  waterMl: number;
};

/** BMI for a weight (kg) and height (cm); 0 for invalid input. */
export function bmi(weightKg: number, heightCm: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm) || weightKg <= 0 || heightCm <= 0) return 0;
  const meters = heightCm / 100;
  return weightKg / (meters * meters);
}

export function bmiCategory(value: number): BmiCategory {
  if (value < 18.5) return 'underweight';
  if (value < 25) return 'normal';
  if (value < 30) return 'overweight';
  return 'obesity';
}

/** Mifflin-St Jeor BMR (kcal/day); 0 for invalid input. */
export function bmrMifflinStJeor(profile: Pick<BodyProfile, 'sex' | 'age' | 'heightCm' | 'weightKg'>): number {
  const { sex, age, heightCm, weightKg } = profile;
  if (!Number.isFinite(age) || !Number.isFinite(heightCm) || !Number.isFinite(weightKg)) return 0;
  if (age <= 0 || heightCm <= 0 || weightKg <= 0) return 0;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'male' ? base + 5 : base - 161;
}

/** Basic sanity check for user-entered values (used by the form and parser). */
export function isValidBodyProfile(profile: BodyProfile): boolean {
  return (
    (profile.sex === 'female' || profile.sex === 'male') &&
    Number.isFinite(profile.age) &&
    profile.age >= 18 &&
    profile.age <= 100 &&
    Number.isFinite(profile.heightCm) &&
    profile.heightCm >= 100 &&
    profile.heightCm <= 250 &&
    Number.isFinite(profile.weightKg) &&
    profile.weightKg >= 30 &&
    profile.weightKg <= 300 &&
    profile.activity in ACTIVITY_MULTIPLIERS &&
    profile.goal in BODY_GOAL_LABELS
  );
}

/**
 * Full calculation: BMI + category, healthy weight range, BMR, TDEE, goal
 * adjusted calorie target (safe floor 1200 kcal for women / 1500 kcal for men)
 * and macro split (protein per kg, fat 25% of kcal, carbs from the remainder).
 */
export function calculateBody(profile: BodyProfile): BodyCalculation {
  const heightM = profile.heightCm / 100;
  const bmiValue = bmi(profile.weightKg, profile.heightCm);
  const category = bmiCategory(bmiValue);
  const bmr = bmrMifflinStJeor(profile);
  const tdee = bmr * (ACTIVITY_MULTIPLIERS[profile.activity] ?? 1.2);

  let target = tdee;
  if (profile.goal === 'lose') target = tdee * 0.85;
  else if (profile.goal === 'gain') target = tdee * 1.1;
  const floor = profile.sex === 'female' ? 1200 : 1500;
  target = Math.max(floor, target);
  const targetKcal = Math.round(target);
  const deltaKcal = targetKcal - Math.round(tdee);

  // Protein g/kg of body weight, fat 25% kcal, carbs fill the rest.
  const proteinPerKg = profile.goal === 'maintain' ? 1.6 : 1.8;
  const proteinG = profile.weightKg * proteinPerKg;
  const fatG = (targetKcal * 0.25) / 9;
  const carbsKcal = Math.max(0, targetKcal - proteinG * 4 - fatG * 9);
  const carbsG = carbsKcal / 4;
  const rawMacros: FitMacros = {
    kcal: targetKcal,
    protein: proteinG,
    fat: fatG,
    carbs: carbsG,
  };
  const rounded = roundMacros(rawMacros);
  const macros: FitGoals = {
    kcal: targetKcal,
    protein: Math.max(1, Math.round(rounded.protein)),
    fat: Math.max(1, Math.round(rounded.fat)),
    carbs: Math.max(1, Math.round(rounded.carbs)),
  };

  return {
    bmi: Math.round(bmiValue * 10) / 10,
    bmiCategory: category,
    healthyWeightMinKg: Math.round(18.5 * heightM * heightM * 10) / 10,
    healthyWeightMaxKg: Math.round(24.9 * heightM * heightM * 10) / 10,
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    targetKcal,
    deltaKcal,
    weeklyChangeKg: Math.round(((deltaKcal * 7) / 7700) * 100) / 100,
    macros,
    waterMl: Math.max(1500, Math.min(4000, Math.round((profile.weightKg * 30) / 50) * 50)),
  };
}

/** Parses a stored body profile; returns null when missing or out of range. */
export function parseBodyProfile(raw: string | null | undefined): BodyProfile | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<BodyProfile>;
    const profile: BodyProfile = {
      sex: data.sex === 'female' ? 'female' : 'male',
      age: Number(data.age),
      heightCm: Number(data.heightCm),
      weightKg: Number(data.weightKg),
      activity: (data.activity ?? 'moderate') as ActivityLevel,
      goal: (data.goal ?? 'maintain') as BodyGoal,
    };
    return isValidBodyProfile(profile) ? profile : null;
  } catch {
    return null;
  }
}

/** Parses the saved weighing history, dropping malformed entries. */
export function parseWeightLog(raw: string | null | undefined): WeightEntry[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    const out: WeightEntry[] = [];
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Partial<WeightEntry>;
      if (
        typeof entry.day === 'string' &&
        typeof entry.weightKg === 'number' &&
        Number.isFinite(entry.weightKg) &&
        entry.weightKg >= 30 &&
        entry.weightKg <= 300
      ) {
        out.push({
          id: typeof entry.id === 'string' ? entry.id : `w-${entry.day}`,
          day: entry.day,
          weightKg: entry.weightKg,
          createdAt: typeof entry.createdAt === 'number' ? entry.createdAt : 0,
        });
      }
    }
    return sortWeightLog(out);
  } catch {
    return [];
  }
}

export function sortWeightLog(entries: WeightEntry[]): WeightEntry[] {
  return [...entries].sort((a, b) => a.day.localeCompare(b.day));
}

/** Adds or replaces the weighing for the same day and keeps the log sorted. */
export function upsertWeightEntry(entries: WeightEntry[], entry: WeightEntry): WeightEntry[] {
  return sortWeightLog([...entries.filter((item) => item.day !== entry.day), entry]);
}

/**
 * Net weight change over the last `days` days (or all entries when null).
 * Returns null when there is nothing to compare.
 */
export function weightChange(entries: WeightEntry[], days?: number): { from: WeightEntry; to: WeightEntry; deltaKg: number } | null {
  const sorted = sortWeightLog(entries);
  if (sorted.length < 2) return null;
  const to = sorted[sorted.length - 1]!;
  let from = sorted[0]!;
  if (days !== undefined) {
    const cutoff = new Date(`${to.day}T12:00:00`);
    cutoff.setDate(cutoff.getDate() - days);
    const limit = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    const candidates = sorted.filter((entry) => entry.day <= to.day && entry.day >= limit);
    from = candidates[0] ?? to;
  }
  if (from.id === to.id && from.day === to.day) return null;
  return {
    from,
    to,
    deltaKg: Math.round((to.weightKg - from.weightKg) * 10) / 10,
  };
}
