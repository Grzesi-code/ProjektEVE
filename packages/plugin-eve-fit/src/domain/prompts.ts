/**
 * Prompts for EVE Fit: the chat persona, the meal-photo recognition request
 * and the per-message context block (day balance, goals, meal history, plan).
 *
 * Hard rules baked into the persona (task requirement): no disease diagnosis,
 * no invented numbers, concrete advice only. Nutrition numbers in answers come
 * exclusively from the context block the plugin injects — never from memory.
 */
import { dayBalance, kcalRange, mealMacros, roundMacros } from './nutrition';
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
  '{"items":[{"name":"nazwa po polsku","grams":150,"confidence":"high"}]}',
  '',
  'Zasady:',
  '- grams: szacowana gramatura porcji w gramach (liczba całkowita).',
  '- confidence: "high" gdy składnik jest jednoznaczny, "medium" gdy podobny,',
  '  "low" gdy heavily zasłonięty lub niepewny.',
  '- NIE podawaj kalorii ani makroskładników — ich nie znasz; wartości pochodzą',
  '  z bazy produktów w aplikacji.',
  '- Jeśli na zdjęciu nie widać jedzenia, odpowiedz {"items":[]}.',
  '- Maksymalnie 15 składników; nie duplikuj tych samych pozycji.',
].join('\n');

export type FitContextInput = {
  day: string;
  goals: FitGoals;
  meals: Meal[];
  plan?: TrainingPlan | null;
  history?: WorkoutSession[];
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
  if (input.history && input.history.length > 0) {
    const last = input.history[input.history.length - 1]!;
    lines.push(`Ostatni trening: ${last.date}${last.dayName ? ` (${last.dayName})` : ''}.`);
  }
  return lines.join('\n');
}