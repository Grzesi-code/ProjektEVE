import { StyleSheet, View } from 'react-native';
import { colors } from '../tokens';

export type DotMatrixProps = {
  /** number of lit columns from the left (progress), or undefined for pure decoration */
  progress?: number;
  rows?: number;
  columns?: number;
  dotSize?: number;
  gap?: number;
  /** index of a single accent (red) dot, e.g. the "current" column */
  accentColumn?: number;
  /** dim all dots (empty states) */
  dim?: boolean;
  style?: object;
};

/**
 * The EVE signature: a dot-matrix grid. Used for onboarding progress
 * (columns light up as you advance) and as a quiet brand accent.
 */
export function DotMatrix({ progress, rows = 5, columns = 7, dotSize = 5, gap = 8, accentColumn, dim, style }: DotMatrixProps) {
  const cells: Array<{ width: number; height: number; marginRight: number; backgroundColor: string }> = [];
  let lit = 0;
  for (let c = 0; c < columns; c++) {
    const columnLit = progress !== undefined && c < progress;
    const columnAccent = accentColumn === c || (progress !== undefined && c === progress - 1 && progress < columns);
    for (let r = 0; r < rows; r++) {
      // keep columns slightly varied: light the full column except a subtle pattern on the right
      const on = columnLit;
      const isAccent = on && columnAccent && r % 2 === 0;
      let backgroundColor: string = colors.stroke;
      if (on) backgroundColor = isAccent ? colors.accent : colors.text;
      else if (dim) backgroundColor = '#1B1B1F';
      cells.push({ width: dotSize, height: dotSize, marginRight: c === columns - 1 ? 0 : gap, backgroundColor });
      if (on) lit += 1;
    }
  }
  void lit;
  return (
    <View style={[styles.matrix, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: rows }).map((_, r) => (
        <View key={r} style={[styles.row, { marginBottom: r === rows - 1 ? 0 : gap }]}>
          {Array.from({ length: columns }).map((__, c) => {
            const idx = c * rows + r;
            return <View key={c} style={cells[idx]} />;
          })}
        </View>
      ))}
    </View>
  );
}

/** A compact animated row of dots for "thinking / writing" indicators. */
export function TypingDots({ color = colors.text, dimColor = colors.strokeStrong, size = 6, count = 3 }: { color?: string; dimColor?: string; size?: number; count?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: i === 0 ? color : i === 1 ? colors.textFaint : dimColor,
          }}
        />
      ))}
    </View>
  );
}

/** One-row dot line: a quiet progress accent under the chat header. */
export function DotLine({ columns = 24, active = 0, accent = colors.accent }: { columns?: number; active?: number; accent?: string }) {
  return (
    <View style={styles.dotLine} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: columns }).map((_, i) => (
        <View
          key={i}
          style={{
            width: 3,
            height: 3,
            borderRadius: 1.5,
            backgroundColor: i === active % columns ? accent : i < ((active % columns) + columns) % columns ? colors.textFaint : colors.stroke,
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  matrix: { alignSelf: 'flex-start' },
  row: { flexDirection: 'row' },
  dot: { borderRadius: 999 },
  dotLine: { flexDirection: 'row', gap: 5, alignItems: 'center' },
});
