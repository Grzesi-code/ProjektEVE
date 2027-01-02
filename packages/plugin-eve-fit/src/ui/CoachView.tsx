/**
 * EVE Coach view: today's AI or offline plan (meals with portions, training or
 * rest, hydration, reminders), the daily check-in and regeneration. Everything
 * is driven by the local model when available; numbers come from local recipes.
 */
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import {
  Check,
  Clock,
  Dumbbell,
  Plus,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Utensils,
} from 'lucide-react-native';
import {
  AppText,
  BackButton,
  Card,
  Divider,
  Header,
  Pill,
  Screen,
  SectionLabel,
  Toggle,
  colors,
  haptic,
  radius,
  space,
} from '@eve/ui';
import {
  COACH_ENERGY_LABELS,
  COACH_TIME_OPTIONS,
  type AdaptiveGoalSuggestion,
  type CoachCheckIn,
  type CoachEnergy,
  type CoachPlan,
  type CoachWeeklyReview,
} from '../domain/coach';
import { SLOT_LABELS } from '../domain/mealPlan';
import type { FitGoals, TrainingPlan } from '../domain/types';
import { ProgressBar, formatKcal } from './bits';

const DEFAULT_CHECK_IN: CoachCheckIn = { energy: 'medium', timeMin: 30 };

export function CoachView({
  plan,
  goals,
  plans,
  day,
  waterMl,
  busy,
  review,
  adaptive,
  onApplyAdaptive,
  onBack,
  onGenerate,
  onLogMeal,
  onStartTraining,
  onToggleReminders,
  onAddWater,
}: {
  plan: CoachPlan | null;
  goals: FitGoals;
  plans: TrainingPlan[];
  day: string;
  waterMl: number;
  busy: boolean;
  review: CoachWeeklyReview;
  adaptive: AdaptiveGoalSuggestion | null;
  onApplyAdaptive: (goals: FitGoals) => void;
  onBack: () => void;
  onGenerate: (checkIn: CoachCheckIn) => void;
  onLogMeal: (mealId: string) => void;
  onStartTraining: (planId: string, dayId: string) => void;
  onToggleReminders: (enabled: boolean) => void;
  onAddWater: (amount: number) => void;
}) {
  const active = plan && plan.day === day ? plan : null;
  const [energy, setEnergy] = useState<CoachEnergy>(active?.checkIn?.energy ?? DEFAULT_CHECK_IN.energy);
  const [timeMin, setTimeMin] = useState<number>(active?.checkIn?.timeMin ?? DEFAULT_CHECK_IN.timeMin);
  const [note, setNote] = useState(active?.checkIn?.note ?? '');
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    setEnergy(active?.checkIn?.energy ?? DEFAULT_CHECK_IN.energy);
    setTimeMin(active?.checkIn?.timeMin ?? DEFAULT_CHECK_IN.timeMin);
    setNote(active?.checkIn?.note ?? '');
    setExpanded(null);
  }, [active?.id]);

  const trainingPlan = useMemo(() => {
    const training = active?.training;
    if (!training || training.kind !== 'plan') return null;
    const planRow = plans.find((item) => item.id === training.planId) ?? null;
    const dayRow = planRow?.days.find((item) => item.id === training.dayId) ?? null;
    return planRow && dayRow ? { plan: planRow, day: dayRow } : null;
  }, [active, plans]);

  const buildCheckIn = (): CoachCheckIn => {
    const trimmed = note.trim();
    return {
      energy,
      timeMin,
      ...(trimmed.length > 0 ? { note: trimmed.slice(0, 300) } : {}),
    };
  };

  const generate = () => {
    haptic('select');
    onGenerate(buildCheckIn());
  };

  const waterGoalMl = active?.hydrationMl ?? 2000;
  const waterRatio = waterGoalMl > 0 ? waterMl / waterGoalMl : 0;

  return (
    <Screen bottomInset tabBarInset>
      <Header
        title="Trener EVE"
        subtitle={active ? `${active.source === 'ai' ? 'plan AI' : 'plan lokalny'} · ${day}` : 'personalny trener i dietetyk'}
        left={<BackButton onPress={onBack} />}
        right={
          active ? (
            <Pill label="Przelicz" icon={RefreshCw} size="sm" onPress={generate} disabled={busy} />
          ) : null
        }
      />
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {busy ? (
          <View style={styles.busy} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.accentText} />
            <AppText variant="callout" color={colors.textMuted}>
              Trener układa plan dnia…
            </AppText>
          </View>
        ) : null}

        {!active ? (
          <Card style={styles.card}>
            <View style={styles.headRow}>
              <View style={styles.iconBadge}>
                <Sparkles size={18} color={colors.accentText} strokeWidth={1.9} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="heading">Plan całego dnia</AppText>
                <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                  Trener patrzy na bilans, wodę, profil ciała, historię treningów i samopoczucie. Posiłki, trening,
                  nawodnienie i przypomnienia dobiera AI z lokalnego katalogu.
                </AppText>
              </View>
            </View>
          </Card>
        ) : (
          <>
            <Card tone="accent" style={styles.card}>
              <View style={styles.headRow}>
                <View style={styles.iconBadge}>
                  <Sparkles size={18} color={colors.accentText} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="label" color={colors.accentText} uppercase>
                    Plan na dziś
                  </AppText>
                  <AppText variant="heading" style={{ marginTop: 2 }}>
                    {active.focus}
                  </AppText>
                </View>
              </View>
              {active.rationale.trim().length > 0 ? (
                <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.md }}>
                  {active.rationale}
                </AppText>
              ) : null}
              <AppText variant="mono" color={colors.textFaint} style={{ marginTop: space.sm, fontSize: 11, lineHeight: 15 }}>
                {active.source === 'ai' ? 'decyzja modelu, liczby z lokalnych przepisów' : 'plan lokalny offline'}
                {active.checkIn ? ` · check-in: ${COACH_ENERGY_LABELS[active.checkIn.energy]}, ${active.checkIn.timeMin} min` : ''}
              </AppText>
            </Card>

            <Card style={styles.card}>
              <View style={styles.waterHead}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="label" color={colors.textFaint} uppercase>
                    Nawodnienie
                  </AppText>
                  <AppText variant="callout" weight="medium" style={{ marginTop: 2 }}>
                    {(waterMl / 1000).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} l /{' '}
                    {(waterGoalMl / 1000).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} l
                  </AppText>
                </View>
                <Pill label="+250 ml" size="sm" onPress={() => onAddWater(250)} />
              </View>
              <View style={{ marginTop: space.sm }}>
                <ProgressBar ratio={waterRatio} over={waterRatio > 1} />
              </View>
            </Card>
          </>
        )}

        <SectionLabel>Check-in</SectionLabel>
        <Card style={styles.card}>
          <AppText variant="label" color={colors.textFaint} uppercase>
            Energia
          </AppText>
          <View style={styles.pills}>
            {(['low', 'medium', 'high'] as const).map((value) => (
              <Pill
                key={value}
                label={COACH_ENERGY_LABELS[value]}
                size="sm"
                selected={energy === value}
                onPress={() => setEnergy(value)}
              />
            ))}
          </View>
          <AppText variant="label" color={colors.textFaint} uppercase style={{ marginTop: space.md }}>
            Czas na trening
          </AppText>
          <View style={styles.pills}>
            {COACH_TIME_OPTIONS.map((value) => (
              <Pill
                key={value}
                label={`${value} min`}
                size="sm"
                selected={timeMin === value}
                onPress={() => setTimeMin(value)}
              />
            ))}
          </View>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Notatka (np. boli mnie kolano, jestem po nocnej zmianie)"
            placeholderTextColor={colors.textFaint}
            style={styles.noteInput}
            multiline
            maxLength={300}
            accessibilityLabel="Notatka z check-inu"
          />
          <Pill
            label={active ? 'Przelicz plan z check-inem' : 'Ułóż plan dnia'}
            icon={active ? RefreshCw : Sparkles}
            tone="accent"
            selected
            fullWidth
            size="lg"
            disabled={busy}
            onPress={generate}
            style={{ marginTop: space.md }}
          />
          <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
            Bez silnika AI plan powstaje lokalnie z tych samych zasad i przepisów.
          </AppText>
        </Card>

        <SectionLabel>Przegląd tygodnia</SectionLabel>
        <Card style={styles.card}>
          <View style={styles.mealHead}>
            <View style={styles.timeBadge}>
              <TrendingUp size={16} color={colors.accentText} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="callout" weight="medium">
                {review.workouts7d} treningi w 7 dni · seria {review.trainingStreak} dni
              </AppText>
              <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                {review.summary}
              </AppText>
            </View>
          </View>
          {adaptive ? (
            <View style={{ marginTop: space.md }}>
              <AppText variant="callout" color={colors.textMuted}>
                {adaptive.reason}
              </AppText>
              <Pill
                label={`Zastosuj cel ${adaptive.goals.kcal} kcal`}
                icon={TrendingUp}
                tone="accent"
                size="sm"
                onPress={() => {
                  haptic('select');
                  onApplyAdaptive(adaptive.goals);
                }}
                style={{ marginTop: space.sm }}
              />
            </View>
          ) : null}
        </Card>

        {active ? (
          <>
            <SectionLabel>Trening</SectionLabel>
            <Card style={styles.card}>
              <View style={styles.mealHead}>
                <View style={styles.timeBadge}>
                  {active.training.kind === 'plan' ? (
                    <Dumbbell size={16} color={colors.accentText} strokeWidth={2} />
                  ) : (
                    <Clock size={16} color={colors.textMuted} strokeWidth={2} />
                  )}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="label" color={colors.textFaint} uppercase>
                    {active.training.kind === 'plan' ? `Trening${active.training.time ? ` · ${active.training.time}` : ''}` : `Aktywność${active.training.time ? ` · ${active.training.time}` : ''}`}
                  </AppText>
                  <AppText variant="heading" style={{ marginTop: 1 }}>
                    {active.training.kind === 'plan' ? active.training.title : active.training.activity}
                  </AppText>
                </View>
              </View>
              {active.training.note ? (
                <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }}>
                  {active.training.note}
                </AppText>
              ) : null}
              {active.training.kind === 'plan' ? (
                trainingPlan ? (
                  <Pill
                    label="Zacznij trening"
                    icon={Dumbbell}
                    tone="accent"
                    size="sm"
                    onPress={() => onStartTraining(active.training.kind === 'plan' ? active.training.planId : '', active.training.kind === 'plan' ? active.training.dayId : '')}
                    style={{ marginTop: space.md }}
                  />
                ) : (
                  <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
                    Wybrany plan nie jest już dostępny w bibliotece — przelicz plan.
                  </AppText>
                )
              ) : null}
            </Card>

            <SectionLabel>Posiłki na resztę dnia</SectionLabel>
            {active.meals.length === 0 ? (
              <Card style={styles.card}>
                <AppText variant="callout" color={colors.textMuted}>
                  Trener nie zaplanował już posiłków na dziś — bilans dnia jest domknięty. Kolejny plan pojawi się jutro.
                </AppText>
              </Card>
            ) : (
              active.meals.map((meal) => {
                const isOpen = expanded === meal.id;
                return (
                  <Card key={meal.id} style={styles.mealCard}>
                    <View style={styles.mealHead}>
                      <View style={styles.timeBadge}>
                        <AppText variant="mono" color={colors.accentText} style={{ fontSize: 13, lineHeight: 17 }}>
                          {meal.time}
                        </AppText>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <AppText variant="label" color={colors.textFaint} uppercase>
                          {SLOT_LABELS[meal.slot]}
                          {meal.done ? ' · w dzienniku' : ''}
                        </AppText>
                        <AppText variant="heading" style={{ marginTop: 1 }}>
                          {meal.title}
                        </AppText>
                      </View>
                      <AppText variant="mono" color={colors.text} style={{ fontSize: 12, lineHeight: 16 }}>
                        {formatKcal(meal.macros.kcal)}
                      </AppText>
                    </View>
                    {meal.reason ? (
                      <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }}>
                        {meal.reason}
                      </AppText>
                    ) : null}
                    <AppText variant="callout" color={colors.textMuted} style={{ marginTop: meal.reason ? space.xs : space.sm }}>
                      {meal.description}
                    </AppText>
                    <AppText variant="mono" color={colors.textFaint} style={{ marginTop: space.sm, fontSize: 11, lineHeight: 15 }}>
                      B {Math.round(meal.macros.protein)} g · T {Math.round(meal.macros.fat)} g · W {Math.round(meal.macros.carbs)} g · porcja ×{meal.portion.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} · {meal.prepMin} min
                    </AppText>
                    <View style={styles.mealActions}>
                      <Pill
                        label={isOpen ? 'Zwiń' : 'Przepis'}
                        size="sm"
                        icon={Utensils}
                        selected={isOpen}
                        onPress={() => setExpanded(isOpen ? null : meal.id)}
                      />
                      <Pill
                        label={meal.done ? 'W dzienniku' : 'Dodaj do dziennika'}
                        size="sm"
                        icon={meal.done ? Check : Plus}
                        tone="accent"
                        disabled={meal.done}
                        onPress={() => {
                          haptic('select');
                          onLogMeal(meal.id);
                        }}
                      />
                    </View>
                    {isOpen ? (
                      <View style={styles.recipe}>
                        <Divider />
                        <AppText variant="label" color={colors.textFaint} uppercase style={{ marginTop: space.md, marginBottom: space.sm }}>
                          Składniki
                        </AppText>
                        {meal.ingredients.map((ingredient, index) => (
                          <View key={`${ingredient.name}-${index}`} style={styles.ingredientRow}>
                            <AppText variant="callout">{ingredient.name}</AppText>
                            <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 12, lineHeight: 16 }}>
                              {Math.round(ingredient.grams)} g
                            </AppText>
                          </View>
                        ))}
                        <AppText variant="label" color={colors.textFaint} uppercase style={{ marginTop: space.md, marginBottom: space.sm }}>
                          Przygotowanie
                        </AppText>
                        {meal.steps.map((step, index) => (
                          <AppText key={index} variant="callout" color={colors.textMuted} style={{ marginBottom: space.xs }}>
                            {index + 1}. {step}
                          </AppText>
                        ))}
                      </View>
                    ) : null}
                  </Card>
                );
              })
            )}

            <SectionLabel>Przypomnienia</SectionLabel>
            <Card style={styles.card}>
              <View style={styles.waterHead}>
                <View style={{ flex: 1, paddingRight: space.md }}>
                  <AppText variant="callout" weight="medium">
                    Przypomnienia trenera
                  </AppText>
                  <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                    Posiłki, trening, woda i podsumowanie dnia. Trafiają też do widżetu EVE i zastępują przypomnienia
                    z planu żywieniowego.
                  </AppText>
                </View>
                <Toggle
                  value={active.remindersEnabled}
                  onValueChange={onToggleReminders}
                  accessibilityLabel="Przypomnienia trenera"
                />
              </View>
              {active.reminders.length > 0 ? (
                <View style={{ marginTop: space.md }}>
                  {active.reminders.map((reminder, index) => (
                    <View
                      key={reminder.id}
                      style={[styles.reminderRow, index > 0 ? { borderTopWidth: 1, borderTopColor: colors.stroke, paddingTop: space.sm, marginTop: space.sm } : null]}
                    >
                      <AppText variant="mono" color={colors.accentText} style={{ fontSize: 12, lineHeight: 18, marginRight: space.sm }}>
                        {reminder.time}
                      </AppText>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <AppText variant="callout" weight="medium">
                          {reminder.title}
                        </AppText>
                        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                          {reminder.body}
                        </AppText>
                      </View>
                    </View>
                  ))}
                </View>
              ) : (
                <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
                  Brak przyszłych przypomnień na dziś.
                </AppText>
              )}
            </Card>

            <Card style={styles.card}>
              <View style={styles.goalRow}>
                <AppText variant="label" color={colors.textFaint} uppercase>
                  Cel dnia
                </AppText>
                <AppText variant="mono" color={colors.text} style={{ fontSize: 12, lineHeight: 16 }}>
                  {formatKcal(goals.kcal)} · B {Math.round(goals.protein)} g · T {Math.round(goals.fat)} g · W {Math.round(goals.carbs)} g
                </AppText>
              </View>
            </Card>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxxl },
  busy: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, marginBottom: space.sm },
  card: { marginBottom: space.lg },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm },
  noteInput: {
    marginTop: space.md,
    minHeight: 64,
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: radius.cardSmall,
    backgroundColor: colors.surface,
    color: colors.text,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: 14,
    lineHeight: 20,
    textAlignVertical: 'top',
  },
  mealCard: { marginBottom: space.md },
  mealHead: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  timeBadge: {
    minWidth: 44,
    height: 32,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  recipe: { marginTop: space.md },
  ingredientRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: space.md },
  reminderRow: { flexDirection: 'row', alignItems: 'flex-start' },
  goalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' },
});
