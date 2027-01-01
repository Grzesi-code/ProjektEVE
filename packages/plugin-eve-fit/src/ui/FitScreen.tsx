/**
 * EVE Fit tab root: day balance, meal journal, quick actions and internal
 * navigation to the editor, plans, workout, history and goals.
 *
 * The plugin owns no router routes — everything lives inside this one screen
 * (a small internal stack), so the host only mounts a single component.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ChevronRight, Dumbbell, History, Plus, Target, Utensils, MessageSquare } from 'lucide-react-native';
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
  colors,
  haptic,
  radius,
  space,
} from '@eve/ui';
import type { PluginHost } from '@eve/plugin-sdk';
import { dayBalance, dayKey, kcalRange, mealMacros, roundMacros } from '../domain/nutrition';
import { MEAL_RECOGNITION_PROMPT, buildFitContext, FIT_CONTEXT_KEY, FIT_PERSONA_KEY, FIT_PERSONA_PROMPT } from '../domain/prompts';
import { parseRecognition } from '../domain/recognition';
import type { FitGoals, Meal, TrainingDay, TrainingPlan, WorkoutSession } from '../domain/types';
import {
  deleteMeal,
  getGoals,
  getSetting,
  listMeals,
  listPlans,
  listWorkouts,
  saveMeal,
  setGoals,
  setSetting,
  type FitDb,
} from '../data/database';
import { deletePhotoFile, MEAL_PHOTO_PICKER_OPTIONS, saveKeptPhoto } from '../data/photos';
import { ConfidenceChip, SourceChip, formatKcal, MacroBar, ProgressBar } from './bits';
import { MealEditor, type MealDraft } from './MealEditor';
import { GoalsSheet } from './GoalsSheet';
import { PlansView } from './PlansView';
import { WorkoutView } from './WorkoutView';
import { HistoryView } from './HistoryView';

type FitView =
  | { kind: 'home' }
  | { kind: 'editor'; draft: MealDraft }
  | { kind: 'plans' }
  | { kind: 'plan'; plan: TrainingPlan }
  | { kind: 'workout'; plan: TrainingPlan; day: TrainingDay }
  | { kind: 'history' };

export function FitScreen({ host, db }: { host: PluginHost; db: FitDb }) {
  const [stack, setStack] = useState<FitView[]>([{ kind: 'home' }]);
  const [day] = useState(() => dayKey(new Date()));
  const [meals, setMeals] = useState<Meal[]>([]);
  const [goals, setGoalsState] = useState<FitGoals | null>(null);
  const [plans, setPlans] = useState<TrainingPlan[]>([]);
  const [history, setHistory] = useState<WorkoutSession[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [goalsOpen, setGoalsOpen] = useState(false);

  const view = stack[stack.length - 1]!;
  const push = useCallback((next: FitView) => setStack((prev) => [...prev, next]), []);
  const back = useCallback(() => setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev)), []);

  const reload = useCallback(async () => {
    const [mealRows, goalRows, planRows, workoutRows] = await Promise.all([
      listMeals(db, day),
      getGoals(db),
      listPlans(db),
      listWorkouts(db),
    ]);
    setMeals(mealRows);
    setGoalsState(goalRows);
    setPlans(planRows);
    setHistory(workoutRows);
  }, [db, day]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const balance = useMemo(
    () => (goals ? dayBalance(day, meals, goals) : null),
    [day, meals, goals],
  );

  /** Photo → one-shot vision call → editor pre-filled with recognized items. */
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
      setBusy('Rozpoznaję zdjęcie…');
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
        const raw = await host.ai.generateWithImage(MEAL_RECOGNITION_PROMPT, {
          base64: asset.base64,
          mime: asset.mimeType ?? 'image/jpeg',
          name: 'posiłek',
        });
        // The picker's cached copy is deleted right away; the base64 lives only
        // in memory while the editor is open and disappears on save/cancel.
        deletePhotoFile(asset.uri);
        const parsed = parseRecognition(raw);
        push({
          kind: 'editor',
          draft: {
            day,
            title: '',
            items:
              parsed?.items.map((item, index) => ({
                ...item,
                id: `rec-${Date.now().toString(36)}-${index}`,
              })) ?? [],
            recognized: parsed !== null,
            photoBase64: asset.base64,
          },
        });
        if (!parsed) host.showNotice('Nie rozpoznano składników — uzupełnij posiłek ręcznie.');
      } catch {
        host.showNotice('Nie udało się przeanalizować zdjęcia. Spróbuj ponownie lub dodaj posiłek ręcznie.');
      } finally {
        setBusy(null);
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
        [FIT_CONTEXT_KEY]: buildFitContext({ day, goals, meals, plan: activePlan, history }),
      });
      host.openChat(sessionID);
    } catch {
      host.showNotice('Czat Fit wymaga uruchomionego silnika EVE.');
    } finally {
      setBusy(null);
    }
  }, [db, day, goals, history, host, meals, plans]);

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

  if (view.kind === 'editor') {
    return (
      <MealEditor
        host={host}
        db={db}
        day={day}
        draft={view.draft}
        onCancel={back}
        onSave={(draft, keepPhoto) => void saveDraft(draft, keepPhoto)}
        onDelete={view.draft.id ? () => void removeMeal(view.draft.id!, view.draft.photoUri) : undefined}
      />
    );
  }
  if (view.kind === 'plans') {
    return <PlansView plans={plans} onBack={back} onOpenPlan={(plan) => push({ kind: 'plan', plan })} />;
  }
  if (view.kind === 'plan') {
    return (
      <PlanDetailView
        plan={view.plan}
        onBack={back}
        onTrain={(plan, day) => push({ kind: 'workout', plan, day })}
      />
    );
  }
  if (view.kind === 'workout') {
    return (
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
      />
    );
  }
  if (view.kind === 'history') {
    return <HistoryView history={history} plans={plans} onBack={back} />;
  }

  /* ---------------------------------- home --------------------------------- */

  const totals = balance?.totals;
  const kcal = totals ? Math.round(totals.kcal) : 0;
  const goalKcal = goals?.kcal ?? 0;
  const range = totals && totals.kcal > 0 ? kcalRange(totals.kcal, 'medium') : null;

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
          balance && goals ? (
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
            </Card>
          ) : undefined
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />
      <View style={styles.actions}>
        <Pill label="Dodaj posiłek" icon={Plus} onPress={() => push({ kind: 'editor', draft: emptyDraft(day) })} style={styles.action} />
        <Pill label="Z zdjęcia" icon={Camera} onPress={() => void startPhotoMeal('camera')} style={styles.action} />
        <Pill label="Z galerii" icon={Camera} onPress={() => void startPhotoMeal('library')} style={styles.action} />
      </View>
      <Card padded={false} style={styles.menu}>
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
  macros: { marginTop: space.lg, gap: space.md },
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