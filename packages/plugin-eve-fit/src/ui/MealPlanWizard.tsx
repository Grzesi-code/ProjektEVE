/**
 * Meal-plan wizard: ten short questions that configure the AI-generated
 * (or locally generated) 7-day nutrition plan. Answers include the goal, diet,
 * meal count, time window, cooking time, budget, training time, avoided
 * products, sweets frequency and free-form notes.
 */
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppText, BackButton, Card, Header, Pill, Screen, colors, space } from '@eve/ui';
import {
  AVOID_OPTIONS,
  BUDGET_LABELS,
  COOKING_LABELS,
  DEFAULT_MEAL_SURVEY,
  DIET_LABELS,
  GOAL_LABELS,
  SWEETS_LABELS,
  TRAINING_LABELS,
  normalizeTime,
  timeToMinutes,
  type Allergen,
  type BudgetLevel,
  type CookingTime,
  type DietKind,
  type MealSurveyAnswers,
  type PlanGoal,
  type SweetsLevel,
  type TrainingTime,
} from '../domain/mealPlan';

const TOTAL_STEPS = 10;

export function MealPlanWizard({
  initial,
  onCancel,
  onGenerate,
  generatingLabel = 'Układam plan żywieniowy…',
}: {
  initial?: MealSurveyAnswers | null;
  onCancel: () => void;
  onGenerate: (answers: MealSurveyAnswers) => Promise<void>;
  generatingLabel?: string;
}) {
  const [draft, setDraft] = useState<MealSurveyAnswers>(() => ({ ...DEFAULT_MEAL_SURVEY, ...(initial ?? {}) }));
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const patch = (next: Partial<MealSurveyAnswers>) => {
    setError(null);
    setDraft((prev) => ({ ...prev, ...next }));
  };

  const goNext = () => {
    if (step === 3 && normalizeTime(draft.firstMeal, '') === '') {
      setError('Podaj godzinę w formacie HH:MM, np. 07:30.');
      return;
    }
    if (step === 4) {
      const last = normalizeTime(draft.lastMeal, '');
      if (last === '' || timeToMinutes(last) <= timeToMinutes(normalizeTime(draft.firstMeal, '07:30'))) {
        setError('Ostatni posiłek musi być później niż pierwszy.');
        return;
      }
    }
    setError(null);
    if (step < TOTAL_STEPS - 1) {
      setStep(step + 1);
      return;
    }
    void submit();
  };

  const submit = async () => {
    const first = normalizeTime(draft.firstMeal, DEFAULT_MEAL_SURVEY.firstMeal);
    let last = normalizeTime(draft.lastMeal, DEFAULT_MEAL_SURVEY.lastMeal);
    if (timeToMinutes(last) <= timeToMinutes(first)) last = DEFAULT_MEAL_SURVEY.lastMeal;
    const answers: MealSurveyAnswers = { ...draft, firstMeal: first, lastMeal: last, notes: draft.notes?.trim() ?? '' };
    setSubmitting(true);
    setError(null);
    try {
      await onGenerate(answers);
    } catch {
      setError('Nie udało się ułożyć planu. Spróbuj ponownie.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleAvoid = (id: Allergen) => {
    setDraft((prev) => ({
      ...prev,
      avoid: prev.avoid.includes(id) ? prev.avoid.filter((item) => item !== id) : [...prev.avoid, id],
    }));
  };

  const content = (() => {
    switch (step) {
      case 0:
        return (
          <Question title="Jaki jest Twój cel?" hint="Plan i wielkość porcji dopasują się do celu.">
            <Options
              value={draft.goal}
              onChange={(goal) => patch({ goal: goal as PlanGoal })}
              options={(Object.keys(GOAL_LABELS) as PlanGoal[]).map((id) => ({ id, label: GOAL_LABELS[id] }))}
            />
          </Question>
        );
      case 1:
        return (
          <Question title="Jaki sposób odżywiania wybierasz?" hint="Przepisy z katalogu zostaną przefiltrowane pod ten wybór.">
            <Options
              value={draft.diet}
              onChange={(diet) => patch({ diet: diet as DietKind })}
              options={(Object.keys(DIET_LABELS) as DietKind[]).map((id) => ({ id, label: DIET_LABELS[id] }))}
            />
          </Question>
        );
      case 2:
        return (
          <Question title="Ile posiłków dziennie?" hint="Więcej posiłków oznacza mniejsze porcje i dodatkowe przekąski.">
            <Options
              value={String(draft.mealsPerDay)}
              onChange={(value) => patch({ mealsPerDay: Number(value) as 3 | 4 | 5 })}
              options={[
                { id: '3', label: '3 posiłki' },
                { id: '4', label: '4 posiłki' },
                { id: '5', label: '5 posiłków' },
              ]}
            />
          </Question>
        );
      case 3:
        return (
          <Question title="O której jesz pierwszy posiłek?" hint="Podaj godzinę w formacie HH:MM.">
            <TimeField value={draft.firstMeal} presets={['06:30', '07:00', '07:30', '08:00', '09:00']} onChange={(firstMeal) => patch({ firstMeal })} />
          </Question>
        );
      case 4:
        return (
          <Question title="O której jesz ostatni posiłek?" hint="Godziny pozostałych posiłków rozłożą się równomiernie w tym oknie.">
            <TimeField
              value={draft.lastMeal}
              presets={['17:00', '18:00', '19:00', '20:00', '21:00']}
              onChange={(lastMeal) => patch({ lastMeal })}
            />
          </Question>
        );
      case 5:
        return (
          <Question title="Ile czasu masz na gotowanie?" hint="Krótsze przepisy mają mniej kroków i składników.">
            <Options
              value={draft.cookingTime}
              onChange={(cookingTime) => patch({ cookingTime: cookingTime as CookingTime })}
              options={(Object.keys(COOKING_LABELS) as CookingTime[]).map((id) => ({ id, label: COOKING_LABELS[id] }))}
            />
          </Question>
        );
      case 6:
        return (
          <Question title="Jaki budżet na zakupy?" hint="Plan będzie preferował prostsze, tańsze produkty.">
            <Options
              value={draft.budget}
              onChange={(budget) => patch({ budget: budget as BudgetLevel })}
              options={(Object.keys(BUDGET_LABELS) as BudgetLevel[]).map((id) => ({ id, label: BUDGET_LABELS[id] }))}
            />
          </Question>
        );
      case 7:
        return (
          <Question title="Kiedy trenujesz?" hint="Posiłki wokół treningu zostaną ustawione sensownie.">
            <Options
              value={draft.trainingTime}
              onChange={(trainingTime) => patch({ trainingTime: trainingTime as TrainingTime })}
              options={(Object.keys(TRAINING_LABELS) as TrainingTime[]).map((id) => ({ id, label: TRAINING_LABELS[id] }))}
            />
          </Question>
        );
      case 8:
        return (
          <Question title="Czego nie jesz?" hint="Wybierz produkty, które mają zniknąć z planu. Możesz wybrać kilka.">
            <Options
              multiple
              value={draft.avoid}
              onToggle={(id) => toggleAvoid(id as Allergen)}
              options={AVOID_OPTIONS.map((option) => ({ id: option.id, label: option.label }))}
            />
          </Question>
        );
      default:
        return (
          <Question title="Słodycze i dodatkowe uwagi" hint="Ostatnie pytanie: częstotliwość słodyczy i luźne uwagi do planu.">
            <Options
              value={draft.sweets}
              onChange={(sweets) => patch({ sweets: sweets as SweetsLevel })}
              options={(Object.keys(SWEETS_LABELS) as SweetsLevel[]).map((id) => ({ id, label: SWEETS_LABELS[id] }))}
            />
            <AppText variant="caption" color={colors.textFaint} uppercase style={{ marginTop: space.lg, marginBottom: space.sm }}>
              Dodatkowe uwagi (opcjonalnie)
            </AppText>
            <TextInput
              value={draft.notes ?? ''}
              onChangeText={(notes) => patch({ notes })}
              placeholder="np. nie lubię szpinaku, w środę jem poza domem"
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.accent}
              cursorColor={colors.accent}
              multiline
              maxLength={500}
              style={[styles.input, { minHeight: 84, textAlignVertical: 'top' }]}
              accessibilityLabel="Dodatkowe uwagi do planu"
            />
          </Question>
        );
    }
  })();

  return (
    <Screen bottomInset tabBarInset>
      <Header
        title="Plan żywieniowy"
        subtitle={`Krok ${step + 1} z ${TOTAL_STEPS}`}
        left={<BackButton onPress={() => (step > 0 && !submitting ? setStep(step - 1) : onCancel())} />}
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Card>{content}</Card>
        {error ? (
          <AppText variant="caption" color={colors.accentText} style={{ marginTop: space.md }}>
            {error}
          </AppText>
        ) : null}
        {submitting ? (
          <View style={styles.busy} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.accentText} />
            <AppText variant="callout" color={colors.textMuted}>
              {generatingLabel}
            </AppText>
          </View>
        ) : null}
        <Pill
          label={step === TOTAL_STEPS - 1 ? 'Ułóż plan' : 'Dalej'}
          tone="accent"
          selected
          fullWidth
          size="lg"
          disabled={submitting}
          onPress={goNext}
          style={{ marginTop: space.lg }}
        />
        <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.md }}>
          {step === TOTAL_STEPS - 1
            ? 'Plan ułoży lokalny model na podstawie ankiety. Jeśli silnik jest niedostępny, plan powstanie offline z tej samej bazy przepisów.'
            : 'Odpowiedzi trafiają wyłącznie do lokalnego silnika EVE i są zapisywane na tym telefonie.'}
        </AppText>
      </ScrollView>
    </Screen>
  );
}

function Question({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <View>
      <AppText variant="heading">{title}</AppText>
      {hint ? (
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.xs, marginBottom: space.lg }}>
          {hint}
        </AppText>
      ) : (
        <View style={{ height: space.lg }} />
      )}
      {children}
    </View>
  );
}

function Options({
  value,
  options,
  onChange,
  multiple,
  onToggle,
}: {
  value: string | string[];
  options: Array<{ id: string; label: string }>;
  onChange?: (id: string) => void;
  multiple?: boolean;
  onToggle?: (id: string) => void;
}) {
  return (
    <View style={styles.options}>
      {options.map((option) => {
        const selected = multiple ? (value as string[]).includes(option.id) : value === option.id;
        return (
          <Pill
            key={option.id}
            label={option.label}
            selected={selected}
            onPress={() => (multiple ? onToggle?.(option.id) : onChange?.(option.id))}
          />
        );
      })}
    </View>
  );
}

function TimeField({ value, presets, onChange }: { value: string; presets: string[]; onChange: (value: string) => void }) {
  return (
    <View>
      <View style={styles.options}>
        {presets.map((preset) => (
          <Pill key={preset} label={preset} selected={normalizeTime(value, '') === preset} onPress={() => onChange(preset)} />
        ))}
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="HH:MM"
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        maxLength={5}
        style={[styles.input, { marginTop: space.md }]}
        accessibilityLabel="Godzina w formacie HH:MM"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xl },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  input: {
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: 14,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  busy: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.lg },
});
