/**
 * Active workout screen: set checkboxes, optional weight/reps, rest timer with
 * an SVG ring countdown and progress. Finishing stores the session in history.
 *
 * Animations are vector-only (react-native-svg ring + RN Animated) — no video,
 * no heavy images; the ring animates on set completion and the timer ticks.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Check, Timer } from 'lucide-react-native';
import { AppText, BackButton, Card, Header, Pill, Screen, colors, haptic, radius, space } from '@eve/ui';
import type { PluginHost } from '@eve/plugin-sdk';
import { completionRatio, freshSetLog } from '../domain/plans';
import type { TrainingDay, TrainingPlan, WorkoutSession, WorkoutSetLog } from '../domain/types';
import { saveWorkout, type FitDb } from '../data/database';
import { ProgressBar } from './bits';

const RING_SIZE = 148;
const RING_STROKE = 10;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function WorkoutView({
  host,
  db,
  plan,
  day,
  dayKeyDate,
  onCancel,
  onFinished,
}: {
  host: PluginHost;
  db: FitDb;
  plan: TrainingPlan;
  day: TrainingDay;
  /** Today's local day key (YYYY-MM-DD). */
  dayKeyDate: string;
  onCancel: () => void;
  onFinished: () => void;
}) {
  const [sets, setSets] = useState<WorkoutSetLog[]>(() =>
    day.exercises.flatMap((exercise) => freshSetLog(exercise.id, exercise.sets)),
  );
  const [rest, setRest] = useState<{ totalSec: number; leftSec: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const startedAt = useRef(Date.now());
  const ringAnim = useRef(new Animated.Value(1)).current;

  const done = useMemo(() => sets.filter((s) => s.done).length, [sets]);
  const ratio = completionRatio({ id: 'wip', date: dayKeyDate, startedAt: startedAt.current, sets });

  /* -------------------------------- rest timer ------------------------------- */

  const startRest = useCallback((seconds: number) => {
    if (seconds <= 0) return;
    haptic('select');
    ringAnim.setValue(1);
    Animated.timing(ringAnim, {
      toValue: 0,
      duration: seconds * 1000,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished) haptic('success');
    });
    setRest({ totalSec: seconds, leftSec: seconds });
  }, [ringAnim]);

  useEffect(() => {
    if (!rest) return;
    if (rest.leftSec <= 0) {
      setRest(null);
      return;
    }
    const timer = setTimeout(() => {
      setRest((prev) => (prev ? { ...prev, leftSec: prev.leftSec - 1 } : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [rest]);

  const skipRest = useCallback(() => {
    haptic('light');
    ringAnim.stopAnimation();
    setRest(null);
  }, [ringAnim]);

  /* ---------------------------------- sets ---------------------------------- */

  const toggleSet = useCallback(
    (index: number) => {
      const target = sets[index];
      if (!target) return;
      const nextDone = !target.done;
      haptic(nextDone ? 'success' : 'light');
      setSets((prev) => prev.map((s, i) => (i === index ? { ...s, done: nextDone } : s)));
      if (nextDone) {
        const exercise = day.exercises.find((e) => e.id === target.exerciseId);
        startRest(exercise?.restSec ?? 90);
      }
    },
    [day.exercises, sets, startRest],
  );

  const setWeight = useCallback((index: number, weightKg: number | undefined) => {
    setSets((prev) => prev.map((s, i) => (i === index ? { ...s, weightKg } : s)));
  }, []);

  const finish = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      const session: WorkoutSession = {
        id: `workout-${startedAt.current.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        planId: plan.id,
        dayName: day.name,
        date: dayKeyDate,
        startedAt: startedAt.current,
        finishedAt: Date.now(),
        sets,
      };
      await saveWorkout(db, session);
      onFinished();
    } catch {
      host.showNotice('Nie udało się zapisać treningu.');
      setSaving(false);
    }
  }, [day.name, dayKeyDate, db, host, onFinished, plan.id, saving, sets]);

  const ringProgress = rest && rest.totalSec > 0 ? rest.leftSec / rest.totalSec : 0;

  return (
    <Screen bottomInset tabBarInset>
      <Header
        title={day.name}
        subtitle={`${plan.name} · ${done}/${sets.length} serii`}
        left={<BackButton onPress={onCancel} />}
        right={<Pill label="Zakończ" icon={Check} size="sm" tone="accent" onPress={() => void finish()} disabled={saving} />}
      />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Card style={styles.progressCard}>
          <ProgressBar ratio={ratio} />
          <AppText variant="mono" color={colors.textMuted} style={{ marginTop: space.sm, fontSize: 11, lineHeight: 15 }}>
            {done} z {sets.length} serii ukończonych
          </AppText>
        </Card>

        {day.exercises.map((exercise) => {
          const exerciseSets = sets
            .map((s, index) => ({ s, index }))
            .filter(({ s }) => s.exerciseId === exercise.id);
          return (
            <Card key={exercise.id} style={styles.exerciseCard}>
              <AppText variant="heading">{exercise.name}</AppText>
              <AppText variant="mono" color={colors.textMuted} style={{ marginTop: 2, fontSize: 12, lineHeight: 16 }}>
                {exercise.sets} × {exercise.reps} · przerwa {exercise.restSec} s
              </AppText>
              {exercise.technique ? (
                <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
                  {exercise.technique}
                </AppText>
              ) : null}
              <View style={styles.setList}>
                {exerciseSets.map(({ s, index }) => (
                  <View key={`${s.exerciseId}-${s.setIndex}`} style={styles.setRow}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: s.done }}
                      accessibilityLabel={`Seria ${s.setIndex + 1}, ${s.done ? 'ukończona' : 'nieukończona'}`}
                      hitSlop={6}
                      onPress={() => toggleSet(index)}
                      style={[styles.setCheck, s.done ? styles.setCheckDone : null]}
                    >
                      {s.done ? <Check size={15} color={colors.white} strokeWidth={2.6} /> : null}
                    </Pressable>
                    <AppText variant="callout" color={s.done ? colors.textMuted : colors.text} style={styles.setLabel}>
                      Seria {s.setIndex + 1}
                    </AppText>
                    <WeightInput value={s.weightKg} onChange={(weightKg) => setWeight(index, weightKg)} />
                  </View>
                ))}
              </View>
            </Card>
          );
        })}
      </ScrollView>

      {rest ? (
        <View style={styles.restOverlay} accessibilityLiveRegion="assertive">
          <Card style={styles.restCard}>
            <AppText variant="label" color={colors.textMuted} uppercase>
              Przerwa
            </AppText>
            <View style={styles.ringWrap}>
              <Svg width={RING_SIZE} height={RING_SIZE}>
                <Circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  stroke={colors.stroke}
                  strokeWidth={RING_STROKE}
                  fill="none"
                />
                <Circle
                  cx={RING_SIZE / 2}
                  cy={RING_SIZE / 2}
                  r={RING_RADIUS}
                  stroke={colors.accent}
                  strokeWidth={RING_STROKE}
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={RING_CIRCUMFERENCE * (1 - ringProgress)}
                  transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
                />
              </Svg>
              <View style={styles.ringText}>
                <Timer size={16} color={colors.textMuted} strokeWidth={2} />
                <AppText variant="display" style={{ fontSize: 26, lineHeight: 32 }}>
                  {formatClock(rest.leftSec)}
                </AppText>
              </View>
            </View>
            <View style={styles.restActions}>
              <Pill label="Pomiń" size="sm" onPress={skipRest} />
              <Pill label="+30 s" size="sm" onPress={() => setRest((prev) => (prev ? { ...prev, totalSec: prev.totalSec + 30, leftSec: prev.leftSec + 30 } : prev))} />
            </View>
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function WeightInput({ value, onChange }: { value: number | undefined; onChange: (value: number | undefined) => void }) {
  return (
    <TextInput
      value={value === undefined ? '' : String(value)}
      onChangeText={(text) => {
        const cleaned = text.replace(',', '.').replace(/[^0-9.]/g, '');
        const parsed = Number.parseFloat(cleaned);
        onChange(Number.isFinite(parsed) && parsed > 0 ? parsed : undefined);
      }}
      keyboardType="decimal-pad"
      placeholder="kg"
      placeholderTextColor={colors.textFaint}
      selectionColor={colors.accent}
      cursorColor={colors.accent}
      style={styles.weightInput}
      accessibilityLabel="Ciężar w kilogramach"
    />
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: space.lg },
  progressCard: { marginBottom: space.md },
  exerciseCard: { marginBottom: space.md },
  setList: { marginTop: space.md, gap: space.sm },
  setRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  setCheck: {
    width: 30,
    height: 30,
    borderRadius: radius.chip,
    borderWidth: 1.5,
    borderColor: colors.strokeStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  setCheckDone: { backgroundColor: colors.accent, borderColor: colors.accent },
  setLabel: { flex: 1 },
  weightInput: {
    width: 64,
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: radius.chip,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 14,
    paddingHorizontal: 8,
    paddingVertical: 6,
    textAlign: 'center',
  },
  restOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  restCard: { alignItems: 'center', gap: space.md, paddingHorizontal: space.xxl, paddingVertical: space.xl },
  ringWrap: { width: RING_SIZE, height: RING_SIZE, alignItems: 'center', justifyContent: 'center' },
  ringText: { position: 'absolute', alignItems: 'center', gap: 2 },
  restActions: { flexDirection: 'row', gap: space.sm },
});