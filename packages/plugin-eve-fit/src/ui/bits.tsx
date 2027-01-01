/** Small shared UI pieces for EVE Fit (Nothing-style, dark theme from @eve/ui tokens). */
import { StyleSheet, View } from 'react-native';
import { AppText, colors, radius, space } from '@eve/ui';
import type { FitConfidence } from '../domain/types';

/** Formats a kcal number for display (no decimals, thin space grouping by locale). */
export function formatKcal(kcal: number): string {
  return `${Math.round(kcal).toLocaleString('pl-PL')} kcal`;
}

export function formatGrams(grams: number): string {
  const rounded = Math.round(grams * 10) / 10;
  return `${rounded.toLocaleString('pl-PL')} g`;
}

const CONFIDENCE_LABEL: Record<FitConfidence, string> = {
  low: 'pewność niska',
  medium: 'pewność średnia',
  high: 'pewność wysoka',
};

const CONFIDENCE_COLOR: Record<FitConfidence, string> = {
  low: colors.warn,
  medium: colors.textMuted,
  high: colors.ok,
};

/** Confidence badge shown on recognized meal items. */
export function ConfidenceChip({ confidence }: { confidence: FitConfidence }) {
  return (
    <View style={[styles.chip, { borderColor: CONFIDENCE_COLOR[confidence] }]}>
      <AppText variant="mono" color={CONFIDENCE_COLOR[confidence]} style={{ fontSize: 10, lineHeight: 13 }} uppercase>
        {CONFIDENCE_LABEL[confidence]}
      </AppText>
    </View>
  );
}

/** Source label for the numbers behind a meal item (database vs manual vs none). */
export function SourceChip({ source }: { source: 'openfoodfacts' | 'usda' | 'manual' | 'none' | 'cache' | 'local' }) {
  const label =
    source === 'openfoodfacts'
      ? 'Open Food Facts'
      : source === 'usda'
        ? 'USDA'
        : source === 'manual'
          ? 'wpis ręczny'
          : source === 'cache'
            ? 'Open Food Facts (cache)'
            : source === 'local'
              ? 'baza lokalna'
              : 'brak danych';
  const color = source === 'none' ? colors.textFaint : colors.textMuted;
  return (
    <View style={styles.chip}>
      <AppText variant="mono" color={color} style={{ fontSize: 10, lineHeight: 13 }} uppercase numberOfLines={1}>
        {label}
      </AppText>
    </View>
  );
}

/** One macro bar: label, value, goal, thin progress line. */
export function MacroBar({
  label,
  value,
  goal,
  unit,
  tone = 'default',
}: {
  label: string;
  value: number;
  goal: number;
  unit: string;
  tone?: 'default' | 'over';
}) {
  const ratio = goal > 0 ? Math.min(1.5, value / goal) : 0;
  const fillColor = tone === 'over' ? colors.accent : colors.text;
  return (
    <View style={styles.macro}>
      <View style={styles.macroHead}>
        <AppText variant="caption" color={colors.textMuted} uppercase>
          {label}
        </AppText>
        <AppText variant="mono" color={colors.text} style={{ fontSize: 12, lineHeight: 16 }}>
          {Math.round(value)} / {Math.round(goal)} {unit}
        </AppText>
      </View>
      <View style={styles.macroTrack}>
        <View
          style={[
            styles.macroFill,
            { width: `${Math.min(100, Math.round(ratio * 100))}%`, backgroundColor: fillColor },
          ]}
        />
      </View>
    </View>
  );
}

/** Simple horizontal progress bar (kcal toward the goal). */
export function ProgressBar({ ratio, over }: { ratio: number; over?: boolean }) {
  const clamped = Math.max(0, Math.min(1, ratio));
  return (
    <View style={styles.progressTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped * 100) }}>
      <View style={[styles.progressFill, { width: `${Math.round(clamped * 100)}%`, backgroundColor: over ? colors.accent : colors.white }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignSelf: 'flex-start',
  },
  macro: { gap: 4 },
  macroHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  macroTrack: { height: 4, borderRadius: 2, backgroundColor: colors.stroke, overflow: 'hidden' },
  macroFill: { height: 4, borderRadius: 2 },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.stroke, overflow: 'hidden' },
  progressFill: { height: 8, borderRadius: 4 },
});