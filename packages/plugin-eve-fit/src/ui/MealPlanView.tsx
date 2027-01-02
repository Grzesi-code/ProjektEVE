/**
 * Expanded meal plan view: weekday selector, daily totals vs goals, meal
 * timeline with recipes/ingredients/steps, meal swapping, weekly shopping list,
 * tips, reminder toggle and logging a planned meal into the diary.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Plus, RefreshCw, ShoppingCart, Utensils } from 'lucide-react-native';
import {
  AppText,
  BackButton,
  Card,
  Divider,
  Header,
  ListRow,
  Pill,
  Screen,
  SectionLabel,
  Sheet,
  Toggle,
  colors,
  radius,
  space,
} from '@eve/ui';
import {
  SLOT_LABELS,
  WEEKDAY_FULL,
  WEEKDAY_SHORT,
  alternativeRecipes,
  planDayForWeekday,
  recipeMacros,
  shoppingList,
  weekdayIndexFromDayKey,
  type MealPlan,
  type PlannedMeal,
  type PlanRecipe,
} from '../domain/mealPlan';
import type { FitGoals } from '../domain/types';
import { MacroBar, ProgressBar, formatKcal } from './bits';

export function MealPlanView({
  plan,
  goals,
  recipes,
  todayKey,
  onBack,
  onRegenerate,
  onSwap,
  onToggleReminders,
  onLogMeal,
}: {
  plan: MealPlan;
  goals: FitGoals;
  recipes: PlanRecipe[];
  todayKey: string;
  onBack: () => void;
  onRegenerate: () => void;
  onSwap: (weekday: number, mealIndex: number, recipe: PlanRecipe) => void;
  onToggleReminders: (enabled: boolean) => void;
  onLogMeal: (meal: PlannedMeal) => void;
}) {
  const todayWeekday = weekdayIndexFromDayKey(todayKey);
  const [selectedWeekday, setSelectedWeekday] = useState(todayWeekday);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const [swapTarget, setSwapTarget] = useState<{ weekday: number; index: number; meal: PlannedMeal } | null>(null);

  useEffect(() => {
    setSelectedWeekday(todayWeekday);
    setExpandedKey(null);
    setSwapTarget(null);
  }, [plan.id, todayWeekday]);

  const day = planDayForWeekday(plan, selectedWeekday);
  const totals = day?.totals ?? { kcal: 0, protein: 0, fat: 0, carbs: 0 };
  const shopping = useMemo(() => shoppingList(plan), [plan]);
  const weekdayDate = useMemo(() => {
    const base = new Date(`${todayKey}T12:00:00`);
    if (!Number.isFinite(base.getTime())) return '';
    const offset = (selectedWeekday - todayWeekday + 7) % 7;
    base.setDate(base.getDate() + offset);
    return base.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
  }, [selectedWeekday, todayKey, todayWeekday]);
  const swapAlternatives = useMemo(
    () => (swapTarget ? alternativeRecipes(swapTarget.meal, plan.answers, recipes, goals) : []),
    [goals, plan.answers, recipes, swapTarget],
  );

  return (
    <Screen bottomInset tabBarInset>
      <Header
        title="Plan żywieniowy"
        subtitle={`${plan.source === 'ai' ? 'ułożony przez AI' : 'plan lokalny'} · ${plan.answers.mealsPerDay} posiłki dziennie`}
        left={<BackButton onPress={onBack} />}
        right={<Pill label="Zmień" icon={RefreshCw} size="sm" onPress={onRegenerate} />}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Card style={styles.card}>
          <AppText variant="callout">{plan.summary}</AppText>
          <View style={styles.summaryChips}>
            <Pill label={`${plan.answers.firstMeal}–${plan.answers.lastMeal}`} size="sm" />
            <Pill label={`Woda ok. ${plan.hydrationMl} ml`} size="sm" />
          </View>
        </Card>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
          {WEEKDAY_SHORT.map((label, weekday) => (
            <Pill
              key={label}
              label={label}
              selected={weekday === selectedWeekday}
              onPress={() => {
                setSelectedWeekday(weekday);
                setExpandedKey(null);
              }}
            />
          ))}
        </ScrollView>

        <Card style={styles.card}>
          <View style={styles.dayHead}>
            <View>
              <AppText variant="heading">
                {selectedWeekday === todayWeekday ? 'Dziś' : WEEKDAY_FULL[selectedWeekday]}
              </AppText>
              <AppText variant="caption" color={colors.textMuted}>
                {weekdayDate}
              </AppText>
            </View>
            <AppText variant="mono" color={colors.text} style={{ fontSize: 15, lineHeight: 20 }}>
              {formatKcal(totals.kcal)}
            </AppText>
          </View>
          <ProgressBar ratio={goals.kcal > 0 ? totals.kcal / goals.kcal : 0} over={totals.kcal > goals.kcal} />
          <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
            Cel dnia: {formatKcal(goals.kcal)}
            {totals.kcal > goals.kcal
              ? ` · przekroczenie o ${formatKcal(totals.kcal - goals.kcal)}`
              : ` · zostało ${formatKcal(Math.max(0, goals.kcal - totals.kcal))}`}
          </AppText>
          <View style={styles.macros}>
            <MacroBar label="Białko" value={totals.protein} goal={goals.protein} unit="g" tone={totals.protein > goals.protein ? 'over' : 'default'} />
            <MacroBar label="Tłuszcze" value={totals.fat} goal={goals.fat} unit="g" tone={totals.fat > goals.fat ? 'over' : 'default'} />
            <MacroBar label="Węgle" value={totals.carbs} goal={goals.carbs} unit="g" tone={totals.carbs > goals.carbs ? 'over' : 'default'} />
          </View>
        </Card>

        <Card style={styles.card}>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, paddingRight: space.md }}>
              <AppText variant="callout" weight="medium">
                Przypomnienia o posiłkach
              </AppText>
              <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                10 minut przed każdym posiłkiem, na najbliższe 7 dni. Przypomnienia trafiają też do widżetu EVE.
              </AppText>
            </View>
            <Toggle
              value={plan.remindersEnabled}
              onValueChange={onToggleReminders}
              accessibilityLabel="Przypomnienia o posiłkach"
            />
          </View>
        </Card>

        <SectionLabel>Posiłki</SectionLabel>
        {day?.meals.map((meal, index) => {
          const key = `${selectedWeekday}-${index}`;
          const expanded = expandedKey === key;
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
                  </AppText>
                  <AppText variant="heading" style={{ marginTop: 1 }}>
                    {meal.title}
                  </AppText>
                </View>
                <AppText variant="mono" color={colors.text} style={{ fontSize: 12, lineHeight: 16 }}>
                  {formatKcal(meal.macros.kcal)}
                </AppText>
              </View>
              <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }}>
                {meal.description}
              </AppText>
              <AppText variant="mono" color={colors.textFaint} style={{ marginTop: space.sm, fontSize: 11, lineHeight: 15 }}>
                B {Math.round(meal.macros.protein)} g · T {Math.round(meal.macros.fat)} g · W {Math.round(meal.macros.carbs)} g · {meal.prepMin} min
              </AppText>
              <View style={styles.mealActions}>
                <Pill
                  label={expanded ? 'Zwiń' : 'Przepis'}
                  size="sm"
                  icon={Utensils}
                  selected={expanded}
                  onPress={() => setExpandedKey(expanded ? null : key)}
                />
                <Pill
                  label="Zamień"
                  size="sm"
                  icon={RefreshCw}
                  onPress={() => setSwapTarget({ weekday: selectedWeekday, index, meal })}
                />
                {selectedWeekday === todayWeekday ? (
                  <Pill label="W dzienniku" size="sm" icon={Plus} tone="accent" onPress={() => onLogMeal(meal)} />
                ) : null}
              </View>
              {expanded ? (
                <View style={styles.recipe}>
                  <Divider />
                  <AppText variant="label" color={colors.textFaint} uppercase style={{ marginTop: space.md, marginBottom: space.sm }}>
                    Składniki
                  </AppText>
                  {meal.ingredients.map((ingredient) => (
                    <View key={ingredient.name} style={styles.ingredientRow}>
                      <AppText variant="callout">{ingredient.name}</AppText>
                      <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 12, lineHeight: 16 }}>
                        {Math.round(ingredient.grams)} g
                      </AppText>
                    </View>
                  ))}
                  <AppText variant="label" color={colors.textFaint} uppercase style={{ marginTop: space.md, marginBottom: space.sm }}>
                    Przygotowanie
                  </AppText>
                  {meal.steps.map((stepText, stepIndex) => (
                    <AppText key={stepIndex} variant="callout" color={colors.textMuted} style={{ marginBottom: space.xs }}>
                      {stepIndex + 1}. {stepText}
                    </AppText>
                  ))}
                </View>
              ) : null}
            </Card>
          );
        })}

        <SectionLabel>Lista zakupów</SectionLabel>
        <Card padded={false} style={styles.card}>
          <ListRow
            title="Zakupy na tydzień"
            subtitle={`${shopping.length} produktów · ilości z całego planu`}
            icon={ShoppingCart}
            onPress={() => setShoppingOpen(true)}
          />
        </Card>

        <SectionLabel>Wskazówki</SectionLabel>
        <Card style={styles.card}>
          {plan.tips.map((tip, index) => (
            <View key={index} style={[styles.tipRow, index > 0 ? { borderTopWidth: 1, borderTopColor: colors.stroke, paddingTop: space.sm, marginTop: space.sm } : null]}>
              <AppText variant="mono" color={colors.accentText} style={{ fontSize: 12, lineHeight: 18, marginRight: space.sm }}>
                {String(index + 1).padStart(2, '0')}
              </AppText>
              <AppText variant="callout" color={colors.textMuted} style={{ flex: 1 }}>
                {tip}
              </AppText>
            </View>
          ))}
        </Card>

        <Pill
          label="Ułóż plan od nowa"
          icon={RefreshCw}
          fullWidth
          size="lg"
          onPress={onRegenerate}
          style={{ marginTop: space.xl }}
        />
        <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.md }}>
          Wartości kcal i makro pochodzą z lokalnej bazy przepisów. Plan jest powiązany z dniami tygodnia i powtarza się co tydzień.
        </AppText>
      </ScrollView>

      <Sheet
        visible={shoppingOpen}
        onClose={() => setShoppingOpen(false)}
        title="Lista zakupów"
        subtitle="cały tydzień"
        scroll
      >
        {shopping.length === 0 ? (
          <AppText variant="callout" color={colors.textMuted}>
            Plan nie zawiera składników.
          </AppText>
        ) : (
          shopping.map((item, index) => (
            <View key={item.name} style={[styles.shoppingRow, index > 0 ? { borderTopWidth: 1, borderTopColor: colors.stroke } : null]}>
              <AppText variant="callout" style={{ flex: 1 }}>
                {item.name}
              </AppText>
              <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 12, lineHeight: 18 }}>
                {formatAmount(item.grams)}
              </AppText>
            </View>
          ))
        )}
      </Sheet>

      <Sheet
        visible={swapTarget !== null}
        onClose={() => setSwapTarget(null)}
        title="Zamień posiłek"
        subtitle={swapTarget ? SLOT_LABELS[swapTarget.meal.slot] : undefined}
        scroll
      >
        {swapAlternatives.length === 0 ? (
          <AppText variant="callout" color={colors.textMuted}>
            Brak innych przepisów pasujących do diety i preferencji.
          </AppText>
        ) : (
          swapAlternatives.map((recipe) => {
            const macros = recipeMacros(recipe);
            return (
            <Pressable
              key={recipe.id}
              accessibilityRole="button"
              accessibilityLabel={`Zamień na ${recipe.name}`}
              onPress={() => {
                if (swapTarget) onSwap(swapTarget.weekday, swapTarget.index, recipe);
                setSwapTarget(null);
              }}
              style={({ pressed }) => [styles.swapRow, pressed ? { backgroundColor: colors.surface } : null]}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="callout" weight="medium">
                  {recipe.name}
                </AppText>
                <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                  {recipe.description}
                </AppText>
                <AppText variant="mono" color={colors.textFaint} style={{ marginTop: 4, fontSize: 11, lineHeight: 15 }}>
                  {formatKcal(macros.kcal)} · B {Math.round(macros.protein)} g · {recipe.prepMin} min
                </AppText>
              </View>
            </Pressable>
            );
          })
        )}
      </Sheet>
    </Screen>
  );
}

function formatAmount(grams: number): string {
  if (grams >= 1000) return `${(grams / 1000).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} kg`;
  return `${Math.round(grams)} g`;
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xl },
  card: { marginBottom: space.md },
  summaryChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  days: { gap: space.sm, paddingBottom: space.md },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: space.md },
  macros: { marginTop: space.lg, gap: space.md },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mealCard: { marginBottom: space.sm },
  mealHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  timeBadge: {
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.chip,
    paddingHorizontal: 8,
    paddingVertical: 4,
    minWidth: 58,
    alignItems: 'center',
  },
  mealActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  recipe: { marginTop: space.md },
  ingredientRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 },
  tipRow: { flexDirection: 'row', alignItems: 'flex-start' },
  shoppingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.md },
  swapRow: { paddingVertical: space.md, paddingHorizontal: space.sm, borderRadius: radius.cardSmall },
});
