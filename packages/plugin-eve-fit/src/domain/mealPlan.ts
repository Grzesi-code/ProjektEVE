/**
 * Meal planning domain - pure functions only (no React Native, no SQLite).
 *
 * The model never invents nutrition numbers. It may only arrange recipes from
 * the local catalog (built from local per-100 g values) and suggest meal times,
 * a short summary and practical tips. All kcal/macros are computed here from
 * the recipe ingredients. Without the model a deterministic local generator
 * builds the same 7-day structure.
 */
import { dayKey, macrosForGrams, roundMacros, sumMacros } from './nutrition';
import type { FitGoals, FitMacros, Meal, MealItem } from './types';

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export const SLOT_LABELS: Record<MealSlot, string> = {
  breakfast: 'Śniadanie',
  lunch: 'Obiad',
  dinner: 'Kolacja',
  snack: 'Przekąska',
};

export type Allergen = 'gluten' | 'lactose' | 'nuts' | 'eggs' | 'fish' | 'meat' | 'pork';

export const AVOID_OPTIONS: Array<{ id: Allergen; label: string }> = [
  { id: 'gluten', label: 'gluten' },
  { id: 'lactose', label: 'laktoza' },
  { id: 'nuts', label: 'orzechy' },
  { id: 'eggs', label: 'jaja' },
  { id: 'fish', label: 'ryby' },
  { id: 'meat', label: 'mięso' },
  { id: 'pork', label: 'wieprzowina' },
];

export type PlanGoal = 'lose' | 'maintain' | 'gain' | 'energy';
export type DietKind = 'any' | 'vegetarian' | 'vegan' | 'pescatarian' | 'lowcarb' | 'highprotein';
export type CookingTime = 'quick' | 'medium' | 'any';
export type BudgetLevel = 'low' | 'medium' | 'any';
export type TrainingTime = 'morning' | 'afternoon' | 'evening' | 'none';
export type SweetsLevel = 'rarely' | 'sometimes' | 'often';

export const GOAL_LABELS: Record<PlanGoal, string> = {
  lose: 'redukcja',
  maintain: 'utrzymanie masy',
  gain: 'budowa masy',
  energy: 'więcej energii',
};

export const DIET_LABELS: Record<DietKind, string> = {
  any: 'bez ograniczeń',
  vegetarian: 'wegetariańska',
  vegan: 'wegańska',
  pescatarian: 'peskatariańska',
  lowcarb: 'low-carb',
  highprotein: 'wysokobiałkowa',
};

export const COOKING_LABELS: Record<CookingTime, string> = {
  quick: 'do 15 minut',
  medium: 'do 30 minut',
  any: 'bez ograniczeń',
};

export const BUDGET_LABELS: Record<BudgetLevel, string> = {
  low: 'oszczędny',
  medium: 'średni',
  any: 'bez ograniczeń',
};

export const TRAINING_LABELS: Record<TrainingTime, string> = {
  morning: 'rano',
  afternoon: 'po południu',
  evening: 'wieczorem',
  none: 'brak treningu',
};

export const SWEETS_LABELS: Record<SweetsLevel, string> = {
  rarely: 'rzadko',
  sometimes: 'od czasu do czasu',
  often: 'często',
};

export const WEEKDAY_SHORT = ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Nd'] as const;
export const WEEKDAY_FULL = [
  'Poniedziałek',
  'Wtorek',
  'Środa',
  'Czwartek',
  'Piątek',
  'Sobota',
  'Niedziela',
] as const;

export type MealSurveyAnswers = {
  goal: PlanGoal;
  diet: DietKind;
  mealsPerDay: 3 | 4 | 5;
  /** HH:MM of the first meal. */
  firstMeal: string;
  /** HH:MM of the last meal. */
  lastMeal: string;
  cookingTime: CookingTime;
  budget: BudgetLevel;
  trainingTime: TrainingTime;
  avoid: Allergen[];
  sweets: SweetsLevel;
  notes?: string;
};

export const DEFAULT_MEAL_SURVEY: MealSurveyAnswers = {
  goal: 'maintain',
  diet: 'any',
  mealsPerDay: 4,
  firstMeal: '07:30',
  lastMeal: '20:00',
  cookingTime: 'medium',
  budget: 'medium',
  trainingTime: 'none',
  avoid: [],
  sweets: 'sometimes',
  notes: '',
};

export type PlanIngredient = {
  name: string;
  grams: number;
  per100: FitMacros;
};

export type PlanRecipe = {
  id: string;
  name: string;
  description: string;
  slots: MealSlot[];
  allergens: Allergen[];
  tags: Array<'quick' | 'budget' | 'highprotein' | 'lowcarb' | 'vegetarian' | 'vegan'>;
  prepMin: number;
  ingredients: PlanIngredient[];
  steps: string[];
};

export type PlannedMeal = {
  id: string;
  slot: MealSlot;
  time: string;
  recipeId: string;
  title: string;
  description: string;
  ingredients: PlanIngredient[];
  steps: string[];
  prepMin: number;
  macros: FitMacros;
};

export type MealPlanDay = {
  /** 0 = Monday ... 6 = Sunday */
  weekday: number;
  meals: PlannedMeal[];
  totals: FitMacros;
};

export type MealPlan = {
  version: 1;
  id: string;
  createdAt: number;
  answers: MealSurveyAnswers;
  source: 'ai' | 'local';
  summary: string;
  days: MealPlanDay[];
  tips: string[];
  hydrationMl: number;
  remindersEnabled: boolean;
};

export type MealOccurrence = {
  id: string;
  dateKey: string;
  weekday: number;
  meal: PlannedMeal;
  at: number;
};

/* --------------------------------- helpers --------------------------------- */

export function normalizeTime(value: string | undefined | null, fallback = '08:00'): string {
  const match = /^(\d{1,2})[:.](\d{2})$/.exec((value ?? '').trim());
  if (!match) return fallback;
  const hours = Number.parseInt(match[1]!, 10);
  const minutes = Number.parseInt(match[2]!, 10);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || hours > 23 || minutes > 59) return fallback;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

export function timeToMinutes(time: string): number {
  const [h, m] = normalizeTime(time, '00:00').split(':').map((part) => Number.parseInt(part, 10));
  return (h ?? 0) * 60 + (m ?? 0);
}

export function minutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(minutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizeSurveyAnswers(input: Partial<MealSurveyAnswers> | null | undefined): MealSurveyAnswers {
  const source = input ?? {};
  return {
    goal: (['lose', 'maintain', 'gain', 'energy'] as const).includes(source.goal as PlanGoal)
      ? (source.goal as PlanGoal)
      : DEFAULT_MEAL_SURVEY.goal,
    diet: (['any', 'vegetarian', 'vegan', 'pescatarian', 'lowcarb', 'highprotein'] as const).includes(
      source.diet as DietKind,
    )
      ? (source.diet as DietKind)
      : DEFAULT_MEAL_SURVEY.diet,
    mealsPerDay: source.mealsPerDay === 3 || source.mealsPerDay === 5 ? source.mealsPerDay : source.mealsPerDay === 4 ? 4 : DEFAULT_MEAL_SURVEY.mealsPerDay,
    firstMeal: normalizeTime(source.firstMeal, DEFAULT_MEAL_SURVEY.firstMeal),
    lastMeal: normalizeTime(source.lastMeal, DEFAULT_MEAL_SURVEY.lastMeal),
    cookingTime: (['quick', 'medium', 'any'] as const).includes(source.cookingTime as CookingTime)
      ? (source.cookingTime as CookingTime)
      : DEFAULT_MEAL_SURVEY.cookingTime,
    budget: (['low', 'medium', 'any'] as const).includes(source.budget as BudgetLevel)
      ? (source.budget as BudgetLevel)
      : DEFAULT_MEAL_SURVEY.budget,
    trainingTime: (['morning', 'afternoon', 'evening', 'none'] as const).includes(
      source.trainingTime as TrainingTime,
    )
      ? (source.trainingTime as TrainingTime)
      : DEFAULT_MEAL_SURVEY.trainingTime,
    avoid: Array.isArray(source.avoid)
      ? AVOID_OPTIONS.map((option) => option.id).filter((id) => source.avoid!.includes(id))
      : [],
    sweets: (['rarely', 'sometimes', 'often'] as const).includes(source.sweets as SweetsLevel)
      ? (source.sweets as SweetsLevel)
      : DEFAULT_MEAL_SURVEY.sweets,
    notes: typeof source.notes === 'string' ? source.notes.trim().slice(0, 500) : '',
  };
}

/** Slot template for the chosen number of meals. */
export function slotPattern(mealsPerDay: 3 | 4 | 5): MealSlot[] {
  if (mealsPerDay === 3) return ['breakfast', 'lunch', 'dinner'];
  if (mealsPerDay === 5) return ['breakfast', 'snack', 'lunch', 'snack', 'dinner'];
  return ['breakfast', 'lunch', 'snack', 'dinner'];
}

/** Evenly spaced meal times between the first and last meal, rounded to 5 minutes. */
export function suggestMealTimes(answers: MealSurveyAnswers): string[] {
  const pattern = slotPattern(answers.mealsPerDay);
  const start = timeToMinutes(answers.firstMeal);
  let end = timeToMinutes(answers.lastMeal);
  if (end <= start) end = Math.min(23 * 60 + 30, start + 10 * 60);
  if (pattern.length <= 1) return [minutesToTime(start)];
  const out: string[] = [];
  let previous = -1;
  for (let i = 0; i < pattern.length; i += 1) {
    const raw = start + ((end - start) * i) / (pattern.length - 1);
    const rounded = Math.min(end, Math.max(start, Math.round(raw / 5) * 5));
    const monotonic = Math.max(rounded, previous + 5 > end ? previous : previous + 5);
    const value = i === pattern.length - 1 ? end : Math.min(end, monotonic);
    out.push(minutesToTime(value));
    previous = value;
  }
  return out;
}

/** 0 = Monday ... 6 = Sunday for a local day key (YYYY-MM-DD). */
export function weekdayIndexFromDayKey(day: string): number {
  const parsed = new Date(`${day}T12:00:00`);
  if (!Number.isFinite(parsed.getTime())) return 0;
  return weekdayFromDate(parsed);
}

export function weekdayFromDate(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/** Slot suggested for an unplanned snack/meal at a given time of day. */
export function suggestedSlotForTime(now: Date): MealSlot {
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < 10 * 60 + 30) return 'breakfast';
  if (minutes < 15 * 60) return 'lunch';
  if (minutes < 17 * 60 + 30) return 'snack';
  return 'dinner';
}

export function recipeMacros(recipe: PlanRecipe): FitMacros {
  return sumMacros(recipe.ingredients.map((ingredient) => macrosForGrams(ingredient.per100, ingredient.grams)));
}

export function recipeAllowed(recipe: PlanRecipe, answers: MealSurveyAnswers): boolean {
  if (answers.avoid.some((allergen) => recipe.allergens.includes(allergen))) return false;
  const has = (allergen: Allergen) => recipe.allergens.includes(allergen);
  switch (answers.diet) {
    case 'vegetarian':
      if (has('meat') || has('fish')) return false;
      break;
    case 'vegan':
      if (has('meat') || has('fish') || has('eggs') || has('lactose')) return false;
      break;
    case 'pescatarian':
      if (has('meat')) return false;
      break;
    case 'lowcarb': {
      const macros = recipeMacros(recipe);
      if (macros.carbs > 35) return false;
      break;
    }
    case 'highprotein': {
      const macros = recipeMacros(recipe);
      if (macros.protein < 22) return false;
      break;
    }
    case 'any':
      break;
  }
  return true;
}

function scoreRecipe(recipe: PlanRecipe, answers: MealSurveyAnswers, goals: FitGoals): number {
  const macros = recipeMacros(recipe);
  let score = 0;
  if (answers.budget === 'low' && recipe.tags.includes('budget')) score += 3;
  if (answers.cookingTime === 'quick' && recipe.prepMin <= 15) score += 3;
  if (answers.cookingTime === 'medium' && recipe.prepMin <= 30) score += 2;
  if (answers.diet === 'highprotein' && recipe.tags.includes('highprotein')) score += 2;
  if (answers.diet === 'lowcarb' && recipe.tags.includes('lowcarb')) score += 2;
  if (answers.goal === 'lose') {
    if (macros.protein >= 25) score += 2;
    if (macros.kcal <= 550) score += 1;
    if (macros.kcal > 750) score -= 2;
  } else if (answers.goal === 'gain') {
    if (macros.kcal >= 600) score += 2;
    if (macros.protein >= 25) score += 1;
  } else if (answers.goal === 'energy') {
    if (macros.carbs >= 50) score += 1;
    if (macros.kcal >= 450) score += 1;
  }
  // Gentle nudge toward the user's daily protein target.
  if (goals.protein >= 110 && macros.protein >= 25) score += 1;
  return score;
}

export function filterRecipesForSlot(
  slot: MealSlot,
  answers: MealSurveyAnswers,
  recipes: PlanRecipe[],
  goals: FitGoals,
): PlanRecipe[] {
  let pool = recipes.filter((recipe) => recipe.slots.includes(slot) && recipeAllowed(recipe, answers));
  if (pool.length === 0) pool = recipes.filter((recipe) => recipe.slots.includes(slot));
  return [...pool].sort(
    (a, b) => scoreRecipe(b, answers, goals) - scoreRecipe(a, answers, goals) || a.id.localeCompare(b.id),
  );
}

function surveySeed(answers: MealSurveyAnswers): number {
  const key = `${answers.goal}|${answers.diet}|${answers.trainingTime}|${answers.firstMeal}`;
  let sum = 0;
  for (let i = 0; i < key.length; i += 1) sum += key.charCodeAt(i);
  return sum;
}

function buildPlannedMeal(
  weekday: number,
  index: number,
  slot: MealSlot,
  time: string,
  recipe: PlanRecipe,
): PlannedMeal {
  return {
    id: `d${weekday}-m${index}`,
    slot,
    time,
    recipeId: recipe.id,
    title: recipe.name,
    description: recipe.description,
    ingredients: recipe.ingredients.map((ingredient) => ({ ...ingredient, per100: { ...ingredient.per100 } })),
    steps: [...recipe.steps],
    prepMin: recipe.prepMin,
    macros: roundMacros(recipeMacros(recipe)),
  };
}

function pickRecipe(
  pool: PlanRecipe[],
  offset: number,
  usedToday: Set<string>,
  previousSameIndex: string | undefined,
): PlanRecipe {
  for (let attempt = 0; attempt < pool.length; attempt += 1) {
    const candidate = pool[(offset + attempt) % pool.length]!;
    if (!usedToday.has(candidate.id) && candidate.id !== previousSameIndex) return candidate;
  }
  return pool[offset % pool.length]!;
}

function localTips(answers: MealSurveyAnswers, goals: FitGoals, hydrationMl: number): string[] {
  const tips: string[] = [];
  if (answers.goal === 'lose') {
    tips.push('Przy redukcji trzymaj się zaplanowanych porcji i celuj w białko w każdym posiłku.');
  } else if (answers.goal === 'gain') {
    tips.push('Przy budowie masy nie pomijaj posiłków wokół treningu i pilnuj regularnych godzin.');
  } else if (answers.goal === 'energy') {
    tips.push('Węglowodany złożone zaplanuj na posiłki w pierwszej części dnia, aby utrzymać energię.');
  } else {
    tips.push('Regularne godziny posiłków ułatwiają utrzymanie celu dnia.');
  }
  tips.push(`Białko rozłóż na wszystkie posiłki - dzienny cel to ok. ${Math.round(goals.protein)} g.`);
  tips.push(`Pij regularnie wodę: ok. ${hydrationMl} ml w ciągu dnia, szklanka przy każdym posiłku.`);
  if (answers.trainingTime === 'morning') {
    tips.push('Trenujesz rano: zaplanuj lekki posiłek przed treningiem i pełne śniadanie po nim.');
  } else if (answers.trainingTime === 'afternoon') {
    tips.push('Trening po południu: zjedz obiad lub przekąskę 1-2 godziny przed treningiem.');
  } else if (answers.trainingTime === 'evening') {
    tips.push('Trening wieczorem: kolację zjedz 2-3 godziny przed nim, a po treningu sięgnij po przekąskę białkową.');
  }
  if (answers.sweets === 'often') {
    tips.push('Częsta ochota na słodycze: zaplanuj owoc lub orzechy jako stałą przekąskę i nie podjadaj między posiłkami.');
  } else if (answers.sweets === 'sometimes') {
    tips.push('Słodycze od czasu do czasu: najlepiej po pełnym posiłku, zamiast podjadania między posiłkami.');
  } else {
    tips.push('Słodycze rzadko: trzymaj się zaplanowanych przekąsek, żeby nie brakowało energii.');
  }
  if (answers.budget === 'low') {
    tips.push('Plan opiera się na prostych, niedrogich produktach - listę zakupów zrób raz na tydzień.');
  }
  if (answers.cookingTime === 'quick') {
    tips.push('Krótki czas gotowania: przygotuj bazę (kasza, ryż, warzywa) raz i wykorzystaj ją przez 2 dni.');
  }
  if (answers.notes && answers.notes.trim().length > 0) {
    tips.push(`Uwzględniono dodatkowe uwagi: ${answers.notes.trim()}`);
  }
  return tips.slice(0, 8);
}

export function hydrationFor(answers: MealSurveyAnswers): number {
  return answers.trainingTime === 'none' ? 2000 : 2500;
}

function planSummary(answers: MealSurveyAnswers, days: MealPlanDay[]): string {
  const avgKcal = Math.round(
    days.reduce((sum, day) => sum + day.totals.kcal, 0) / Math.max(1, days.length),
  );
  const times = suggestMealTimes(answers).join(', ');
  return `7-dniowy plan: ${GOAL_LABELS[answers.goal]}, dieta ${DIET_LABELS[answers.diet]}, ${answers.mealsPerDay} posiłki dziennie (${times}). Średnio ok. ${avgKcal} kcal dziennie.`;
}

function buildLocalDay(
  weekday: number,
  answers: MealSurveyAnswers,
  goals: FitGoals,
  recipes: PlanRecipe[],
  times: string[],
  previousByIndex: Map<number, string>,
): MealPlanDay {
  const pattern = slotPattern(answers.mealsPerDay);
  const usedToday = new Set<string>();
  const seed = surveySeed(answers);
  const meals: PlannedMeal[] = [];
  for (let index = 0; index < pattern.length; index += 1) {
    const slot = pattern[index]!;
    const pool = filterRecipesForSlot(slot, answers, recipes, goals);
    const offset = (weekday * 3 + index * 2 + seed) % pool.length;
    const recipe = pickRecipe(pool, offset, usedToday, previousByIndex.get(index));
    usedToday.add(recipe.id);
    previousByIndex.set(index, recipe.id);
    meals.push(buildPlannedMeal(weekday, index, slot, times[index] ?? times[times.length - 1] ?? '12:00', recipe));
  }
  return {
    weekday,
    meals,
    totals: roundMacros(sumMacros(meals.map((meal) => meal.macros))),
  };
}

/** Deterministic 7-day plan built offline (also the fallback when AI is unavailable). */
export function generateLocalMealPlan(
  rawAnswers: Partial<MealSurveyAnswers>,
  goals: FitGoals,
  recipes: PlanRecipe[],
  now: number = Date.now(),
): MealPlan {
  const answers = normalizeSurveyAnswers(rawAnswers);
  const times = suggestMealTimes(answers);
  const days: MealPlanDay[] = [];
  const previousByIndex = new Map<number, string>();
  for (let weekday = 0; weekday < 7; weekday += 1) {
    days.push(buildLocalDay(weekday, answers, goals, recipes, times, previousByIndex));
  }
  const hydrationMl = hydrationFor(answers);
  return {
    version: 1,
    id: `mealplan-${now.toString(36)}`,
    createdAt: now,
    answers,
    source: 'local',
    summary: planSummary(answers, days),
    days,
    tips: localTips(answers, goals, hydrationMl),
    hydrationMl,
    remindersEnabled: true,
  };
}

/* ------------------------------- AI plan parsing ------------------------------ */

function extractJsonObject(raw: string): unknown | null {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1]! : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
}

type AiPlanDay = { meals?: Array<{ slot?: unknown; recipeId?: unknown; time?: unknown }> };

function slotCountsMatch(slots: MealSlot[], pattern: MealSlot[]): boolean {
  if (slots.length !== pattern.length) return false;
  const count = (list: MealSlot[]) => {
    const map = new Map<MealSlot, number>();
    for (const slot of list) map.set(slot, (map.get(slot) ?? 0) + 1);
    return map;
  };
  const a = count(slots);
  const b = count(pattern);
  for (const slot of MEAL_SLOTS) {
    if ((a.get(slot) ?? 0) !== (b.get(slot) ?? 0)) return false;
  }
  return true;
}

function validateAiDay(
  rawDay: unknown,
  weekday: number,
  answers: MealSurveyAnswers,
  recipes: PlanRecipe[],
  times: string[],
): MealPlanDay | null {
  if (!rawDay || typeof rawDay !== 'object') return null;
  const day = rawDay as AiPlanDay;
  if (!Array.isArray(day.meals)) return null;
  const pattern = slotPattern(answers.mealsPerDay);
  if (day.meals.length !== pattern.length) return null;
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const slots: MealSlot[] = [];
  const meals: PlannedMeal[] = [];
  let previousMinutes = -1;
  for (let index = 0; index < day.meals.length; index += 1) {
    const entry = day.meals[index];
    if (!entry || typeof entry !== 'object') return null;
    const slot = entry.slot;
    const recipeId = entry.recipeId;
    if (typeof slot !== 'string' || !MEAL_SLOTS.includes(slot as MealSlot)) return null;
    if (typeof recipeId !== 'string') return null;
    const recipe = byId.get(recipeId);
    if (!recipe || !recipe.slots.includes(slot as MealSlot)) return null;
    if (!recipeAllowed(recipe, answers)) return null;
    const fallbackTime = times[index] ?? '12:00';
    const time = normalizeTime(typeof entry.time === 'string' ? entry.time : undefined, fallbackTime);
    const minutes = timeToMinutes(time);
    if (minutes < previousMinutes) return null;
    previousMinutes = minutes;
    slots.push(slot as MealSlot);
    meals.push(buildPlannedMeal(weekday, index, slot as MealSlot, time, recipe));
  }
  if (!slotCountsMatch(slots, pattern)) return null;
  return { weekday, meals, totals: roundMacros(sumMacros(meals.map((meal) => meal.macros))) };
}

/**
 * Validates a strict-JSON answer from the model. Recipes are restricted to the
 * local catalog and nutrition numbers always come from the catalog; invalid
 * days fall back to the local generator so a partial answer still yields a
 * complete 7-day plan. Returns null when the model answer has no usable day.
 */
export function parseAiMealPlan(
  raw: string,
  rawAnswers: Partial<MealSurveyAnswers>,
  goals: FitGoals,
  recipes: PlanRecipe[],
  now: number = Date.now(),
): MealPlan | null {
  const parsed = extractJsonObject(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as {
    summary?: unknown;
    hydrationMl?: unknown;
    tips?: unknown;
    days?: unknown;
  };
  if (!Array.isArray(obj.days)) return null;
  const local = generateLocalMealPlan(rawAnswers, goals, recipes, now);
  const answers = local.answers;
  const times = suggestMealTimes(answers);
  const days: MealPlanDay[] = [];
  let aiDays = 0;
  for (let weekday = 0; weekday < 7; weekday += 1) {
    const aiDay = validateAiDay(obj.days[weekday], weekday, answers, recipes, times);
    if (aiDay) {
      days.push(aiDay);
      aiDays += 1;
    } else {
      days.push(local.days[weekday]!);
    }
  }
  if (aiDays === 0) return null;

  const summary =
    typeof obj.summary === 'string' && obj.summary.trim().length > 0
      ? obj.summary.trim().slice(0, 400)
      : local.summary;
  const aiTips = Array.isArray(obj.tips)
    ? obj.tips
        .filter((tip): tip is string => typeof tip === 'string' && tip.trim().length > 0)
        .map((tip) => tip.trim().slice(0, 240))
        .slice(0, 8)
    : [];
  const tips = aiTips.length > 0 ? aiTips : local.tips;
  const hydrationMl =
    typeof obj.hydrationMl === 'number' && Number.isFinite(obj.hydrationMl)
      ? Math.round(Math.max(1200, Math.min(5000, obj.hydrationMl)))
      : local.hydrationMl;

  return {
    ...local,
    source: 'ai',
    summary,
    days,
    tips,
    hydrationMl,
  };
}

export function parseStoredMealPlan(raw: string | null | undefined): MealPlan | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MealPlan> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.version !== 1) return null;
    if (!parsed.answers || typeof parsed.answers !== 'object') return null;
    if (!Array.isArray(parsed.days) || parsed.days.length !== 7) return null;
    if (!parsed.days.every((day) => day && Array.isArray(day.meals) && Array.isArray(day.meals))) return null;
    return {
      version: 1,
      id: typeof parsed.id === 'string' ? parsed.id : 'mealplan',
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : 0,
      answers: normalizeSurveyAnswers(parsed.answers),
      source: parsed.source === 'ai' ? 'ai' : 'local',
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      days: parsed.days as MealPlanDay[],
      tips: Array.isArray(parsed.tips) ? parsed.tips.filter((tip): tip is string => typeof tip === 'string') : [],
      hydrationMl: typeof parsed.hydrationMl === 'number' ? parsed.hydrationMl : 2000,
      remindersEnabled: parsed.remindersEnabled !== false,
    };
  } catch {
    return null;
  }
}

/* ----------------------------- plan operations ----------------------------- */

export function planDayForWeekday(plan: MealPlan, weekday: number): MealPlanDay | null {
  return plan.days.find((day) => day.weekday === weekday) ?? plan.days[weekday] ?? null;
}

export function planDayForDayKey(plan: MealPlan, day: string): MealPlanDay | null {
  return planDayForWeekday(plan, weekdayIndexFromDayKey(day));
}

/** Upcoming (future) meal occurrences within the next `days` calendar days. */
export function upcomingMealOccurrences(plan: MealPlan, now: number, days = 7): MealOccurrence[] {
  const out: MealOccurrence[] = [];
  const base = new Date(now);
  base.setHours(0, 0, 0, 0);
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(base);
    date.setDate(base.getDate() + offset);
    const weekday = weekdayFromDate(date);
    const planDay = planDayForWeekday(plan, weekday);
    if (!planDay) continue;
    for (const meal of planDay.meals) {
      const minutes = timeToMinutes(meal.time);
      const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(minutes / 60), minutes % 60, 0, 0).getTime();
      if (at <= now + 30_000) continue;
      out.push({
        id: `meal-${dayKey(date)}-${meal.id}`,
        dateKey: dayKey(date),
        weekday,
        meal,
        at,
      });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export function nextMealOccurrence(plan: MealPlan, now: number): MealOccurrence | null {
  return upcomingMealOccurrences(plan, now, 7)[0] ?? null;
}

/** Rows contributed to the EVE home-screen widget (next two meals). */
export function buildMealWidgetRows(
  plan: MealPlan,
  now: number,
  limit = 2,
): Array<{ line1: string; line2: string; deepLink: string }> {
  return upcomingMealOccurrences(plan, now, 7)
    .slice(0, limit)
    .map((occurrence) => ({
      line1: occurrence.meal.time,
      line2: `${SLOT_LABELS[occurrence.meal.slot]}: ${occurrence.meal.title}`,
      deepLink: 'eve://fit',
    }));
}

export function alternativeRecipes(
  meal: PlannedMeal,
  answers: MealSurveyAnswers,
  recipes: PlanRecipe[],
  goals: FitGoals,
): PlanRecipe[] {
  return filterRecipesForSlot(meal.slot, answers, recipes, goals).filter((recipe) => recipe.id !== meal.recipeId);
}

/** Replaces one meal in the plan (keeps slot and time) and recomputes day totals. */
export function swapPlannedMeal(
  plan: MealPlan,
  weekday: number,
  mealIndex: number,
  recipe: PlanRecipe,
): MealPlan {
  const days = plan.days.map((day) => {
    if (day.weekday !== weekday) return day;
    const meals = day.meals.map((meal, index) => {
      if (index !== mealIndex) return meal;
      return {
        ...meal,
        recipeId: recipe.id,
        title: recipe.name,
        description: recipe.description,
        ingredients: recipe.ingredients.map((ingredient) => ({
          ...ingredient,
          per100: { ...ingredient.per100 },
        })),
        steps: [...recipe.steps],
        prepMin: recipe.prepMin,
        macros: roundMacros(recipeMacros(recipe)),
      };
    });
    return { ...day, meals, totals: roundMacros(sumMacros(meals.map((meal) => meal.macros))) };
  });
  return { ...plan, days };
}

/** Aggregated weekly shopping list, grouped by ingredient name. */
export function shoppingList(plan: MealPlan): Array<{ name: string; grams: number }> {
  const map = new Map<string, { name: string; grams: number }>();
  for (const day of plan.days) {
    for (const meal of day.meals) {
      for (const ingredient of meal.ingredients) {
        const key = ingredient.name.trim().toLocaleLowerCase('pl-PL');
        const existing = map.get(key);
        if (existing) existing.grams += ingredient.grams;
        else map.set(key, { name: ingredient.name.trim(), grams: ingredient.grams });
      }
    }
  }
  return [...map.values()]
    .map((item) => ({ ...item, grams: Math.ceil(item.grams / 10) * 10 }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl-PL'));
}

/** Converts a planned meal into a diary meal (items carry manual per-100 g values). */
export function plannedMealToMeal(meal: PlannedMeal, day: string, createdAt: number = Date.now()): Meal {
  const items: MealItem[] = meal.ingredients.map((ingredient, index) => ({
    id: `${meal.id}-i${index}`,
    name: ingredient.name,
    grams: ingredient.grams,
    confidence: 'high',
    product: null,
    manualPer100: { ...ingredient.per100 },
  }));
  return {
    id: `plan-${day}-${meal.id}`,
    day,
    createdAt,
    title: `${SLOT_LABELS[meal.slot]}: ${meal.title}`,
    items,
  };
}

/** One compatibly tagged recipe suggestion for the current time of day. */
export function suggestRecipesForNow(
  answers: MealSurveyAnswers,
  goals: FitGoals,
  recipes: PlanRecipe[],
  now: Date,
  limit = 3,
): PlanRecipe[] {
  const slot = suggestedSlotForTime(now);
  const pool = filterRecipesForSlot(slot, answers, recipes, goals);
  if (pool.length === 0) return [];
  const seed = now.getDate() + now.getHours() * 3 + surveySeed(answers);
  const out: PlanRecipe[] = [];
  for (let i = 0; i < Math.min(limit, pool.length); i += 1) {
    out.push(pool[(seed + i) % pool.length]!);
  }
  return out;
}
