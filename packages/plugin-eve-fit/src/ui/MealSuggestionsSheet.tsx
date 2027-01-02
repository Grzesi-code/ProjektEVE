/**
 * Quick meal suggestions sheet: three recipes matched to the current time of
 * day and the saved survey preferences, with a one-tap "add to diary" action.
 */
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText, Pill, Sheet, colors, space } from '@eve/ui';
import {
  DEFAULT_MEAL_SURVEY,
  SLOT_LABELS,
  filterRecipesForSlot,
  recipeMacros,
  suggestedSlotForTime,
  type MealSurveyAnswers,
  type PlanRecipe,
} from '../domain/mealPlan';
import type { FitGoals } from '../domain/types';
import { formatKcal } from './bits';

export function MealSuggestionsSheet({
  visible,
  answers,
  goals,
  recipes,
  onClose,
  onAdd,
}: {
  visible: boolean;
  answers?: MealSurveyAnswers | null;
  goals: FitGoals;
  recipes: PlanRecipe[];
  onClose: () => void;
  onAdd: (recipe: PlanRecipe) => void;
}) {
  const [offset, setOffset] = useState(0);
  const survey = answers ?? DEFAULT_MEAL_SURVEY;
  const now = new Date();
  const slot = suggestedSlotForTime(now);
  const suggestions = useMemo(() => {
    const pool = filterRecipesForSlot(slot, survey, recipes, goals);
    if (pool.length === 0) return [];
    const start = (offset * 3 + now.getDate() + now.getHours()) % pool.length;
    const out: PlanRecipe[] = [];
    for (let i = 0; i < Math.min(3, pool.length); i += 1) {
      out.push(pool[(start + i) % pool.length]!);
    }
    return out;
  }, [goals, offset, recipes, slot, survey]);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Co teraz zjeść?"
      subtitle={`podpowiedź na: ${SLOT_LABELS[slot]}`}
      scroll
    >
      <AppText variant="caption" color={colors.textMuted} style={{ marginBottom: space.md }}>
        Propozycje dopasowane do Twojej diety, unikanych produktów i pory dnia. Wartości pochodzą z lokalnej bazy przepisów.
      </AppText>
      {suggestions.length === 0 ? (
        <AppText variant="callout" color={colors.textMuted}>
          Brak propozycji dla wybranych preferencji.
        </AppText>
      ) : (
        suggestions.map((recipe) => {
          const macros = recipeMacros(recipe);
          return (
            <View key={recipe.id} style={styles.card}>
              <AppText variant="heading">{recipe.name}</AppText>
              <AppText variant="callout" color={colors.textMuted} style={{ marginTop: 2 }}>
                {recipe.description}
              </AppText>
              <AppText variant="mono" color={colors.textFaint} style={{ marginTop: space.sm, fontSize: 11, lineHeight: 15 }}>
                {formatKcal(macros.kcal)} · B {Math.round(macros.protein)} g · T {Math.round(macros.fat)} g · W {Math.round(macros.carbs)} g · {recipe.prepMin} min
              </AppText>
              <View style={styles.actions}>
                <Pill
                  label="Dodaj do dziennika"
                  size="sm"
                  tone="accent"
                  onPress={() => {
                    onAdd(recipe);
                    onClose();
                  }}
                />
              </View>
            </View>
          );
        })
      )}
      <Pill label="Inne propozycje" size="sm" onPress={() => setOffset((value) => value + 1)} style={{ marginTop: space.sm, alignSelf: 'center' }} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: {
    borderTopWidth: 1,
    borderTopColor: colors.stroke,
    paddingTop: space.md,
    paddingBottom: space.md,
  },
  actions: { flexDirection: 'row', marginTop: space.md },
});
