/**
 * Prompts for EVE Fit: the chat persona, the meal-photo recognition request
 * and the per-message context block (day balance, goals, meal history, plan).
 *
 * Hard rules baked into the persona (task requirement): no disease diagnosis,
 * no invented numbers, concrete advice only. Nutrition numbers in answers come
 * exclusively from the context block the plugin injects — never from memory.
 */
import { dayBalance, kcalRange, mealMacros, roundMacros } from './nutrition';
import {
  ACTIVITY_LABELS,
  BMI_CATEGORY_LABELS,
  BODY_GOAL_LABELS,
  SEX_LABELS,
  calculateBody,
  weightChange,
  type BodyProfile,
  type WeightEntry,
} from './body';
import {
  DIET_LABELS,
  GOAL_LABELS,
  SLOT_LABELS,
  planDayForDayKey,
  recipeAllowed,
  recipeMacros,
  slotPattern,
  suggestMealTimes,
  type MealPlan,
  type MealSurveyAnswers,
  type PlanRecipe,
} from './mealPlan';
import type { CoachPlan } from './coach';
import type { FitGoals, Meal, TrainingPlan, WorkoutSession } from './types';

/** Session instruction key for the Fit persona (synced via host.ai.syncChatInstructions). */
export const FIT_PERSONA_KEY = 'eve.plugin.fit.persona';
/** Session instruction key for the fresh Fit context block. */
export const FIT_CONTEXT_KEY = 'eve.plugin.fit.context';

export const FIT_PERSONA_PROMPT = [
  'Jesteś EVE Fit — asystentem treningowym i żywieniowym w aplikacji EVE.',
  '',
  'Zasady twarde:',
  '- Nie stawiasz diagnoz ani nie sugerujesz leczenia chorób. Przy bólach,',
  '  kontuzjach, chorobach lub wątpliwościach zdrowotnych kierujesz do lekarza',
  '  lub fizjoterapeuty i kończysz temat.',
  '- Nie wymyślasz liczb. Kalorie i makro podajesz WYŁĄCZNIE z bloku kontekstu',
  '  (bilans dnia, cele, historia posiłków). Jeśli danej wartości nie ma w',
  '  kontekście, mówisz wprost, że jej nie znasz — nie zgadujesz.',
  '- Nie zalecasz głodówek ani skrajnych diet. Zakres kalorii i celów bierzesz',
  '  z profilu użytkownika; nie zmieniajesz celów na własną rękę.',
  '- Rady są konkretne i wykonalne: jedno jasne działanie naraz, bez lania wody.',
  '- Odpowiadasz po polsku, zwięźle, rzeczowo. Bez emoji.',
  '',
  'Gdy użytkownik pyta o bilans lub postęp, możesz użyć kart eve-card',
  '(stats dla bilansu dnia, progress dla postępu celu) z danymi z kontekstu.',
  'Przypomnienia o posiłku lub treningu twórz jako kartę reminder tylko,',
  'gdy użytkownik wprost poprosi o przypomnienie o konkretnej godzinie.',
].join('\n');

/**
 * Prompt for the one-shot vision call. The model must answer with strict JSON:
 * ingredient names + estimated grams + confidence. It must NOT produce kcal —
 * those come from the product database, never from the model.
 */
export const MEAL_RECOGNITION_PROMPT = [
  'Przeanalizuj zdjęcie posiłku i wypisz składniki (potrawy i produkty widoczne na talerzu/tarze).',
  '',
  'Odpowiedz WYŁĄCZNIE poprawnym JSON-em bez żadnego innego tekstu, w formacie:',
  '{"dish":"nazwa dania po polsku","confidence":"high","question":"krótkie pytanie gdy nie masz pewności","items":[{"name":"nazwa po polsku","grams":150,"confidence":"high","alternatives":["inna nazwa","jeszcze inna"]}],"options":[{"name":"wariant dania","items":[{"name":"nazwa","grams":150,"confidence":"high"}]}]}',
  '',
  'Zasady:',
  '- dish: krótka nazwa gotowego dania (np. "Pierś z kurczaka z ryżem"), 1-6 słów.',
  '- confidence (poziom główny): "high" tylko gdy wiesz na pewno, co jest na zdjęciu;',
  '  "medium" gdy któryś składnik jest podobny do innego; "low" gdy zdjęcie jest nieostre,',
  '  zasłonięte lub możliwych jest kilka dań.',
  '- Gdy confidence to "medium" lub "low", ustaw "question" na jedno krótkie pytanie po',
  '  polsku o to, co jest w posiłku (np. "Czy to ryż czy kasza?"); przy "high" pomiń pole.',
  '- items: składniki z gramaturą i własnym confidence; przy niepewnym składniku dodaj',
  '  "alternatives" — maksymalnie 3 inne nazwy, które to może być.',
  '- options: gdy danie można zinterpretować na różne sposoby, podaj 2-3 pełne warianty',
  '  z nazwą i własną listą items; pierwszy wariant musi być Twoją główną propozycją.',
  '  Gdy jesteś pewien, podaj przynajmniej 2-3 warianty nazwy tego samego dania.',
  '- grams: szacowana gramatura porcji w gramach (liczba całkowita).',
  '- NIE podawaj kalorii ani makroskładników — ich nie znasz; wartości pochodzą',
  '  z bazy produktów w aplikacji.',
  '- Jeśli na zdjęciu nie widać jedzenia, odpowiedz {"items":[]}.',
  '- Maksymalnie 15 składników; nie duplikuj tych samych pozycji.',
].join('\n');

/** System instruction for the one-shot meal-plan generation (strict JSON). */
export const MEAL_PLAN_SYSTEM_PROMPT = [
  'Jesteś asystentem żywieniowym EVE Fit. Układasz 7-dniowy plan posiłków na podstawie ankiety użytkownika.',
  'Nie stawiasz diagnoz medycznych. Przy chorobach lub wątpliwościach zdrowotnych odsyłasz do lekarza.',
  'Nie wymyślasz przepisów ani wartości odżywczych: wybierasz WYŁĄCZNIE recipeId z podanego katalogu.',
  'Nie zalecasz głodówek ani skrajnych diet.',
  'Odpowiadasz WYŁĄCZNIE poprawnym JSON-em, bez komentarzy i bez emoji, po polsku.',
].join('\n');

/**
 * Builds the one-shot prompt for the meal-plan wizard. The model receives the
 * survey answers, daily goals and the filtered local recipe catalog; it may
 * only pick recipe ids and times. Kcal/macros are computed locally afterwards.
 */
export function buildMealPlanPrompt(
  answers: MealSurveyAnswers,
  goals: FitGoals,
  recipes: PlanRecipe[],
  bodyProfile?: BodyProfile | null,
): string {
  const pattern = slotPattern(answers.mealsPerDay);
  const catalog = recipes.filter((recipe) => recipeAllowed(recipe, answers));
  const lines: string[] = [];
  lines.push('Ułóż 7-dniowy plan żywieniowy (poniedziałek-niedziela) na podstawie ankiety.');
  lines.push('');
  lines.push('Ankieta:');
  lines.push(`- Cel: ${GOAL_LABELS[answers.goal]}.`);
  lines.push(`- Dieta: ${DIET_LABELS[answers.diet]}.`);
  lines.push(`- Liczba posiłków dziennie: ${answers.mealsPerDay} (wzór slotów: ${pattern.join(', ')}).`);
  lines.push(`- Okno posiłków: pierwszy ${answers.firstMeal}, ostatni ${answers.lastMeal}.`);
  lines.push(`- Czas na gotowanie: ${answers.cookingTime === 'quick' ? 'do 15 minut' : answers.cookingTime === 'medium' ? 'do 30 minut' : 'bez ograniczeń'}.`);
  lines.push(`- Budżet: ${answers.budget === 'low' ? 'oszczędny' : answers.budget === 'medium' ? 'średni' : 'bez ograniczeń'}.`);
  lines.push(`- Pora treningu: ${answers.trainingTime}.`);
  lines.push(`- Unikane produkty: ${answers.avoid.length > 0 ? answers.avoid.join(', ') : 'brak'}.`);
  lines.push(`- Słodycze: ${answers.sweets}.`);
  if (answers.notes && answers.notes.trim().length > 0) lines.push(`- Dodatkowe uwagi: ${answers.notes.trim()}`);
  if (bodyProfile) {
    const calc = calculateBody(bodyProfile);
    lines.push(
      `- Profil ciała: ${SEX_LABELS[bodyProfile.sex]}, ${bodyProfile.age} lat, ${bodyProfile.heightCm} cm, ${bodyProfile.weightKg} kg, BMI ${calc.bmi} (${BMI_CATEGORY_LABELS[calc.bmiCategory]}), TDEE ok. ${calc.tdee} kcal.`,
    );
  }
  lines.push(`- Cel dnia: ${goals.kcal} kcal, B:${goals.protein} g, T:${goals.fat} g, W:${goals.carbs} g.`);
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
  lines.push('{"summary":"krótkie podsumowanie planu","hydrationMl":2000,"tips":["konkretna wskazówka"],"days":[{"meals":[{"slot":"breakfast","recipeId":"b-owsianka-banan","time":"07:30"}]}]}');
  lines.push('');
  lines.push('Zasady:');
  lines.push('- "days": dokładnie 7 dni w kolejności poniedziałek-niedziela.');
  lines.push(`- Każdy dzień: dokładnie ${answers.mealsPerDay} posiłków, sloty zgodne ze wzorem (${pattern.join(', ')}).`);
  lines.push('- "time": HH:MM, godziny rosnąco w ciągu dnia, między pierwszym a ostatnim posiłkiem z ankiety.');
  lines.push('- Respektuj dietę i unikane produkty (alergeny).');
  lines.push('- "summary": 1-2 zdania po polsku. "tips": 3-6 konkretnych wskazówek po polsku, bez emoji i bez diagnoz.');
  lines.push('- "hydrationMl": liczba między 1500 a 3500.');
  return lines.join('\n');
}

export type FitContextInput = {
  day: string;
  goals: FitGoals;
  meals: Meal[];
  plan?: TrainingPlan | null;
  history?: WorkoutSession[];
  mealPlan?: MealPlan | null;
  coachPlan?: CoachPlan | null;
  bodyProfile?: BodyProfile | null;
  weightLog?: WeightEntry[];
};

function formatMacros(m: { kcal: number; protein: number; fat: number; carbs: number }): string {
  const r = roundMacros(m);
  return `${r.kcal} kcal (B:${r.protein} g, T:${r.fat} g, W:${r.carbs} g)`;
}

/**
 * Builds the per-message context block. Numbers here are computed locally from
 * the plugin database, so the model can quote them without inventing anything.
 */
export function buildFitContext(input: FitContextInput): string {
  const lines: string[] = [];
  const balance = dayBalance(input.day, input.meals, input.goals);
  const totals = balance.totals;
  const range = kcalRange(totals.kcal, totals.kcal > 0 ? 'medium' : 'high');
  lines.push(`[EVE Fit — kontekst (${input.day})]`);
  lines.push(`Cel dnia: ${input.goals.kcal} kcal, B:${input.goals.protein} g, T:${input.goals.fat} g, W:${input.goals.carbs} g.`);
  lines.push(`Zjedzone dziś: ${formatMacros(totals)} (pamiętaj o niepewności szacunku: ok. ${Math.round(range.min)}–${Math.round(range.max)} kcal).`);
  const remaining = balance.remaining;
  lines.push(
    `Pozostało do celu: ${Math.max(0, Math.round(remaining.kcal))} kcal, B:${Math.round(remaining.protein)} g, T:${Math.round(remaining.fat)} g, W:${Math.round(remaining.carbs)} g.`,
  );
  if (input.meals.length > 0) {
    lines.push('Posiłki dzisiaj:');
    for (const meal of input.meals) {
      const title = meal.title && meal.title.trim().length > 0 ? meal.title.trim() : 'Posiłek';
      const items = meal.items
        .map((item) => `${item.name} ${Math.round(item.grams)} g${item.product ? '' : ' (brak danych o produkcie)'}`)
        .join(', ');
      lines.push(`- ${title}: ${formatMacros(roundMacros(mealMacros(meal)))} — ${items}`);
    }
  } else {
    lines.push('Posiłki dzisiaj: brak.');
  }
  if (input.plan) {
    const dayNames = input.plan.days.map((d) => d.name).join(', ');
    lines.push(`Plan treningowy: ${input.plan.name} (dni: ${dayNames}).`);
  }
  if (input.mealPlan) {
    const planAnswers = input.mealPlan.answers;
    lines.push(
      `Plan żywieniowy: cel ${GOAL_LABELS[planAnswers.goal]}, dieta ${DIET_LABELS[planAnswers.diet]}, ${planAnswers.mealsPerDay} posiłki dziennie, okno ${planAnswers.firstMeal}-${planAnswers.lastMeal}${planAnswers.avoid.length > 0 ? `, unika: ${planAnswers.avoid.join(', ')}` : ''}.`,
    );
    if (planAnswers.notes && planAnswers.notes.trim().length > 0) {
      lines.push(`Uwagi do planu: ${planAnswers.notes.trim()}.`);
    }
    const plannedDay = planDayForDayKey(input.mealPlan, input.day);
    if (plannedDay) {
      lines.push('Zaplanowane posiłki na dziś:');
      for (const meal of plannedDay.meals) {
        const macros = roundMacros(meal.macros);
        lines.push(
          `- ${meal.time} ${SLOT_LABELS[meal.slot]}: ${meal.title} (${macros.kcal} kcal, B:${macros.protein} g, T:${macros.fat} g, W:${macros.carbs} g)`,
        );
      }
    }
  }
  if (input.coachPlan && input.coachPlan.day === input.day) {
    const coach = input.coachPlan;
    lines.push(`Plan trenera EVE na dziś (${coach.source === 'ai' ? 'AI' : 'lokalny'}): ${coach.focus}.`);
    if (coach.rationale.trim().length > 0) lines.push(`Uzasadnienie planu: ${coach.rationale}`);
    lines.push(`Nawodnienie z planu: ${coach.hydrationMl} ml.`);
    if (coach.meals.length > 0) {
      lines.push('Posiłki z planu trenera:');
      for (const meal of coach.meals) {
        const macros = roundMacros(meal.macros);
        lines.push(
          `- ${meal.time} ${SLOT_LABELS[meal.slot]}: ${meal.title}${meal.done ? ' (zjedzone)' : ''} (${macros.kcal} kcal, B:${macros.protein} g, T:${macros.fat} g, W:${macros.carbs} g)`,
        );
      }
    }
    if (coach.training.kind === 'plan') {
      lines.push(`Trening z planu: ${coach.training.time} ${coach.training.title}.`);
    } else {
      lines.push(`Aktywność z planu: ${coach.training.activity}${coach.training.time ? ` (${coach.training.time})` : ''}.`);
    }
    if (coach.reminders.length > 0) {
      lines.push(`Przypomnienia z planu: ${coach.reminders.map((reminder) => `${reminder.time} ${reminder.title}`).join('; ')}.`);
    }
  }
  if (input.bodyProfile) {
    const profile = input.bodyProfile;
    const calc = calculateBody(profile);
    lines.push(
      `Profil ciała: ${SEX_LABELS[profile.sex]}, ${profile.age} lat, wzrost ${profile.heightCm} cm, masa ${profile.weightKg} kg, aktywność: ${ACTIVITY_LABELS[profile.activity]}, cel: ${BODY_GOAL_LABELS[profile.goal]}.`,
    );
    lines.push(
      `Kalkulator: BMI ${calc.bmi} (${BMI_CATEGORY_LABELS[calc.bmiCategory]}), zakres prawidłowej masy ${calc.healthyWeightMinKg}–${calc.healthyWeightMaxKg} kg, BMR ${calc.bmr} kcal, TDEE ${calc.tdee} kcal, cel kaloryczny ${calc.targetKcal} kcal (${calc.deltaKcal >= 0 ? '+' : ''}${calc.deltaKcal} kcal wobec utrzymania), woda ok. ${calc.waterMl} ml.`,
    );
  }
  if (input.weightLog && input.weightLog.length > 0) {
    const latest = [...input.weightLog].sort((a, b) => a.day.localeCompare(b.day)).at(-1)!;
    const month = weightChange(input.weightLog, 30);
    lines.push(
      `Ostatnie ważenie: ${latest.weightKg} kg (${latest.day})${month ? `; zmiana z ostatnich 30 dni: ${month.deltaKg >= 0 ? '+' : ''}${month.deltaKg} kg` : ''}.`,
    );
  }
  if (input.history && input.history.length > 0) {
    const last = input.history[input.history.length - 1]!;
    lines.push(`Ostatni trening: ${last.date}${last.dayName ? ` (${last.dayName})` : ''}.`);
  }
  return lines.join('\n');
}