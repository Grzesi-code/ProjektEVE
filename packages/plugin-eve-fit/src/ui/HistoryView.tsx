/**
 * Workout history: finished sessions with completion and simple linear
 * progression hints (heaviest logged weight per exercise, +2.5 kg suggestion
 * when the last session completed every set).
 */
import { FlatList, StyleSheet, View } from 'react-native';
import { History as HistoryIcon, TrendingUp } from 'lucide-react-native';
import { AppText, BackButton, Card, EmptyState, Header, Screen, colors, space } from '@eve/ui';
import { completedSets, completionRatio, progressionHints, sessionSetCount } from '../domain/plans';
import type { TrainingPlan, WorkoutSession } from '../domain/types';

function formatDate(dateKey: string): string {
  const parsed = new Date(`${dateKey}T12:00:00`);
  return Number.isFinite(parsed.getTime())
    ? parsed.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' })
    : dateKey;
}

export function HistoryView({
  history,
  plans,
  onBack,
}: {
  history: WorkoutSession[];
  plans: TrainingPlan[];
  onBack: () => void;
}) {
  const ordered = [...history].sort((a, b) => b.startedAt - a.startedAt);
  // Progression hints are computed from the most recent session that logged weights.
  const latestWithWeights = ordered.find((session) => session.sets.some((s) => typeof s.weightKg === 'number'));
  const exerciseNames = new Map<string, string>();
  for (const plan of plans) {
    for (const day of plan.days) {
      for (const exercise of day.exercises) exerciseNames.set(exercise.id, exercise.name);
    }
  }

  return (
    <Screen bottomInset tabBarInset>
      <Header title="Historia treningów" left={<BackButton onPress={onBack} />} />
      <FlatList
        data={ordered}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.list}
        ListHeaderComponent={latestWithWeights ? (
            <Card style={styles.hintCard}>
              <View style={styles.hintHead}>
                <TrendingUp size={16} color={colors.ok} strokeWidth={2} />
                <AppText variant="label" color={colors.textMuted} uppercase>
                  Progresja — następny trening
                </AppText>
              </View>
              {latestWithWeights.sets
                .map((s) => s.exerciseId)
                .filter((id, index, arr) => arr.indexOf(id) === index)
                .map((exerciseId) => {
                  const hint = progressionHints(history, exerciseId);
                  if (!hint || !hint.increased) return null;
                  const name = exerciseNames.get(exerciseId) ?? exerciseId;
                  return (
                    <AppText key={exerciseId} variant="callout" color={colors.text} style={styles.hintLine}>
                      {name}: {hint.lastWeightKg.toLocaleString('pl-PL')} → {hint.suggestedKg.toLocaleString('pl-PL')} kg
                    </AppText>
                  );
                })}
              {latestWithWeights.sets.every((s) => typeof s.weightKg !== 'number') ? (
                <AppText variant="caption" color={colors.textMuted}>
                  Zapisuj ciężar serii, a EVE podpowie, kiedy dołożyć kilogramy.
                </AppText>
              ) : null}
            </Card>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            title="Brak treningów"
            description="Ukończ pierwszy trening z planu, a historia i progresja pojawią się tutaj."
            icon={HistoryIcon}
          />
        }
        renderItem={({ item }) => {
          const total = sessionSetCount(item);
          const done = completedSets(item);
          const ratio = Math.round(completionRatio(item) * 100);
          const planName = plans.find((p) => p.id === item.planId)?.name;
          return (
            <Card>
              <View style={styles.sessionHead}>
                <AppText variant="callout" weight="semibold">
                  {formatDate(item.date)}
                </AppText>
                <AppText variant="mono" color={done === total && total > 0 ? colors.ok : colors.textMuted} style={{ fontSize: 12, lineHeight: 16 }}>
                  {done}/{total} serii · {ratio}%
                </AppText>
              </View>
              {item.dayName || planName ? (
                <AppText variant="caption" color={colors.textMuted} style={{ marginTop: 2 }}>
                  {[item.dayName, planName].filter(Boolean).join(' · ')}
                </AppText>
              ) : null}
            </Card>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: space.lg, gap: space.sm },
  hintCard: { marginBottom: space.sm },
  hintHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  hintLine: { marginTop: 2 },
  sessionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
});