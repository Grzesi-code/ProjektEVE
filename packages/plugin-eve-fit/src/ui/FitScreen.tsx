/**
 * EVE Fit tab root: day balance, meal journal, quick actions and internal
 * navigation to the editor, plans, workout, history and goals.
 *
 * The plugin owns no router routes — everything lives inside this one screen
 * (a small internal stack), so the host only mounts a single component.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, AppState, BackHandler, FlatList, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  CalendarDays,
  Calculator,
  Camera,
  ChevronRight,
  Dumbbell,
  History,
  Plus,
  Sparkles,
  Target,
  Utensils,
  MessageSquare,
} from 'lucide-react-native';
import {
  AppText,
  BackButton,
  Card,
  Divider,
  EmptyState,
  Header,
  ListRow,
  Pill,
  Screen,
  SectionLabel,
  Sheet,
  SwipeBackView,
  colors,
  haptic,
  radius,
  space,
} from '@eve/ui';
import type { PluginHost } from '@eve/plugin-sdk';
import { dayBalance, dayKey, kcalRange, mealMacros, roundMacros } from '../domain/nutrition';
import {
  MEAL_RECOGNITION_PROMPT,
  MEAL_PLAN_SYSTEM_PROMPT,
  buildFitContext,
  buildMealPlanPrompt,
  FIT_CONTEXT_KEY,
  FIT_PERSONA_KEY,
  FIT_PERSONA_PROMPT,
} from '../domain/prompts';
import { parseRecognition } from '../domain/recognition';
import {
  BMI_CATEGORY_LABELS,
  calculateBody,
  type BodyProfile,
  type WeightEntry,
} from '../domain/body';
import {
  SLOT_LABELS,
  generateLocalMealPlan,
  nextMealOccurrence,
  parseAiMealPlan,
  plannedMealToMeal,
  swapPlannedMeal,
  weekdayIndexFromDayKey,
  type MealPlan,
  type MealSurveyAnswers,
  type PlannedMeal,
  type PlanRecipe,
} from '../domain/mealPlan';
import type { FitGoals, Meal, TrainingDay, TrainingPlan, WorkoutSession } from '../domain/types';
import {
  buildCoachWeeklyReview,
  coachMealToMeal,
  markCoachMealDone,
  nextCoachMeal,
  suggestAdaptiveGoals,
  type AdaptiveGoalSuggestion,
  type CoachCheckIn,
  type CoachPlan,
  type CoachWeeklyReview,
} from '../domain/coach';
import {
  deleteMeal,
  getBodyProfile,
  getCoachPlan,
  getGoals,
  getMealPlan,
  getSetting,
  getWeightLog,
  listMeals,
  listPlans,
  listWorkouts,
  saveBodyProfile,
  saveCoachPlan,
  saveMeal,
  saveMealPlan,
  saveWeightLog,
  setGoals,
  setSetting,
  type FitDb,
} from '../data/database';
import { deletePhotoFile, MEAL_PHOTO_PICKER_OPTIONS, saveKeptPhoto } from '../data/photos';
import { MEAL_RECIPES } from '../data/mealRecipes';
import { syncMealSchedule } from '../data/mealSchedule';
import { coachPlanForDay, generateCoachPlan } from '../data/coach';
import { syncCoachSchedule } from '../data/coachSchedule';
import { addWaterMl, applyWidgetActions, readWaterMl, syncFitDashboard } from '../data/fitWidget';
import { ConfidenceChip, SourceChip, formatKcal, MacroBar, ProgressBar } from './bits';
import { MealEditor, type MealDraft } from './MealEditor';
import { GoalsSheet } from './GoalsSheet';
import { PlansView } from './PlansView';
import { WorkoutView } from './WorkoutView';
import { HistoryView } from './HistoryView';
import { MealPlanWizard } from './MealPlanWizard';
import { MealPlanView } from './MealPlanView';
import { MealSuggestionsSheet } from './MealSuggestionsSheet';
import { BodyView } from './BodyView';
import { CoachView } from './CoachView';

type FitView =
  | { kind: 'home' }
  | { kind: 'editor'; draft: MealDraft }
  | { kind: 'plans' }
  | { kind: 'plan'; plan: TrainingPlan }
  | { kind: 'workout'; plan: TrainingPlan; day: TrainingDay }
  | { kind: 'history' }
  | { kind: 'mealWizard'; initial: MealSurveyAnswers | null }
  | { kind: 'mealPlan' }
  | { kind: 'coach' }
  | { kind: 'body' };

export function FitScreen({ host, db }: { host: PluginHost; db: FitDb }) {
  const [stack, setStack] = useState<FitView[]>([{ kind: 'home' }]);
  const [day] = useState(() => dayKey(new Date()));
  const [meals, setMeals] = useState<Meal[]>([]);
  const [goals, setGoalsState] = useState<FitGoals | null>(null);
  const [plans, setPlans] = useState<TrainingPlan[]>([]);
  const [history, setHistory] = useState<WorkoutSession[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [mealPlan, setMealPlanState] = useState<MealPlan | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [bodyProfile, setBodyProfile] = useState<BodyProfile | null>(null);
  const [weightLog, setWeightLog] = useState<WeightEntry[]>([]);
  const [waterMl, setWaterMl] = useState(0);
  const [coachPlan, setCoachPlanState] = useState<CoachPlan | null>(null);
  const [coachBusy, setCoachBusy] = useState(false);

  const view = stack[stack.length - 1]!;
  const push = useCallback((next: FitView) => setStack((prev) => [...prev, next]), []);
  const back = useCallback(() => setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev)), []);

  // Hardware/system back steps through the internal stack instead of leaving the tab.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) {
        back();
        return true;
      }
      return false;
    });
    return () => subscription.remove();
  }, [back, stack.length]);

  const pushed = useCallback(
    (node: ReactNode) => <SwipeBackView onBack={back}>{node}</SwipeBackView>,
    [back],
  );

  const reload = useCallback(async () => {
    const [mealRows, goalRows, planRows, workoutRows, mealPlanRow, bodyRow, weightRows, water, coachRow] =
      await Promise.all([
        listMeals(db, day),
        getGoals(db),
        listPlans(db),
        listWorkouts(db),
        getMealPlan(db),
        getBodyProfile(db),
        getWeightLog(db),
        readWaterMl(db, day),
        getCoachPlan(db),
      ]);
    setMeals(mealRows);
    setGoalsState(goalRows);
    setPlans(planRows);
    setHistory(workoutRows);
    setMealPlanState(mealPlanRow);
    setBodyProfile(bodyRow);
    setWeightLog(weightRows);
    setWaterMl(water);
    setCoachPlanState(coachRow);
  }, [db, day]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Applies widget/notification quick actions (water, coach meal) and refreshes state. */
  const drainWidgetActions = useCallback(async () => {
    try {
      const applied = await applyWidgetActions(host, db);
      if (applied > 0) {
        const nextPlan = await getCoachPlan(db);
        await syncCoachSchedule(host, db, nextPlan, Date.now(), mealPlan);
        await reload();
      }
    } catch {
      // widget actions are best effort
    }
  }, [db, host, mealPlan, reload]);

  useEffect(() => {
    void drainWidgetActions();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void drainWidgetActions();
    });
    return () => subscription.remove();
  }, [drainWidgetActions]);

  const addWater = useCallback(
    async (amount: number) => {
      try {
        haptic('select');
        const next = await addWaterMl(db, day, amount);
        setWaterMl(next);
      } catch {
        host.showNotice('Nie udało się zapisać wody.');
      }
    },
    [day, db, host],
  );

  // Keep the EVE Fit dashboard widget in sync with the current day.
  useEffect(() => {
    if (goals === null) return;
    void syncFitDashboard(host, db, mealPlan, Date.now(), coachPlan).catch(() => {});
  }, [bodyProfile, coachPlan, db, goals, host, mealPlan, meals, waterMl, weightLog]);

  const balance = useMemo(
    () => (goals ? dayBalance(day, meals, goals) : null),
    [day, meals, goals],
  );

  /**
   * Photo → configurator opens immediately with a loading state → the vision
   * call fills in the AI suggestion, clarifying question and three options.
   * The picker's cached copy is deleted right away; base64 lives only in memory
   * while the configurator is open and disappears on save/cancel.
   */
  const startPhotoMeal = useCallback(
    async (source: 'camera' | 'library') => {
      const permission =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        host.showNotice('Brak zgody na dostęp do zdjęć.');
        return;
      }
      try {
        const result =
          source === 'camera'
            ? await ImagePicker.launchCameraAsync({ ...MEAL_PHOTO_PICKER_OPTIONS, mediaTypes: ['images'] })
            : await ImagePicker.launchImageLibraryAsync({ ...MEAL_PHOTO_PICKER_OPTIONS, mediaTypes: ['images'] });
        const asset = result.canceled ? undefined : result.assets[0];
        if (!asset?.base64) {
          host.showNotice('Nie wybrano zdjęcia.');
          return;
        }
        const mime = asset.mimeType ?? 'image/jpeg';
        const clientId = `photo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const baseDraft: MealDraft = {
          clientId,
          day,
          title: '',
          items: [],
          recognized: false,
          recognizing: true,
          photoBase64: asset.base64,
          photoMime: mime,
        };
        deletePhotoFile(asset.uri);
        push({ kind: 'editor', draft: baseDraft });

        let populated: MealDraft;
        try {
          const raw = await host.ai.generateWithImage(MEAL_RECOGNITION_PROMPT, {
            base64: asset.base64,
            mime,
            name: 'posiłek',
          });
          const parsed = parseRecognition(raw);
          if (parsed) {
            const stamp = Date.now().toString(36);
            const parsedItems = parsed.items.map((item, index) => ({
              ...item,
              id: `rec-${stamp}-${index}`,
            }));
            const options = (parsed.options ?? []).map((option) => ({
              name: option.name,
              items: option.items.map((item) => ({ ...item })),
            }));
            populated = {
              ...baseDraft,
              recognizing: false,
              recognized: true,
              title: parsed.dish ?? options[0]?.name ?? '',
              items: parsedItems,
              recognition: {
                dish: parsed.dish,
                confidence: parsed.confidence,
                question: parsed.question,
                options: options.length > 0 ? options : undefined,
              },
            };
          } else {
            populated = { ...baseDraft, recognizing: false, recognized: false };
            host.showNotice('Nie rozpoznano składników — uzupełnij posiłek ręcznie.');
          }
        } catch {
          populated = { ...baseDraft, recognizing: false, recognized: false };
          host.showNotice('Nie udało się przeanalizować zdjęcia. Wpisz składniki ręcznie.');
        }
        // Replace the loading draft only if the configurator is still open.
        setStack((prev) =>
          prev.map((entry) =>
            entry.kind === 'editor' && entry.draft.clientId === clientId
              ? { kind: 'editor' as const, draft: populated }
              : entry,
          ),
        );
      } catch {
        host.showNotice('Nie wybrano zdjęcia.');
      }
    },
    [day, host, push],
  );

  /** Dedicated Fit conversation: create once, refresh persona + context, open. */
  const openFitChat = useCallback(async () => {
    if (goals === null) return;
    setBusy('Otwieram czat Fit…');
    try {
      let sessionID = await getSetting(db, 'fitChatSessionID');
      if (!sessionID) {
        const created = await host.ai.createChatSession('EVE Fit');
        sessionID = created.sessionID;
        await setSetting(db, 'fitChatSessionID', sessionID);
      }
      const activePlan = plans[0] ?? null;
      await host.ai.syncChatInstructions(sessionID, {
        [FIT_PERSONA_KEY]: FIT_PERSONA_PROMPT,
        [FIT_CONTEXT_KEY]: buildFitContext({
          day,
          goals,
          meals,
          plan: activePlan,
          history,
          mealPlan,
          coachPlan: coachPlanForDay(coachPlan, day),
          bodyProfile,
          weightLog,
        }),
      });
      host.openChat(sessionID);
    } catch {
      host.showNotice('Czat Fit wymaga uruchomionego silnika EVE.');
    } finally {
      setBusy(null);
    }
  }, [bodyProfile, coachPlan, db, day, goals, history, host, mealPlan, meals, plans, weightLog]);

  /** Wizard finish: AI plan when the local engine answers with valid JSON, otherwise local plan. */
  const generatePlan = useCallback(
    async (answers: MealSurveyAnswers) => {
      if (!goals) throw new Error('Brak celów dnia.');
      const now = Date.now();
      const local = generateLocalMealPlan(answers, goals, MEAL_RECIPES, now);
      let next = local;
      let notice = 'Plan żywieniowy ułożony lokalnie.';
      try {
        const raw = await host.ai.generateText(buildMealPlanPrompt(local.answers, goals, MEAL_RECIPES, bodyProfile), {
          system: MEAL_PLAN_SYSTEM_PROMPT,
        });
        const parsed = parseAiMealPlan(raw, local.answers, goals, MEAL_RECIPES, now);
        if (parsed) {
          next = parsed;
          notice = 'Plan żywieniowy ułożony przez AI.';
        } else {
          notice = 'Model nie zwrócił poprawnego planu — plan ułożony lokalnie.';
        }
      } catch {
        notice = 'Silnik AI niedostępny — plan ułożony lokalnie.';
      }
      next = { ...next, remindersEnabled: mealPlan?.remindersEnabled ?? true };
      await saveMealPlan(db, next);
      setMealPlanState(next);
      await syncMealSchedule(host, db, next);
      setStack((prev) => [
        ...prev.filter((entry) => entry.kind !== 'mealWizard' && entry.kind !== 'mealPlan'),
        { kind: 'mealPlan' },
      ]);
      host.showNotice(notice);
    },
    [bodyProfile, db, goals, host, mealPlan],
  );

  const saveBodyProfileAndGoals = useCallback(
    async (next: BodyProfile, nextLog: WeightEntry[]) => {
      const calc = calculateBody(next);
      await saveBodyProfile(db, next);
      await saveWeightLog(db, nextLog);
      await setGoals(db, calc.macros);
      setBodyProfile(next);
      setWeightLog(nextLog);
      setGoalsState(calc.macros);
      host.showNotice(`Profil zapisany. Cel dnia: ${calc.targetKcal} kcal.`);
    },
    [db, host],
  );

  const toggleMealReminders = useCallback(
    async (enabled: boolean) => {
      if (!mealPlan) return;
      if (enabled) host.notifications.requestPermission();
      const next = { ...mealPlan, remindersEnabled: enabled };
      setMealPlanState(next);
      await saveMealPlan(db, next);
      await syncMealSchedule(host, db, next);
      host.showNotice(enabled ? 'Przypomnienia o posiłkach włączone.' : 'Przypomnienia o posiłkach wyłączone.');
    },
    [db, host, mealPlan],
  );

  const swapMeal = useCallback(
    async (weekday: number, mealIndex: number, recipe: PlanRecipe) => {
      if (!mealPlan) return;
      const next = swapPlannedMeal(mealPlan, weekday, mealIndex, recipe);
      setMealPlanState(next);
      await saveMealPlan(db, next);
      await syncMealSchedule(host, db, next);
      host.showNotice(`Zamieniono na: ${recipe.name}.`);
    },
    [db, host, mealPlan],
  );

  const logPlannedMeal = useCallback(
    async (meal: PlannedMeal) => {
      const next = plannedMealToMeal(meal, day, Date.now());
      await saveMeal(db, next);
      await reload();
      host.showNotice(`Dodano do dziennika: ${meal.title}.`);
    },
    [day, db, host, reload],
  );

  const generateCoach = useCallback(
    async (checkIn: CoachCheckIn) => {
      setCoachBusy(true);
      try {
        const now = Date.now();
        const { plan: next, notice } = await generateCoachPlan(host, db, checkIn, now);
        if (next.remindersEnabled && next.reminders.length > 0) host.notifications.requestPermission();
        setCoachPlanState(next);
        await syncCoachSchedule(host, db, next, now, mealPlan);
        await reload();
        host.showNotice(notice);
      } catch {
        host.showNotice('Nie udało się ułożyć planu dnia.');
      } finally {
        setCoachBusy(false);
      }
    },
    [db, host, mealPlan, reload],
  );

  const logCoachMeal = useCallback(
    async (mealId: string) => {
      const active = coachPlanForDay(coachPlan, day);
      if (!active) return;
      const meal = active.meals.find((item) => item.id === mealId);
      if (!meal || meal.done) return;
      try {
        const now = Date.now();
        await saveMeal(db, coachMealToMeal(meal, day, now));
        const next = markCoachMealDone(active, mealId);
        await saveCoachPlan(db, next);
        setCoachPlanState(next);
        await reload();
        await syncCoachSchedule(host, db, next, now, mealPlan);
        host.showNotice(`Dodano do dziennika: ${meal.title}.`);
      } catch {
        host.showNotice('Nie udało się dodać posiłku do dziennika.');
      }
    },
    [coachPlan, day, db, host, mealPlan, reload],
  );

  const startCoachTraining = useCallback(
    (planId: string, dayId: string) => {
      const plan = plans.find((item) => item.id === planId);
      const trainingDay = plan?.days.find((item) => item.id === dayId);
      if (!plan || !trainingDay) {
        host.showNotice('Nie znaleziono treningu w bibliotece — przelicz plan.');
        return;
      }
      push({ kind: 'workout', plan, day: trainingDay });
    },
    [host, plans, push],
  );

  const applyAdaptiveGoals = useCallback(
    async (nextGoals: FitGoals) => {
      try {
        await setGoals(db, nextGoals);
        await reload();
        const now = Date.now();
        const active = coachPlanForDay(coachPlan, day);
        if (active) await syncCoachSchedule(host, db, active, now, mealPlan);
        host.showNotice('Cel dzienny zaktualizowany na podstawie trendu masy.');
      } catch {
        host.showNotice('Nie udało się zapisać nowego celu.');
      }
    },
    [coachPlan, day, db, host, mealPlan, reload],
  );

  const toggleCoachReminders = useCallback(
    async (enabled: boolean) => {
      const active = coachPlanForDay(coachPlan, day);
      if (!active) return;
      if (enabled) host.notifications.requestPermission();
      const next = { ...active, remindersEnabled: enabled };
      setCoachPlanState(next);
      await saveCoachPlan(db, next);
      await syncCoachSchedule(host, db, next, Date.now(), mealPlan);
      host.showNotice(enabled ? 'Przypomnienia trenera włączone.' : 'Przypomnienia trenera wyłączone.');
    },
    [coachPlan, day, db, host, mealPlan],
  );

  const addRecipeToDiary = useCallback(
    async (recipe: PlanRecipe) => {
      const now = Date.now();
      const meal: Meal = {
        id: `meal-${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        day,
        createdAt: now,
        title: recipe.name,
        items: recipe.ingredients.map((ingredient, index) => ({
          id: `ing-${now.toString(36)}-${index}`,
          name: ingredient.name,
          grams: ingredient.grams,
          confidence: 'high',
          product: null,
          manualPer100: { ...ingredient.per100 },
        })),
      };
      await saveMeal(db, meal);
      await reload();
      host.showNotice(`Dodano do dziennika: ${recipe.name}.`);
    },
    [day, db, host, reload],
  );

  const saveDraft = useCallback(
    async (draft: MealDraft, keepPhoto: boolean) => {
      const meal: Meal = {
        id: draft.id ?? `meal-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        day: draft.day,
        createdAt: draft.createdAt ?? Date.now(),
        title: draft.title.trim() || undefined,
        items: draft.items,
        // An already-kept photo survives edits; a newly kept one is copied first.
        photoUri: draft.photoUri,
      };
      if (keepPhoto && draft.photoBase64) {
        // The kept photo is copied into the plugin's private dir BEFORE the first
        // save; the in-memory base64 is dropped afterwards.
        const uri = await saveKeptPhoto(draft.photoBase64, meal.id);
        if (uri) meal.photoUri = uri;
      }
      await saveMeal(db, meal);
      await back();
      await reload();
    },
    [back, db, reload],
  );

  const removeMeal = useCallback(
    async (mealID: string, photoUri: string | undefined) => {
      await deleteMeal(db, mealID);
      deletePhotoFile(photoUri);
      await back();
      await reload();
      host.showNotice('Posiłek usunięty.');
    },
    [back, db, host, reload],
  );

  /* --------------------------------- views --------------------------------- */

  const weeklyReview: CoachWeeklyReview = useMemo(
    () => buildCoachWeeklyReview(history, weightLog, Date.now()),
    [history, weightLog],
  );
  const adaptiveSuggestion: AdaptiveGoalSuggestion | null = useMemo(
    () => (goals ? suggestAdaptiveGoals(goals, bodyProfile, weightLog, Date.now()) : null),
    [bodyProfile, goals, weightLog],
  );

  if (view.kind === 'coach') {
    if (!goals) return null;
    return pushed(
      <CoachView
        plan={coachPlan}
        goals={goals}
        plans={plans}
        day={day}
        waterMl={waterMl}
        busy={coachBusy}
        review={weeklyReview}
        adaptive={adaptiveSuggestion}
        onApplyAdaptive={(nextGoals) => void applyAdaptiveGoals(nextGoals)}
        onBack={back}
        onGenerate={(checkIn) => void generateCoach(checkIn)}
        onLogMeal={(mealId) => void logCoachMeal(mealId)}
        onStartTraining={startCoachTraining}
        onToggleReminders={(enabled) => void toggleCoachReminders(enabled)}
        onAddWater={(amount) => void addWater(amount)}
      />,
    );
  }
  if (view.kind === 'editor') {
    return pushed(
      <MealEditor
        host={host}
        db={db}
        day={day}
        draft={view.draft}
        onCancel={back}
        onSave={(draft, keepPhoto) => void saveDraft(draft, keepPhoto)}
        onDelete={view.draft.id ? () => void removeMeal(view.draft.id!, view.draft.photoUri) : undefined}
      />,
    );
  }
  if (view.kind === 'plans') {
    return pushed(<PlansView plans={plans} onBack={back} onOpenPlan={(plan) => push({ kind: 'plan', plan })} />);
  }
  if (view.kind === 'plan') {
    return pushed(
      <PlanDetailView
        plan={view.plan}
        onBack={back}
        onTrain={(plan, day) => push({ kind: 'workout', plan, day })}
      />,
    );
  }
  if (view.kind === 'workout') {
    return pushed(
      <WorkoutView
        host={host}
        db={db}
        plan={view.plan}
        day={view.day}
        dayKeyDate={day}
        onCancel={back}
        onFinished={async () => {
          await back();
          await reload();
          host.showNotice('Trening zapisany w historii.');
        }}
      />,
    );
  }
  if (view.kind === 'history') {
    return pushed(<HistoryView history={history} plans={plans} onBack={back} />);
  }
  if (view.kind === 'mealWizard') {
    return pushed(<MealPlanWizard initial={view.initial} onCancel={back} onGenerate={generatePlan} />);
  }
  if (view.kind === 'body') {
    return pushed(
      <BodyView
        profile={bodyProfile}
        weightLog={weightLog}
        todayKey={day}
        onBack={back}
        onSave={saveBodyProfileAndGoals}
      />,
    );
  }
  if (view.kind === 'mealPlan') {
    if (!mealPlan || !goals) {
      return pushed(<MealPlanWizard initial={null} onCancel={back} onGenerate={generatePlan} />);
    }
    return pushed(
      <MealPlanView
        plan={mealPlan}
        goals={goals}
        recipes={MEAL_RECIPES}
        todayKey={day}
        onBack={back}
        onRegenerate={() => push({ kind: 'mealWizard', initial: mealPlan.answers })}
        onSwap={(weekday, index, recipe) => void swapMeal(weekday, index, recipe)}
        onToggleReminders={(enabled) => void toggleMealReminders(enabled)}
        onLogMeal={(meal) => void logPlannedMeal(meal)}
      />,
    );
  }

  /* ---------------------------------- home --------------------------------- */

  const totals = balance?.totals;
  const kcal = totals ? Math.round(totals.kcal) : 0;
  const goalKcal = goals?.kcal ?? 0;
  const range = totals && totals.kcal > 0 ? kcalRange(totals.kcal, 'medium') : null;
  const nextOccurrence = mealPlan ? nextMealOccurrence(mealPlan, Date.now()) : null;
  const todayWeekday = weekdayIndexFromDayKey(day);
  const todayPlanned = mealPlan?.days.find((entry) => entry.weekday === todayWeekday) ?? null;
  const bodyCalc = bodyProfile ? calculateBody(bodyProfile) : null;
  const activeCoach = coachPlanForDay(coachPlan, day);
  const nextCoach = activeCoach ? nextCoachMeal(activeCoach, Date.now()) : null;
  const waterGoalMl = activeCoach ? activeCoach.hydrationMl : (bodyCalc?.waterMl ?? 2000);
  const formatWater = (ml: number) => `${(ml / 1000).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} l`;

  return (
    <Screen bottomInset tabBarInset>
      <Header
        title="Fit"
        subtitle={new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}
        right={
          goalsOpen ? null : (
            <Pill label="Cele" icon={Target} size="sm" onPress={() => setGoalsOpen(true)} />
          )
        }
      />
      {busy ? (
        <View style={styles.busy} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.accentText} />
          <AppText variant="callout" color={colors.textMuted}>
            {busy}
          </AppText>
        </View>
      ) : null}
      <FlatList
        data={meals}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <MealRow meal={item} onPress={() => push({ kind: 'editor', draft: mealToDraft(item) })} />}
        ListEmptyComponent={
          goals === null ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.accentText} />
            </View>
          ) : (
            <EmptyState
              title="Brak posiłków dzisiaj"
              description="Dodaj posiłek ręcznie albo zrób zdjęcie — EVE Fit rozpozna składniki, a kaloryczność policzy z bazy produktów."
              icon={Utensils}
            />
          )
        }
        ListHeaderComponent={
          <View>
            <Card
              tone={activeCoach ? undefined : 'accent'}
              style={styles.planCard}
              onPress={() => push({ kind: 'coach' })}
              accessibilityLabel="Otwórz trenera EVE"
            >
              <View style={styles.planHead}>
                <View style={styles.mealIcon}>
                  <Sparkles size={18} color={colors.accentText} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="label" color={activeCoach ? colors.textFaint : colors.accentText} uppercase>
                    Trener EVE
                  </AppText>
                  <AppText variant="callout" weight="medium" numberOfLines={1} style={{ marginTop: 2 }}>
                    {activeCoach ? activeCoach.focus : 'Ułóż plan całego dnia z AI'}
                  </AppText>
                  <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }} numberOfLines={1}>
                    {activeCoach
                      ? nextCoach
                        ? `${nextCoach.time} · ${SLOT_LABELS[nextCoach.slot]}: ${nextCoach.title}`
                        : activeCoach.training.kind === 'plan'
                          ? `${activeCoach.training.time ?? ''} · ${activeCoach.training.title}`.trim()
                          : activeCoach.training.activity
                      : 'posiłki, trening, woda i przypomnienia w jednym planie'}
                  </AppText>
                </View>
                <ChevronRight size={18} color={activeCoach ? colors.textFaint : colors.accentText} strokeWidth={2} />
              </View>
            </Card>
            {balance && goals ? (
              <Card style={styles.balanceCard}>
                <View style={styles.balanceHead}>
                  <View>
                    <AppText variant="display" style={{ fontSize: 30, lineHeight: 36 }}>
                      {kcal.toLocaleString('pl-PL')}
                      <AppText variant="callout" color={colors.textMuted}>
                        {' '}
                        / {goalKcal.toLocaleString('pl-PL')} kcal
                      </AppText>
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                      {balance.remaining.kcal >= 0
                        ? `zostało ${Math.round(balance.remaining.kcal).toLocaleString('pl-PL')} kcal`
                        : `przekroczono ${Math.abs(Math.round(balance.remaining.kcal)).toLocaleString('pl-PL')} kcal`}
                    </AppText>
                  </View>
                </View>
                <ProgressBar ratio={balance.progress} over={balance.remaining.kcal < 0} />
                {range ? (
                  <AppText variant="mono" color={colors.textFaint} style={{ marginTop: space.sm, fontSize: 11, lineHeight: 15 }}>
                    szacunek z rozpoznania: ok. {Math.round(range.min).toLocaleString('pl-PL')}–{Math.round(range.max).toLocaleString('pl-PL')} kcal
                  </AppText>
                ) : null}
                <View style={styles.macros}>
                  <MacroBar label="Białko" value={balance.totals.protein} goal={goals.protein} unit="g" tone={balance.totals.protein > goals.protein ? 'over' : 'default'} />
                  <MacroBar label="Tłuszcze" value={balance.totals.fat} goal={goals.fat} unit="g" tone={balance.totals.fat > goals.fat ? 'over' : 'default'} />
                  <MacroBar label="Węgle" value={balance.totals.carbs} goal={goals.carbs} unit="g" tone={balance.totals.carbs > goals.carbs ? 'over' : 'default'} />
                </View>
                <View style={styles.waterRow}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="label" color={colors.textFaint} uppercase>
                      Woda
                    </AppText>
                    <AppText variant="callout" weight="medium" style={{ marginTop: 2 }}>
                      {formatWater(waterMl)} / {formatWater(waterGoalMl)}
                    </AppText>
                  </View>
                  <Pill label="+250 ml" size="sm" onPress={() => void addWater(250)} />
                </View>
              </Card>
            ) : null}
            {bodyProfile && bodyCalc ? (
              <Card style={styles.planCard} onPress={() => push({ kind: 'body' })} accessibilityLabel="Otwórz profil ciała i kalkulator">
                <View style={styles.planHead}>
                  <View style={styles.mealIcon}>
                    <Calculator size={18} color={colors.accentText} strokeWidth={1.9} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="label" color={colors.textFaint} uppercase>
                      Profil ciała
                    </AppText>
                    <AppText variant="callout" weight="medium" numberOfLines={1} style={{ marginTop: 2 }}>
                      BMI {bodyCalc.bmi.toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} · {BMI_CATEGORY_LABELS[bodyCalc.bmiCategory]}
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }} numberOfLines={1}>
                      TDEE {formatKcal(bodyCalc.tdee)} · cel {formatKcal(bodyCalc.targetKcal)}
                    </AppText>
                  </View>
                  <ChevronRight size={18} color={colors.textFaint} strokeWidth={2} />
                </View>
              </Card>
            ) : (
              <Card style={styles.planCard} onPress={() => push({ kind: 'body' })} accessibilityLabel="Oblicz BMI i zapotrzebowanie kaloryczne">
                <View style={styles.planHead}>
                  <View style={styles.mealIcon}>
                    <Calculator size={18} color={colors.accentText} strokeWidth={1.9} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="callout" weight="medium">
                      Kalkulator BMI i kalorii
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                      Wiek, wzrost, masa, aktywność — policz BMR, TDEE, cel kcal i makro.
                    </AppText>
                  </View>
                  <ChevronRight size={18} color={colors.textFaint} strokeWidth={2} />
                </View>
              </Card>
            )}
            {mealPlan ? (
              <Card style={styles.planCard} onPress={() => push({ kind: 'mealPlan' })} accessibilityLabel="Otwórz plan żywieniowy">
                <View style={styles.planHead}>
                  <View style={styles.mealIcon}>
                    <CalendarDays size={18} color={colors.accentText} strokeWidth={1.9} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="label" color={colors.textFaint} uppercase>
                      Plan żywieniowy
                    </AppText>
                    <AppText variant="callout" weight="medium" numberOfLines={1} style={{ marginTop: 2 }}>
                      {nextOccurrence
                        ? `${nextOccurrence.meal.time} · ${SLOT_LABELS[nextOccurrence.meal.slot]}: ${nextOccurrence.meal.title}`
                        : todayPlanned
                          ? 'Zaplanowane posiłki na dziś'
                          : 'Plan na 7 dni'}
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }} numberOfLines={1}>
                      {nextOccurrence
                        ? `następny posiłek · ${formatKcal(nextOccurrence.meal.macros.kcal)}`
                        : `${mealPlan.answers.mealsPerDay} posiłki dziennie · ${mealPlan.source === 'ai' ? 'ułożony przez AI' : 'plan lokalny'}`}
                    </AppText>
                  </View>
                  <ChevronRight size={18} color={colors.textFaint} strokeWidth={2} />
                </View>
              </Card>
            ) : goals ? (
              <Card tone="accent" style={styles.planCard} onPress={() => push({ kind: 'mealWizard', initial: null })} accessibilityLabel="Ułóż plan żywieniowy">
                <View style={styles.planHead}>
                  <View style={styles.mealIcon}>
                    <CalendarDays size={18} color={colors.accentText} strokeWidth={1.9} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText variant="callout" weight="semibold">
                      Ułóż plan żywieniowy
                    </AppText>
                    <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                      10 pytań, plan na tydzień, lista zakupów i przypomnienia o posiłkach.
                    </AppText>
                  </View>
                  <ChevronRight size={18} color={colors.accentText} strokeWidth={2} />
                </View>
              </Card>
            ) : null}
          </View>
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />
      <View style={styles.actions}>
        <Pill label="Dodaj posiłek" icon={Plus} onPress={() => push({ kind: 'editor', draft: emptyDraft(day) })} style={styles.action} />
        <Pill label="Z zdjęcia" icon={Camera} onPress={() => void startPhotoMeal('camera')} style={styles.action} />
        <Pill label="Z galerii" icon={Camera} onPress={() => void startPhotoMeal('library')} style={styles.action} />
        <Pill label="Co zjeść?" icon={Sparkles} onPress={() => setSuggestionsOpen(true)} style={styles.action} />
      </View>
      <Card padded={false} style={styles.menu}>
        <ListRow
          title="Trener EVE"
          subtitle="plan dnia: posiłki, trening, woda i przypomnienia"
          icon={Sparkles}
          onPress={() => push({ kind: 'coach' })}
        />
        <Divider />
        <ListRow
          title="Profil ciała i kalkulator"
          subtitle="BMI, BMR, TDEE, cel kalorii, historia ważenia"
          icon={Calculator}
          onPress={() => push({ kind: 'body' })}
        />
        <Divider />
        <ListRow
          title={mealPlan ? 'Plan żywieniowy' : 'Ułóż plan żywieniowy'}
          subtitle={mealPlan ? 'posiłki, godziny, przepisy i lista zakupów' : 'ankieta, plan na tydzień i przypomnienia'}
          icon={CalendarDays}
          onPress={() => push(mealPlan ? { kind: 'mealPlan' } : { kind: 'mealWizard', initial: null })}
        />
        <Divider />
        <ListRow title="Co teraz zjeść?" subtitle="propozycje dopasowane do pory dnia" icon={Sparkles} onPress={() => setSuggestionsOpen(true)} />
        <Divider />
        <ListRow title="Czat Fit" subtitle="trener i żywieniowy asystent" icon={MessageSquare} onPress={() => void openFitChat()} />
        <Divider />
        <ListRow title="Plany treningowe" subtitle="trening z timerem przerw" icon={Dumbbell} onPress={() => push({ kind: 'plans' })} />
        <Divider />
        <ListRow title="Historia treningów" subtitle="postęp i podpowiedzi" icon={History} onPress={() => push({ kind: 'history' })} />
      </Card>
      <GoalsSheet
        visible={goalsOpen}
        goals={goals}
        onClose={() => setGoalsOpen(false)}
        onSave={async (next) => {
          await setGoals(db, next);
          setGoalsState(next);
          setGoalsOpen(false);
          host.showNotice('Cele dnia zapisane.');
        }}
      />
      {goals ? (
        <MealSuggestionsSheet
          visible={suggestionsOpen}
          answers={mealPlan?.answers ?? null}
          goals={goals}
          recipes={MEAL_RECIPES}
          onClose={() => setSuggestionsOpen(false)}
          onAdd={(recipe) => void addRecipeToDiary(recipe)}
        />
      ) : null}
    </Screen>
  );
}

/* ------------------------------- home pieces ------------------------------- */

function MealRow({ meal, onPress }: { meal: Meal; onPress: () => void }) {
  const macros = roundMacros(mealMacros(meal));
  const hasUnknown = meal.items.some((item) => !item.product && !item.manualPer100);
  const worst = meal.items.some((item) => item.confidence === 'low')
    ? 'low'
    : meal.items.some((item) => item.confidence === 'medium')
      ? 'medium'
      : 'high';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Posiłek ${meal.title ?? ''}, ${formatKcal(macros.kcal)}`}
      onPress={() => {
        haptic('light');
        onPress();
      }}
      style={({ pressed }) => [styles.mealRow, pressed ? { backgroundColor: colors.surfaceRaised } : null]}
    >
      <View style={styles.mealIcon}>
        <Utensils size={18} color={colors.textMuted} strokeWidth={1.9} />
      </View>
      <View style={styles.mealText}>
        <AppText variant="body" weight="medium" numberOfLines={1}>
          {meal.title && meal.title.trim().length > 0 ? meal.title : 'Posiłek'}
        </AppText>
        <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ marginTop: 2, fontSize: 12, lineHeight: 16 }}>
          {meal.items.map((item) => item.name).join(', ') || 'bez składników'}
        </AppText>
        <View style={styles.mealChips}>
          {meal.items.length > 0 ? <ConfidenceChip confidence={worst} /> : null}
          {hasUnknown ? <SourceChip source="none" /> : null}
        </View>
      </View>
      <AppText variant="mono" color={colors.text} style={styles.mealKcal}>
        {formatKcal(macros.kcal)}
      </AppText>
      <ChevronRight size={18} color={colors.textFaint} strokeWidth={2} />
    </Pressable>
  );
}

function PlanDetailView({
  plan,
  onBack,
  onTrain,
}: {
  plan: TrainingPlan;
  onBack: () => void;
  onTrain: (plan: TrainingPlan, day: TrainingDay) => void;
}) {
  return (
    <Screen bottomInset tabBarInset>
      <Header title={plan.name} subtitle={plan.description} left={<BackButton onPress={onBack} />} />
      <FlatList
        data={plan.days}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        renderItem={({ item: day }) => (
          <Card style={styles.dayCard}>
            <View style={styles.dayHead}>
              <AppText variant="heading">{day.name}</AppText>
              <Pill label="Trenuj" icon={Dumbbell} size="sm" tone="accent" onPress={() => onTrain(plan, day)} />
            </View>
            {day.exercises.map((exercise) => (
              <View key={exercise.id} style={styles.exerciseRow}>
                <View style={{ flex: 1 }}>
                  <AppText variant="callout" weight="medium">
                    {exercise.name}
                  </AppText>
                  <AppText variant="mono" color={colors.textMuted} style={{ marginTop: 2, fontSize: 12, lineHeight: 16 }}>
                    {exercise.sets} × {exercise.reps} · przerwa {exercise.restSec} s
                  </AppText>
                  {exercise.technique ? (
                    <AppText variant="caption" color={colors.textFaint} style={{ marginTop: 4 }}>
                      {exercise.technique}
                    </AppText>
                  ) : null}
                </View>
              </View>
            ))}
          </Card>
        )}
      />
    </Screen>
  );
}

/* --------------------------------- helpers --------------------------------- */

function emptyDraft(day: string): MealDraft {
  return { day, title: '', items: [], recognized: false };
}

function mealToDraft(meal: Meal): MealDraft {
  return {
    id: meal.id,
    day: meal.day,
    createdAt: meal.createdAt,
    title: meal.title ?? '',
    items: meal.items.map((item) => ({ ...item })),
    recognized: false,
    photoUri: meal.photoUri,
  };
}

const styles = StyleSheet.create({
  busy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.xs,
    paddingVertical: space.sm,
  },
  loading: { paddingVertical: space.xxl, alignItems: 'center' },
  listContent: { paddingBottom: space.lg },
  balanceCard: { marginBottom: space.lg },
  balanceHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: space.md },
  planCard: { marginBottom: space.lg },
  planHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  macros: { marginTop: space.lg, gap: space.md },
  waterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.lg,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.stroke,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.lg },
  action: { flexGrow: 1 },
  menu: { marginBottom: space.xl },
  mealRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    borderRadius: radius.cardSmall,
    minHeight: 64,
  },
  mealIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealText: { flex: 1, minWidth: 0 },
  mealChips: { flexDirection: 'row', gap: 6, marginTop: 5, flexWrap: 'wrap' },
  mealKcal: { fontSize: 13, lineHeight: 17 },
  dayCard: { marginBottom: space.md },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.md },
  exerciseRow: {
    flexDirection: 'row',
    paddingVertical: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.stroke,
  },
});