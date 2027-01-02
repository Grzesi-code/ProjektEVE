/**
 * EVE Coach - one AI-driven personal trainer and dietitian for the whole day.
 *
 * Instead of separate rigid 7-day meal plans, training templates and fixed
 * reminders, the model receives the complete current context (day balance,
 * water, body profile, weight trend, preferences, available recipes and
 * training library, recent workouts, optional check-in) and decides what to eat
 * for the rest of today, which training session (or rest) fits, and which
 * reminders to schedule.
 *
 * Hard rules stay local: the model may only pick recipes and training days from
 * the local catalogs, portions are clamped to 0.5-2.0, and every calorie /
 * macro number is computed from local ingredient values - never invented.
 * A deterministic local generator provides the offline fallback and fills any
 * invalid part of an AI answer.
 */
import type { PluginWidgetRow } from '@eve/plugin-sdk';
import {
  calculateBody,
  weightChange,
  type BodyProfile,
  type WeightEntry,
} from './body';
import { dayBalance, dayKey, macrosForGrams, roundMacros, sumMacros } from './nutrition';
import {
  DEFAULT_MEAL_SURVEY,
  DIET_LABELS,
  GOAL_LABELS,
  SLOT_LABELS,
  filterRecipesForSlot,
  minutesToTime,
  normalizeTime,
  recipeAllowed,
  recipeMacros,
  slotPattern,
  suggestMealTimes,
  timeToMinutes,
  type MealSlot,
  type MealSurveyAnswers,
  type PlanIngredient,
  type PlanRecipe,
} from './mealPlan';
import type { FitGoals, FitMacros, Meal, MealItem, TrainingPlan, WorkoutSession } from './types';

/* ---------------------------------- types ---------------------------------- */

export type CoachEnergy = 'low' | 'medium' | 'high';

export const COACH_ENERGY_LABELS: Record<CoachEnergy, string> = {
  low: 'mało energii',
  medium: 'w normie',
  high: 'dużo energii',
};

export const COACH_TIME_OPTIONS = [0, 15, 30, 45, 60] as const;

export type CoachCheckIn = {
  energy: CoachEnergy;
  /** Declared minutes available for training today. */
  timeMin: number;
  note?: string;
};

export type CoachMeal = {
  id: string;
  slot: MealSlot;
  /** HH:MM on the plan day. */
  time: string;
  recipeId: string;
  /** Portion multiplier (0.5-2.0, step 0.25). */
  portion: number;
  title: string;
  description: string;
  reason?: string;
  ingredients: PlanIngredient[];
  steps: string[];
  prepMin: number;
  macros: FitMacros;
  done?: boolean;
};

export type CoachTraining =
  | {
      kind: 'plan';
      planId: string;
      dayId: string;
      /** HH:MM on the plan day. */
      time: string;
      title: string;
      note?: string;
    }
  | {
      kind: 'rest';
      activity: string;
      time?: string;
      note?: string;
    };

export type CoachReminderKind = 'meal' | 'training' | 'water' | 'summary' | 'custom';

export type CoachReminderAction = {
  action: string;
  label: string;
  kind: 'custom' | 'snooze' | 'water';
};

export type CoachReminder = {
  id: string;
  /** HH:MM on the plan day. */
  time: string;
  title: string;
  body: string;
  kind?: CoachReminderKind;
  /** Planned meal id for meal reminders (native "Zjedzone" action). */
  mealId?: string;
};

export type CoachPlan = {
  version: 1;
  id: string;
  /** Local day key the plan belongs to; a new day gets a fresh plan. */
  day: string;
  createdAt: number;
  source: 'ai' | 'local';
  /** Short headline shown on the Fit home card. */
  focus: string;
  /** Why the plan looks like this (shown in the coach view). */
  rationale: string;
  hydrationMl: number;
  meals: CoachMeal[];
  training: CoachTraining;
  reminders: CoachReminder[];
  remindersEnabled: boolean;
  checkIn: CoachCheckIn | null;
};

export type CoachInput = {
  day: string;
  now: number;
  goals: FitGoals;
  survey: MealSurveyAnswers;
  meals: Meal[];
  waterMl: number;
  bodyProfile: BodyProfile | null;
  weightLog: WeightEntry[];
  plans: TrainingPlan[];
  history: WorkoutSession[];
  checkIn: CoachCheckIn | null;
};

export type CoachReminderOccurrence = {
  id: string;
  at: number;
  title: string;
  body: string;
  deepLink: string;
  category: 'coach';
  actions: CoachReminderAction[];
  payload?: string;
  snoozeMinutes: number;
};

/* --------------------------------- constants -------------------------------- */

const DEEP_LINK = 'eve://fit';
const MAX_MEALS = 6;
const MAX_REMINDERS = 6;
const MIN_PORTION = 0.5;
const MAX_PORTION = 2;

export const COACH_SYSTEM_PROMPT = [
  'Jesteś EVE Coach - trenerem personalnym i dietetykiem w aplikacji EVE Fit.',
  'Zarządzasz całym dniem użytkownika: posiłkami, treningiem, nawodnieniem i przypomnieniami.',
  'Nie stawiasz diagnoz medycznych. Przy chorobach, bólach, kontuzjach lub wątpliwościach',
  'zdrowotnych odsyłasz do lekarza i nie proponujesz treningu obciążającego kontuzję.',
  'Nie wymyślasz liczb ani przepisów: wybierasz WYŁĄCZNIE recipeId i planId/dayId z podanych katalogów.',
  'Kalorie i makro liczone są lokalnie z gramatur; nie podajesz własnych wartości odżywczych.',
  'Nie zalecasz głodówek ani skrajnych diet. Portion mieści się w zakresie 0.5-2.0.',
  'Dostosowujesz plan elastycznie do pory dnia, już zjedzonych posiłków, bilansu, wody,',
  'historii treningów i samopoczucia z check-inu.',
  'Odpowiadasz WYŁĄCZNIE poprawnym JSON-em, bez komentarzy i bez emoji, po polsku.',
].join('\n');

/* ---------------------------------- helpers --------------------------------- */

function clampPortion(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 1;
  const clamped = Math.min(MAX_PORTION, Math.max(MIN_PORTION, n));
  return Math.round(clamped * 4) / 4;
}

function clampHydration(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.max(1500, Math.min(4500, value)) / 50) * 50;
}

function normalizeCheckIn(raw: unknown): CoachCheckIn | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Partial<CoachCheckIn>;
  const energy: CoachEnergy = data.energy === 'low' || data.energy === 'high' ? data.energy : 'medium';
  const timeMin =
    typeof data.timeMin === 'number' && Number.isFinite(data.timeMin)
      ? Math.max(0, Math.min(240, Math.round(data.timeMin)))
      : 30;
  const note = typeof data.note === 'string' ? data.note.trim().slice(0, 300) : '';
  return note ? { energy, timeMin, note } : { energy, timeMin };
}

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

function buildCoachMeal(
  id: string,
  slot: MealSlot,
  time: string,
  recipe: PlanRecipe,
  portion: number,
): CoachMeal {
  const factor = clampPortion(portion);
  const ingredients: PlanIngredient[] = recipe.ingredients.map((ingredient) => ({
    name: ingredient.name,
    grams: Math.max(1, Math.round(ingredient.grams * factor)),
    per100: { ...ingredient.per100 },
  }));
  const macros = roundMacros(sumMacros(ingredients.map((item) => macrosForGrams(item.per100, item.grams))));
  return {
    id,
    slot,
    time,
    recipeId: recipe.id,
    portion: factor,
    title: recipe.name,
    description: recipe.description,
    ingredients,
    steps: [...recipe.steps],
    prepMin: recipe.prepMin,
    macros,
  };
}

function nowMinutes(now: number): number {
  const date = new Date(now);
  return date.getHours() * 60 + date.getMinutes();
}

function surveySeed(survey: MealSurveyAnswers, day: string): number {
  const key = `${survey.goal}|${survey.diet}|${day}`;
  let sum = 0;
  for (let i = 0; i < key.length; i += 1) sum = (sum * 31 + key.charCodeAt(i)) % 100_000;
  return sum;
}

/* ------------------------------- local planner ------------------------------ */

function localMeals(
  input: CoachInput,
  recipes: PlanRecipe[],
  now: number,
): CoachMeal[] {
  const balance = dayBalance(input.day, input.meals, input.goals);
  const remainingKcal = Math.max(0, balance.remaining.kcal);
  const pattern = slotPattern(input.survey.mealsPerDay);
  const eaten = Math.min(pattern.length, input.meals.length);
  const slots = pattern.slice(eaten);
  if (slots.length === 0) return [];
  if (remainingKcal <= 60 && input.meals.length > 0) return [];

  const nowMin = nowMinutes(now);
  const nominal = suggestMealTimes(input.survey).slice(eaten);
  let times = nominal.length === slots.length ? nominal : [];
  if (times.length !== slots.length || timeToMinutes(times[0] ?? '00:00') <= nowMin + 10) {
    const start = Math.min(23 * 60, Math.max(nowMin + 30, timeToMinutes(input.survey.firstMeal)));
    let end = Math.max(timeToMinutes(input.survey.lastMeal), start + 90 * (slots.length - 1));
    if (end > 23 * 60 + 30) end = Math.min(23 * 60 + 30, Math.max(start, start + 60 * (slots.length - 1)));
    times = slots.map((_, index) =>
      slots.length === 1
        ? minutesToTime(start)
        : minutesToTime(start + ((end - start) * index) / (slots.length - 1)),
    );
  }

  const seed = surveySeed(input.survey, input.day);
  const used = new Set<string>();
  const meals: CoachMeal[] = [];
  let budgetKcal = remainingKcal > 0 ? remainingKcal : Math.max(300, input.goals.kcal * 0.2);

  for (let index = 0; index < slots.length; index += 1) {
    const slot = slots[index]!;
    const pool = filterRecipesForSlot(slot, input.survey, recipes, input.goals);
    if (pool.length === 0) continue;
    let picked = pool[(seed + index * 3) % pool.length]!;
    for (let attempt = 0; attempt < pool.length; attempt += 1) {
      const candidate = pool[(seed + index * 3 + attempt) % pool.length]!;
      if (!used.has(candidate.id)) {
        picked = candidate;
        break;
      }
    }
    used.add(picked.id);
    const left = slots.length - index;
    const target = budgetKcal / Math.max(1, left);
    const perPortion = recipeMacros(picked).kcal || 1;
    let portion = clampPortion(target / perPortion);
    if (remainingKcal <= 0) portion = clampPortion(0.75);
    const meal = buildCoachMeal(`m${index}`, slot, times[index] ?? minutesToTime(nowMin + 30 + index * 90), picked, portion);
    meals.push(meal);
    budgetKcal = Math.max(0, budgetKcal - meal.macros.kcal);
  }
  return meals;
}

function defaultTrainingTime(survey: MealSurveyAnswers): string {
  switch (survey.trainingTime) {
    case 'morning':
      return '09:00';
    case 'afternoon':
      return '17:00';
    case 'evening':
      return '19:00';
    default:
      return '18:00';
  }
}

function localTraining(input: CoachInput, plans: TrainingPlan[]): CoachTraining {
  const workoutToday = input.history.some((session) => session.date === input.day);
  const time = defaultTrainingTime(input.survey);
  const timeMin = timeToMinutes(time);
  const nowMin = nowMinutes(input.now);
  const effectiveTime = timeMin > nowMin + 20 ? time : minutesToTime(Math.min(21 * 60 + 30, Math.max(nowMin + 60, timeMin)));
  if (workoutToday) {
    return {
      kind: 'rest',
      activity: 'Regeneracja po dzisiejszym treningu',
      time: effectiveTime,
      note: 'Dziś trening masz już zaliczony - spacer i rozciąganie wystarczą.',
    };
  }
  // Recovery-aware: low energy or no time in the check-in skips the planned session.
  if (input.checkIn && input.checkIn.timeMin === 0) {
    return {
      kind: 'rest',
      activity: 'Odpoczynek',
      time: effectiveTime,
      note: 'Check-in wskazuje brak czasu na trening - dziś regeneracja i spacer.',
    };
  }
  if (input.checkIn && input.checkIn.energy === 'low') {
    return {
      kind: 'rest',
      activity: 'Spacer 20 min i rozciąganie',
      time: effectiveTime,
      note: 'Niska energia na check-inie - zamiast pełnego treningu lekka aktywność.',
    };
  }
  const flat = plans.flatMap((plan) => plan.days.map((trainingDay) => ({ plan, trainingDay })));
  if (flat.length === 0) {
    return {
      kind: 'rest',
      activity: 'Spacer 30 min',
      time: effectiveTime,
      note: 'Brak planów w bibliotece - dodaj plan treningowy, aby AI mogło dobrać ćwiczenia.',
    };
  }
  const index = (input.history.length + new Date(`${input.day}T12:00:00`).getDay()) % flat.length;
  const picked = flat[index]!;
  return {
    kind: 'plan',
    planId: picked.plan.id,
    dayId: picked.trainingDay.id,
    time: effectiveTime,
    title: `${picked.plan.name}: ${picked.trainingDay.name}`,
    note:
      input.checkIn && input.checkIn.timeMin > 0 && input.checkIn.timeMin < 25
        ? 'Masz mało czasu - zrób 2 serie najważniejszych ćwiczeń zamiast pełnego treningu.'
        : 'Rozgrzej się 5 minut przed pierwszym ćwiczeniem.',
  };
}

function localHydration(input: CoachInput): number {
  const body = input.bodyProfile ? calculateBody(input.bodyProfile).waterMl : 0;
  const base = input.survey.trainingTime === 'none' ? 2000 : 2500;
  return Math.max(base, body, 1500);
}

function localReminders(
  input: CoachInput,
  meals: CoachMeal[],
  training: CoachTraining,
  hydrationMl: number,
  now: number,
): CoachReminder[] {
  const nowMin = nowMinutes(now);
  const today = new Date(now);
  const reminders: Array<{ time: string; title: string; body: string; kind: CoachReminderKind; mealId?: string }> = [];
  const pushFuture = (
    time: string,
    title: string,
    body: string,
    kind: CoachReminderKind,
    mealId?: string,
  ) => {
    if (timeToMinutes(time) > nowMin + 2) reminders.push({ time, title, body, kind, ...(mealId ? { mealId } : {}) });
  };

  for (const meal of meals) {
    const at = timeToMinutes(meal.time) - 10;
    if (at <= nowMin + 2) continue;
    pushFuture(
      minutesToTime(at),
      `${meal.time} · ${SLOT_LABELS[meal.slot]}`,
      `Zaplanowany posiłek: ${meal.title} (${Math.round(meal.macros.kcal)} kcal).`,
      'meal',
      meal.id,
    );
  }
  if (input.meals.length === 0 && nowMin < 13 * 60 && 13 * 60 > nowMin + 2 && meals.length > 0) {
    pushFuture('13:00', 'Nie zapisano jeszcze posiłku', 'Dodaj zjedzone posiłki do dziennika, aby trener dopasował resztę dnia.', 'custom');
  }
  if (training.kind === 'plan' && training.time) {
    const at = timeToMinutes(training.time) - 30;
    if (at > nowMin + 2) {
      pushFuture(minutesToTime(at), `Trening o ${training.time}`, `${training.title}. Otwórz Fit, aby zacząć.`, 'training');
    } else if (timeToMinutes(training.time) > nowMin + 2) {
      pushFuture(training.time, `Trening o ${training.time}`, `${training.title}. Otwórz Fit, aby zacząć.`, 'training');
    }
  }
  const waterLeft = Math.max(0, hydrationMl - input.waterMl);
  if (waterLeft > 0) {
    const at = Math.max(nowMin + 60, 11 * 60);
    if (at < 21 * 60) {
      pushFuture(
        minutesToTime(at),
        'Woda',
        `Wypij szklankę wody. Dziś: ${(input.waterMl / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} / ${(hydrationMl / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} l.`,
        'water',
      );
    }
    if (16 * 60 > nowMin + 2 && Math.abs(16 * 60 - at) > 30) {
      pushFuture('16:00', 'Woda', `Kolejna szklanka wody - cel ${(hydrationMl / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} l.`, 'water');
    }
  }
  const summaryDate = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 20, 30, 0, 0);
  if (summaryDate.getTime() > now + 60_000) {
    pushFuture('20:30', 'Podsumowanie dnia', 'Sprawdź bilans dnia w EVE Fit i poproś trenera o plan na jutro.', 'summary');
  }
  return reminders
    .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time))
    .slice(0, MAX_REMINDERS)
    .map((reminder, index) => ({ id: `r${index}`, ...reminder }));
}

function localFocus(input: CoachInput, meals: CoachMeal[]): string {
  const balance = dayBalance(input.day, input.meals, input.goals);
  const remaining = Math.round(balance.remaining.kcal);
  if (meals.length === 0) return remaining < -100 ? 'Cel przekroczony - dziś lekka aktywność' : 'Posiłki na dziś zaliczone';
  if (remaining < 0) return 'Uważaj na podjadanie - cel już przekroczony';
  if (input.survey.goal === 'lose') return 'Trzymaj się porcji i pilnuj białka';
  if (input.survey.goal === 'gain') return 'Regularne posiłki i pełne porcje';
  if (input.survey.goal === 'energy') return 'Równe godziny posiłków i woda';
  return 'Elastyczny plan na resztę dnia';
}

function localRationale(input: CoachInput, meals: CoachMeal[], training: CoachTraining): string {
  const balance = dayBalance(input.day, input.meals, input.goals);
  const parts: string[] = [];
  parts.push(
    `Zjedzone dziś: ${Math.round(balance.totals.kcal)} / ${Math.round(input.goals.kcal)} kcal; zostało ${Math.max(0, Math.round(balance.remaining.kcal))} kcal.`,
  );
  if (meals.length > 0) {
    parts.push(`Zaplanowano ${meals.length} ${meals.length === 1 ? 'posiłek' : meals.length < 5 ? 'posiłki' : 'posiłków'} z lokalnego katalogu.`);
  } else {
    parts.push('Na resztę dnia nie zaplanowano posiłków.');
  }
  parts.push(training.kind === 'plan' ? `Trening: ${training.title} o ${training.time}.` : `Aktywność: ${training.activity}.`);
  return parts.join(' ');
}

/** Deterministic offline plan: fits the remaining day balance and training history. */
export function generateLocalCoachPlan(
  input: CoachInput,
  recipes: PlanRecipe[],
  plans: TrainingPlan[],
  now: number = Date.now(),
): CoachPlan {
  const meals = localMeals(input, recipes, now);
  const training = localTraining(input, plans);
  const hydrationMl = localHydration(input);
  return {
    version: 1,
    id: `coach-${input.day}-${now.toString(36)}`,
    day: input.day,
    createdAt: now,
    source: 'local',
    focus: localFocus(input, meals),
    rationale: localRationale(input, meals, training),
    hydrationMl,
    meals,
    training,
    reminders: localReminders(input, meals, training, hydrationMl, now),
    remindersEnabled: true,
    checkIn: input.checkIn,
  };
}

/* ------------------------------- prompt builder ----------------------------- */

function formatMacros(macros: FitMacros): string {
  const r = roundMacros(macros);
  return `${r.kcal} kcal, B:${r.protein} g, T:${r.fat} g, W:${r.carbs} g`;
}

/** Builds the one-shot prompt for the AI coach day plan. */
export function buildCoachPrompt(
  input: CoachInput,
  recipes: PlanRecipe[],
  plans: TrainingPlan[],
): string {
  const balance = dayBalance(input.day, input.meals, input.goals);
  const now = new Date(input.now);
  const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const catalog = recipes.filter((recipe) => recipeAllowed(recipe, input.survey));
  const lines: string[] = [];

  lines.push(`Ułóż elastyczny plan na resztę dnia (${input.day}, teraz ${clock}).`);
  lines.push('Decydujesz o posiłkach, treningu, nawodnieniu i przypomnieniach na podstawie pełnego kontekstu.');
  lines.push('');
  lines.push('Cele i bilans:');
  lines.push(`- Cel dnia: ${formatMacros(input.goals)}.`);
  lines.push(`- Zjedzone dziś: ${formatMacros(balance.totals)}; pozostało: ${Math.max(0, Math.round(balance.remaining.kcal))} kcal, B:${Math.max(0, Math.round(balance.remaining.protein))} g, T:${Math.max(0, Math.round(balance.remaining.fat))} g, W:${Math.max(0, Math.round(balance.remaining.carbs))} g.`);
  if (input.meals.length > 0) {
    lines.push('Posiłki zjedzone dziś:');
    for (const meal of input.meals) {
      const title = meal.title?.trim() || 'Posiłek';
      lines.push(`- ${title}: ${formatMacros(sumMacros(meal.items.map((item) => macrosForGrams(item.product?.per100 ?? item.manualPer100 ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 }, item.grams))))}.`);
    }
  } else {
    lines.push('Posiłki zjedzone dziś: brak.');
  }
  lines.push(`- Woda dziś: ${input.waterMl} ml.`);
  lines.push('');
  lines.push('Preferencje (z planu żywieniowego / ankiety):');
  lines.push(`- Cel: ${GOAL_LABELS[input.survey.goal]}; dieta: ${DIET_LABELS[input.survey.diet]}.`);
  lines.push(`- Posiłki: ${input.survey.mealsPerDay} dziennie, okno ${input.survey.firstMeal}-${input.survey.lastMeal}.`);
  lines.push(`- Gotowanie: ${input.survey.cookingTime === 'quick' ? 'do 15 min' : input.survey.cookingTime === 'medium' ? 'do 30 min' : 'bez ograniczeń'}; budżet: ${input.survey.budget === 'low' ? 'oszczędny' : input.survey.budget === 'medium' ? 'średni' : 'bez ograniczeń'}.`);
  lines.push(`- Pora treningu: ${input.survey.trainingTime}; słodycze: ${input.survey.sweets}.`);
  lines.push(`- Unikane produkty: ${input.survey.avoid.length > 0 ? input.survey.avoid.join(', ') : 'brak'}.`);
  if (input.survey.notes && input.survey.notes.trim().length > 0) {
    lines.push(`- Uwagi: ${input.survey.notes.trim()}.`);
  }
  lines.push('');

  if (input.bodyProfile) {
    const calc = calculateBody(input.bodyProfile);
    lines.push(
      `Profil ciała: wiek ${input.bodyProfile.age}, wzrost ${input.bodyProfile.heightCm} cm, masa ${input.bodyProfile.weightKg} kg, aktywność ${input.bodyProfile.activity}, cel ${input.bodyProfile.goal}; BMI ${calc.bmi}, TDEE ${calc.tdee} kcal, woda ok. ${calc.waterMl} ml.`,
    );
  }
  if (input.weightLog.length > 0) {
    const latest = [...input.weightLog].sort((a, b) => a.day.localeCompare(b.day)).at(-1)!;
    const month = weightChange(input.weightLog, 30);
    lines.push(
      `Ostatnie ważenie: ${latest.weightKg} kg (${latest.day})${month ? `, zmiana 30 dni: ${month.deltaKg >= 0 ? '+' : ''}${month.deltaKg} kg` : ''}.`,
    );
  }
  if (input.checkIn) {
    lines.push(
      `Check-in na dziś: energia ${COACH_ENERGY_LABELS[input.checkIn.energy]}, czas na trening ${input.checkIn.timeMin} min${input.checkIn.note ? `, uwagi: ${input.checkIn.note}` : ''}.`,
    );
  } else {
    lines.push('Check-in na dziś: brak (przyjmij neutralne samopoczucie).');
  }
  lines.push('');

  lines.push('Biblioteka treningów (używaj wyłącznie tych planId/dayId):');
  if (plans.length === 0) {
    lines.push('- brak planów (wtedy kind="rest")');
  } else {
    for (const plan of plans) {
      for (const trainingDay of plan.days) {
        const exercises = trainingDay.exercises
          .map((exercise) => `${exercise.name} ${exercise.sets}x${exercise.reps}`)
          .join('; ');
        lines.push(`- planId=${plan.id} dayId=${trainingDay.id} | ${plan.name} | ${trainingDay.name}: ${exercises}`);
      }
    }
  }
  const recentWorkouts = input.history.slice(-10).map((session) => `${session.date}${session.dayName ? ` (${session.dayName})` : ''}`);
  lines.push(`Ostatnie treningi: ${recentWorkouts.length > 0 ? recentWorkouts.join(', ') : 'brak'}.`);
  lines.push('');

  lines.push('Dostępne przepisy (używaj wyłącznie tych recipeId):');
  for (const recipe of catalog) {
    const macros = roundMacros(recipeMacros(recipe));
    lines.push(
      `- ${recipe.id} | ${recipe.name} | sloty: ${recipe.slots.join(',')} | ${macros.kcal} kcal, B:${macros.protein} g, T:${macros.fat} g, W:${macros.carbs} g | alergeny: ${recipe.allergens.length > 0 ? recipe.allergens.join(',') : 'brak'} | czas: ${recipe.prepMin} min`,
    );
  }
  lines.push('');
  lines.push('Odpowiedz WYŁĄCZNIE poprawnym JSON-em w formacie:');
  lines.push(
    '{"focus":"krótki nagłówek dnia","rationale":"1-3 zdania uzasadnienia","hydrationMl":2400,"meals":[{"slot":"lunch","time":"13:00","recipeId":"l-...","portion":1,"reason":"krótko dlaczego"}],"training":{"kind":"plan","planId":"...","dayId":"...","time":"18:00","note":"..."},"reminders":[{"time":"12:50","title":"...","body":"..."}]}',
  );
  lines.push('');
  lines.push('Zasady:');
  lines.push('- "meals": 0-5 posiłków na resztę dnia, posortowane rosnąco po "time" (HH:MM, po bieżącej godzinie).');
  lines.push('- Możesz pominąć posiłek, jeśli użytkownik już zjadł lub pozostały bilans na to pozwala; porcje dopasuj przez "portion" (0.5-2.0, krok 0.25).');
  lines.push('- Respektuj dietę i unikane produkty; slot musi pasować do przepisu.');
  lines.push('- "training": kind="plan" z planId/dayId z biblioteki albo kind="rest" z polem "activity" (np. spacer, rozciąganie, regeneracja). Uwzględnij czas z check-inu i dzisiejsze treningi.');
  lines.push('- "reminders": 0-6 przypomnień na dziś, godziny po bieżącej godzinie, konkretne tytuły i treści bez emoji.');
  lines.push('- "hydrationMl": 1500-4500. "focus" i "rationale": po polsku, bez emoji, bez diagnoz.');
  return lines.join('\n');
}

/* -------------------------------- AI parsing -------------------------------- */

type AiCoachMeal = { slot?: unknown; time?: unknown; recipeId?: unknown; portion?: unknown; reason?: unknown };
type AiCoachTraining = { kind?: unknown; planId?: unknown; dayId?: unknown; time?: unknown; activity?: unknown; note?: unknown };
type AiCoachReminder = { time?: unknown; title?: unknown; body?: unknown };

/**
 * Validates the model's strict-JSON answer. Invalid parts are replaced with
 * the local fallback, nutrition numbers always come from local recipes.
 * Returns null when the answer is not a usable JSON object at all.
 */
export function parseAiCoachPlan(
  raw: string,
  input: CoachInput,
  recipes: PlanRecipe[],
  plans: TrainingPlan[],
  now: number = Date.now(),
): CoachPlan | null {
  const parsed = extractJsonObject(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as {
    focus?: unknown;
    rationale?: unknown;
    hydrationMl?: unknown;
    meals?: unknown;
    training?: unknown;
    reminders?: unknown;
  };
  const local = generateLocalCoachPlan(input, recipes, plans, now);
  const nowMin = nowMinutes(now);
  let usedAi = false;

  // Meals
  let meals = local.meals;
  if (Array.isArray(obj.meals)) {
    const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
    const parsedMeals: Array<{ meal: CoachMeal; order: number }> = [];
    const entries = obj.meals as AiCoachMeal[];
    for (let index = 0; index < Math.min(MAX_MEALS, entries.length); index += 1) {
      const entry = entries[index];
      if (!entry || typeof entry !== 'object') continue;
      const recipeId = entry.recipeId;
      if (typeof recipeId !== 'string') continue;
      const recipe = byId.get(recipeId);
      if (!recipe || !recipeAllowed(recipe, input.survey)) continue;
      const rawSlot = typeof entry.slot === 'string' ? entry.slot : '';
      const slot: MealSlot =
        (['breakfast', 'lunch', 'dinner', 'snack'] as const).includes(rawSlot as MealSlot) &&
        recipe.slots.includes(rawSlot as MealSlot)
          ? (rawSlot as MealSlot)
          : recipe.slots[0] ?? 'snack';
      const fallbackTime = local.meals[index]?.time ?? minutesToTime(Math.min(23 * 60 + 30, nowMin + 60 + index * 120));
      const time = normalizeTime(typeof entry.time === 'string' ? entry.time : undefined, fallbackTime);
      const portion = clampPortion(entry.portion);
      const meal = buildCoachMeal(
        `ai${index}`,
        slot,
        time,
        recipe,
        portion,
      );
      if (typeof entry.reason === 'string' && entry.reason.trim().length > 0) {
        meal.reason = entry.reason.trim().slice(0, 160);
      }
      parsedMeals.push({ meal, order: timeToMinutes(time) });
    }
    parsedMeals.sort((a, b) => a.order - b.order);
    const validMeals = parsedMeals.map((item) => item.meal).map((meal, index) => ({ ...meal, id: `m${index}` }));
    const remainingKcal = Math.max(0, dayBalance(input.day, input.meals, input.goals).remaining.kcal);
    const allowEmpty = input.meals.length > 0 || remainingKcal <= 300;
    if (validMeals.length > 0 || (entries.length === 0 && allowEmpty)) {
      meals = validMeals;
      usedAi = true;
    }
  }

  // Training
  let training = local.training;
  if (obj.training && typeof obj.training === 'object') {
    const entry = obj.training as AiCoachTraining;
    if (entry.kind === 'plan') {
      const planId = typeof entry.planId === 'string' ? entry.planId : '';
      const dayId = typeof entry.dayId === 'string' ? entry.dayId : '';
      const plan = plans.find((item) => item.id === planId);
      const trainingDay = plan?.days.find((item) => item.id === dayId);
      if (plan && trainingDay) {
        const fallbackTime = local.training.time ?? '18:00';
        const time = normalizeTime(typeof entry.time === 'string' ? entry.time : undefined, fallbackTime);
        training = {
          kind: 'plan',
          planId: plan.id,
          dayId: trainingDay.id,
          time,
          title: `${plan.name}: ${trainingDay.name}`,
          note: typeof entry.note === 'string' && entry.note.trim().length > 0 ? entry.note.trim().slice(0, 240) : undefined,
        };
        usedAi = true;
      }
    } else if (entry.kind === 'rest') {
      const activity =
        typeof entry.activity === 'string' && entry.activity.trim().length > 0
          ? entry.activity.trim().slice(0, 120)
          : 'Spacer 30 min';
      const time =
        typeof entry.time === 'string' ? normalizeTime(entry.time, local.training.time ?? '') : local.training.time;
      training = {
        kind: 'rest',
        activity,
        time: time || undefined,
        note: typeof entry.note === 'string' && entry.note.trim().length > 0 ? entry.note.trim().slice(0, 240) : undefined,
      };
      usedAi = true;
    }
  }

  // Reminders
  let reminders = local.reminders;
  if (Array.isArray(obj.reminders)) {
    const entries = obj.reminders as AiCoachReminder[];
    const parsedReminders: CoachReminder[] = [];
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') continue;
      const title = typeof entry.title === 'string' ? entry.title.trim().slice(0, 120) : '';
      const body = typeof entry.body === 'string' ? entry.body.trim().slice(0, 240) : '';
      if (!title || !body) continue;
      const time = normalizeTime(typeof entry.time === 'string' ? entry.time : undefined, '');
      if (!time || timeToMinutes(time) <= nowMin) continue;
      const text = `${title} ${body}`.toLowerCase();
      const kind: CoachReminderKind = /woda|nawodn|wody/.test(text)
        ? 'water'
        : /trening|siłown|ćwicz/.test(text)
          ? 'training'
          : /podsumowanie|bilans/.test(text)
            ? 'summary'
            : /posiłek|obiad|śniadanie|kolacj|zjedz/.test(text)
              ? 'meal'
              : 'custom';
      parsedReminders.push({ id: `r${parsedReminders.length}`, time, title, body, kind });
    }
    parsedReminders.sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
    if (parsedReminders.length > 0 || entries.length === 0) {
      reminders = parsedReminders.slice(0, MAX_REMINDERS).map((reminder) => {
        if (reminder.kind !== 'meal' || reminder.mealId) return reminder;
        const meal = meals.find((item) => !item.done && timeToMinutes(item.time) >= timeToMinutes(reminder.time));
        const anyMeal = meal ?? meals.find((item) => !item.done);
        return anyMeal ? { ...reminder, mealId: anyMeal.id } : reminder;
      });
      usedAi = true;
    }
  }

  const focus =
    typeof obj.focus === 'string' && obj.focus.trim().length > 0 ? obj.focus.trim().slice(0, 120) : local.focus;
  const rationale =
    typeof obj.rationale === 'string' && obj.rationale.trim().length > 0
      ? obj.rationale.trim().slice(0, 500)
      : local.rationale;
  if (typeof obj.focus === 'string' || typeof obj.rationale === 'string') usedAi = true;
  if (!usedAi) return null;

  return {
    ...local,
    source: 'ai',
    focus,
    rationale,
    hydrationMl: clampHydration(obj.hydrationMl, local.hydrationMl),
    meals,
    training,
    reminders,
  };
}

/** Parses a stored coach plan, returning null for missing or malformed data. */
export function parseStoredCoachPlan(raw: string | null | undefined): CoachPlan | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<CoachPlan> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return null;
    if (typeof parsed.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(parsed.day)) return null;
    if (!Array.isArray(parsed.meals) || !Array.isArray(parsed.reminders)) return null;
    const meals: CoachMeal[] = [];
    for (const item of parsed.meals) {
      if (!item || typeof item !== 'object') continue;
      const macro = item.macros;
      if (
        typeof item.id !== 'string' ||
        typeof item.title !== 'string' ||
        typeof item.time !== 'string' ||
        typeof item.slot !== 'string' ||
        !['breakfast', 'lunch', 'dinner', 'snack'].includes(item.slot) ||
        !macro ||
        typeof macro.kcal !== 'number'
      ) {
        continue;
      }
      meals.push({
        id: item.id,
        slot: item.slot as MealSlot,
        time: normalizeTime(item.time, '12:00'),
        recipeId: typeof item.recipeId === 'string' ? item.recipeId : '',
        portion: clampPortion(item.portion),
        title: item.title,
        description: typeof item.description === 'string' ? item.description : '',
        reason: typeof item.reason === 'string' ? item.reason : undefined,
        ingredients: Array.isArray(item.ingredients) ? item.ingredients : [],
        steps: Array.isArray(item.steps) ? item.steps.filter((step): step is string => typeof step === 'string') : [],
        prepMin: typeof item.prepMin === 'number' ? item.prepMin : 0,
        macros: {
          kcal: Math.max(0, macro.kcal),
          protein: Math.max(0, Number(macro.protein) || 0),
          fat: Math.max(0, Number(macro.fat) || 0),
          carbs: Math.max(0, Number(macro.carbs) || 0),
        },
        done: item.done === true,
      });
    }
    const rawTraining = parsed.training;
    let training: CoachTraining;
    if (rawTraining && rawTraining.kind === 'plan' && typeof rawTraining.planId === 'string' && typeof rawTraining.dayId === 'string') {
      training = {
        kind: 'plan',
        planId: rawTraining.planId,
        dayId: rawTraining.dayId,
        time: normalizeTime(rawTraining.time, '18:00'),
        title: typeof rawTraining.title === 'string' ? rawTraining.title : 'Trening',
        note: typeof rawTraining.note === 'string' ? rawTraining.note : undefined,
      };
    } else if (rawTraining && rawTraining.kind === 'rest') {
      training = {
        kind: 'rest',
        activity: typeof rawTraining.activity === 'string' ? rawTraining.activity : 'Spacer 30 min',
        time: typeof rawTraining.time === 'string' ? normalizeTime(rawTraining.time, '18:00') : undefined,
        note: typeof rawTraining.note === 'string' ? rawTraining.note : undefined,
      };
    } else {
      training = { kind: 'rest', activity: 'Spacer 30 min' };
    }
    const reminders: CoachReminder[] = [];
    for (const reminder of parsed.reminders) {
      if (!reminder || typeof reminder !== 'object') continue;
      if (typeof reminder.time !== 'string' || typeof reminder.title !== 'string' || typeof reminder.body !== 'string') continue;
      const kind =
        reminder.kind === 'meal' || reminder.kind === 'training' || reminder.kind === 'water' || reminder.kind === 'summary' || reminder.kind === 'custom'
          ? reminder.kind
          : undefined;
      const mealId = typeof reminder.mealId === 'string' && meals.some((meal) => meal.id === reminder.mealId) ? reminder.mealId : undefined;
      reminders.push({
        id: typeof reminder.id === 'string' ? reminder.id : `r${reminders.length}`,
        time: normalizeTime(reminder.time, '12:00'),
        title: reminder.title,
        body: reminder.body,
        ...(kind ? { kind } : {}),
        ...(mealId ? { mealId } : {}),
      });
    }
    return {
      version: 1,
      id: typeof parsed.id === 'string' ? parsed.id : `coach-${parsed.day}`,
      day: parsed.day,
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : 0,
      source: parsed.source === 'ai' ? 'ai' : 'local',
      focus: typeof parsed.focus === 'string' ? parsed.focus : 'Plan dnia',
      rationale: typeof parsed.rationale === 'string' ? parsed.rationale : '',
      hydrationMl: clampHydration(parsed.hydrationMl, 2000),
      meals,
      training,
      reminders,
      remindersEnabled: parsed.remindersEnabled !== false,
      checkIn: normalizeCheckIn(parsed.checkIn),
    };
  } catch {
    return null;
  }
}

/* ------------------------------ plan operations ----------------------------- */

/** Marks one planned meal as logged to the diary (idempotent). */
export function markCoachMealDone(plan: CoachPlan, mealId: string): CoachPlan {
  return {
    ...plan,
    meals: plan.meals.map((meal) => (meal.id === mealId ? { ...meal, done: true } : meal)),
  };
}

/** Converts a planned coach meal into a diary meal, scaling ingredients by portion. */
export function coachMealToMeal(meal: CoachMeal, day: string, createdAt: number = Date.now()): Meal {
  const items: MealItem[] = meal.ingredients.map((ingredient, index) => ({
    id: `${meal.id}-i${index}`,
    name: ingredient.name,
    grams: ingredient.grams,
    confidence: 'high',
    product: null,
    manualPer100: { ...ingredient.per100 },
  }));
  return {
    id: `coach-${day}-${meal.id}`,
    day,
    createdAt,
    title: `${SLOT_LABELS[meal.slot]}: ${meal.title}`,
    items,
  };
}

/** Remaining (not done, future) meals of the plan when it belongs to today's date. */
export function coachUpcomingMeals(plan: CoachPlan | null | undefined, now: number): CoachMeal[] {
  if (!plan) return [];
  if (plan.day !== dayKey(new Date(now))) return [];
  const nowMin = nowMinutes(now);
  return plan.meals
    .filter((meal) => !meal.done && timeToMinutes(meal.time) > nowMin)
    .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
}

export function nextCoachMeal(plan: CoachPlan | null | undefined, now: number): CoachMeal | null {
  return coachUpcomingMeals(plan, now)[0] ?? null;
}

/** Preformatted next meal for the dashboard widget. */
export function coachDashboardNextMeal(
  plan: CoachPlan | null | undefined,
  now: number,
): { time: string; title: string } | null {
  const next = nextCoachMeal(plan, now);
  if (!next) return null;
  return { time: next.time, title: `${SLOT_LABELS[next.slot]}: ${next.title}` };
}

/** Upcoming actions (meals, training, reminders) for the EVE home widget rows. */
export function buildCoachWidgetRows(plan: CoachPlan, now: number, limit = 2): PluginWidgetRow[] {
  if (plan.day !== dayKey(new Date(now))) return [];
  const nowMin = nowMinutes(now);
  const entries: Array<{ order: number; time: string; label: string }> = [];
  for (const meal of plan.meals) {
    if (meal.done) continue;
    const order = timeToMinutes(meal.time);
    if (order <= nowMin) continue;
    entries.push({ order, time: meal.time, label: `${SLOT_LABELS[meal.slot]}: ${meal.title}` });
  }
  if (plan.training.kind === 'plan' && plan.training.time) {
    const order = timeToMinutes(plan.training.time);
    if (order > nowMin) {
      entries.push({ order, time: plan.training.time, label: `Trening: ${plan.training.title}` });
    }
  }
  if (plan.training.kind === 'rest' && plan.training.time) {
    const order = timeToMinutes(plan.training.time);
    if (order > nowMin) {
      entries.push({ order, time: plan.training.time, label: plan.training.activity });
    }
  }
  for (const reminder of plan.reminders) {
    const order = timeToMinutes(reminder.time);
    if (order > nowMin) entries.push({ order, time: reminder.time, label: reminder.title });
  }
  entries.sort((a, b) => a.order - b.order);
  return entries.slice(0, limit).map((entry) => ({
    line1: entry.time,
    line2: entry.label,
    deepLink: DEEP_LINK,
  }));
}

/** Earliest upcoming entry of the coach plan (meal, training/rest or reminder). */
export function nextCoachAction(
  plan: CoachPlan | null | undefined,
  now: number,
): { time: string; title: string; kind: 'meal' | 'training' | 'rest' | 'reminder'; mealId?: string } | null {
  if (!plan || plan.day !== dayKey(new Date(now))) return null;
  const nowMin = nowMinutes(now);
  const entries: Array<{ order: number; time: string; title: string; kind: 'meal' | 'training' | 'rest' | 'reminder'; mealId?: string }> = [];
  for (const meal of plan.meals) {
    if (meal.done) continue;
    const order = timeToMinutes(meal.time);
    if (order <= nowMin) continue;
    entries.push({ order, time: meal.time, title: `${SLOT_LABELS[meal.slot]}: ${meal.title}`, kind: 'meal', mealId: meal.id });
  }
  if (plan.training.kind === 'plan' && plan.training.time) {
    const order = timeToMinutes(plan.training.time);
    if (order > nowMin) entries.push({ order, time: plan.training.time, title: `Trening: ${plan.training.title}`, kind: 'training' });
  }
  if (plan.training.kind === 'rest' && plan.training.time) {
    const order = timeToMinutes(plan.training.time);
    if (order > nowMin) entries.push({ order, time: plan.training.time, title: plan.training.activity, kind: 'rest' });
  }
  for (const reminder of plan.reminders) {
    // Meal reminders only announce the planned meal, which is listed separately.
    if (reminder.kind === 'meal' || reminder.mealId) continue;
    const order = timeToMinutes(reminder.time);
    if (order > nowMin) entries.push({ order, time: reminder.time, title: reminder.title, kind: 'reminder' });
  }
  entries.sort((a, b) => a.order - b.order);
  const first = entries[0];
  return first ? { time: first.time, title: first.title, kind: first.kind, ...(first.mealId ? { mealId: first.mealId } : {}) } : null;
}

function reminderActions(reminder: CoachReminder): CoachReminderAction[] {
  const kind = reminder.kind ?? (reminder.mealId ? 'meal' : /woda/i.test(reminder.title) ? 'water' : /trening/i.test(reminder.title) ? 'training' : 'custom');
  const actions: CoachReminderAction[] = [];
  if (kind === 'water') actions.push({ action: 'water', label: '+250 ml', kind: 'water' });
  if (kind === 'meal' && reminder.mealId) {
    actions.push({ action: 'coach-meal-done', label: 'Zjedzone', kind: 'custom' });
  }
  actions.push({ action: 'snooze', label: 'Odłóż 15 min', kind: 'snooze' });
  return actions;
}

/** Today's reminder occurrences that are still in the future. */
export function coachReminderOccurrences(plan: CoachPlan, now: number): CoachReminderOccurrence[] {
  if (!plan.remindersEnabled) return [];
  const today = dayKey(new Date(now));
  if (plan.day !== today) return [];
  const date = new Date(now);
  const out: CoachReminderOccurrence[] = [];
  for (const reminder of plan.reminders) {
    const minutes = timeToMinutes(reminder.time);
    const at = new Date(
      date.getFullYear(),
      date.getMonth(),
      date.getDate(),
      Math.floor(minutes / 60),
      minutes % 60,
      0,
      0,
    ).getTime();
    if (at <= now + 30_000) continue;
    out.push({
      id: `coach-${plan.day}-${reminder.id}`,
      at,
      title: reminder.title,
      body: reminder.body,
      deepLink: DEEP_LINK,
      category: 'coach',
      actions: reminderActions(reminder),
      payload: reminder.mealId,
      snoozeMinutes: 15,
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Local fallback survey when the user has not configured a meal plan yet. */
export function coachSurvey(survey: MealSurveyAnswers | null | undefined): MealSurveyAnswers {
  return survey ?? DEFAULT_MEAL_SURVEY;
}

/* ------------------------- adaptation, review, streak ------------------------ */

function dayDifference(laterDay: string, earlierDay: string): number {
  const later = new Date(`${laterDay}T12:00:00`).getTime();
  const earlier = new Date(`${earlierDay}T12:00:00`).getTime();
  if (!Number.isFinite(later) || !Number.isFinite(earlier)) return 0;
  return Math.round((later - earlier) / 86_400_000);
}

function shiftDay(day: string, deltaDays: number): string {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + deltaDays);
  return dayKey(date);
}

/** Average weekly weight change over the recent window; null with fewer than two weigh-ins. */
export function estimateWeeklyWeightTrend(
  weightLog: WeightEntry[],
  now: number = Date.now(),
  windowDays = 21,
): number | null {
  const today = dayKey(new Date(now));
  const sorted = weightLog
    .filter((entry) => Number.isFinite(entry.weightKg) && entry.weightKg > 0 && /^\d{4}-\d{2}-\d{2}$/.test(entry.day))
    .filter((entry) => {
      const age = dayDifference(today, entry.day);
      return age >= 0 && age <= windowDays;
    })
    .sort((a, b) => a.day.localeCompare(b.day));
  if (sorted.length < 2) return null;
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const span = dayDifference(last.day, first.day);
  if (span < 4) return null;
  const perWeek = ((last.weightKg - first.weightKg) / span) * 7;
  return Math.round(perWeek * 100) / 100;
}

export type AdaptiveGoalSuggestion = {
  goals: FitGoals;
  deltaKcal: number;
  trendKgPerWeek: number;
  targetKgPerWeek: number;
  reason: string;
};

/**
 * MacroFactor-style adaptive targets: compares the observed weight trend with
 * the goal from the body profile and nudges daily calories (max 250 kcal per
 * suggestion). Returns null when the data is insufficient or on target.
 */
export function suggestAdaptiveGoals(
  goals: FitGoals,
  profile: BodyProfile | null,
  weightLog: WeightEntry[],
  now: number = Date.now(),
): AdaptiveGoalSuggestion | null {
  if (!profile) return null;
  const trend = estimateWeeklyWeightTrend(weightLog, now);
  if (trend === null) return null;
  const target = profile.goal === 'lose' ? -0.5 : profile.goal === 'gain' ? 0.25 : 0;
  const diff = target - trend;
  const rawDelta = Math.round(((diff * 7700) / 7 / 25)) * 25;
  const deltaKcal = Math.max(-250, Math.min(250, rawDelta));
  if (Math.abs(deltaKcal) < 50) return null;
  const nextKcal = Math.max(1200, Math.round(goals.kcal + deltaKcal));
  const actualDelta = nextKcal - Math.round(goals.kcal);
  if (actualDelta === 0) return null;
  const ratio = nextKcal / Math.max(1, goals.kcal);
  const macros = roundMacros({
    kcal: nextKcal,
    protein: goals.protein * ratio,
    fat: goals.fat * ratio,
    carbs: goals.carbs * ratio,
  });
  return {
    goals: {
      kcal: nextKcal,
      protein: Math.max(1, Math.round(macros.protein)),
      fat: Math.max(1, Math.round(macros.fat)),
      carbs: Math.max(1, Math.round(macros.carbs)),
    },
    deltaKcal: actualDelta,
    trendKgPerWeek: trend,
    targetKgPerWeek: target,
    reason: `Trend masy ${trend >= 0 ? '+' : ''}${trend.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} kg/tydz. przy celu ${target >= 0 ? '+' : ''}${target.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} kg/tydz. - korekta ${actualDelta > 0 ? '+' : ''}${actualDelta} kcal.`,
  };
}

/** Consecutive days with at least one saved workout, counting from today (or yesterday). */
export function workoutStreak(history: WorkoutSession[], now: number = Date.now()): number {
  const days = new Set(history.map((session) => session.date).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)));
  if (days.size === 0) return 0;
  const today = dayKey(new Date(now));
  let cursor = days.has(today) ? today : shiftDay(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

export type CoachWeeklyReview = {
  workouts7d: number;
  activeDays7d: number;
  trainingStreak: number;
  weightDeltaKg: number | null;
  weightEntries: number;
  summary: string;
};

/** Weekly check-in summary (same role as the weekly review in MacroFactor/Hevy). */
export function buildCoachWeeklyReview(
  history: WorkoutSession[],
  weightLog: WeightEntry[],
  now: number = Date.now(),
): CoachWeeklyReview {
  const today = dayKey(new Date(now));
  const recentWorkouts = history.filter((session) => {
    const age = dayDifference(today, session.date);
    return age >= 0 && age < 7;
  });
  const activeDays = new Set(recentWorkouts.map((session) => session.date));
  const trend = estimateWeeklyWeightTrend(weightLog, now, 7);
  const weightEntries = weightLog.filter((entry) => {
    const age = dayDifference(today, entry.day);
    return age >= 0 && age < 7;
  }).length;
  const streak = workoutStreak(history, now);
  const parts: string[] = [];
  parts.push(`Treningi w 7 dni: ${recentWorkouts.length} (${activeDays.size} ${activeDays.size === 1 ? 'dzień' : 'dni'}).`);
  if (streak > 0) parts.push(`Seria treningowa: ${streak} ${streak === 1 ? 'dzień' : 'dni'}.`);
  if (trend !== null) {
    parts.push(`Masa: ${trend >= 0 ? '+' : ''}${trend.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} kg/tydz.`);
  } else {
    parts.push('Masa: za mało ważeń w tym tygodniu.');
  }
  return {
    workouts7d: recentWorkouts.length,
    activeDays7d: activeDays.size,
    trainingStreak: streak,
    weightDeltaKg: trend,
    weightEntries,
    summary: parts.join(' '),
  };
}
