import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ChevronRight, type LucideIcon } from 'lucide-react-native';
import { colors, radius, sizes, space } from '../tokens';
import { haptic } from '../haptics';
import { AppText } from './AppText';

export type CardProps = {
  children?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  tone?: 'default' | 'raised' | 'danger' | 'accent';
  testID?: string;
  accessibilityLabel?: string;
};

export function Card({ children, onPress, onLongPress, style, padded = true, tone = 'default', testID, accessibilityLabel }: CardProps) {
  const toneStyle =
    tone === 'danger'
      ? { borderColor: colors.accent, backgroundColor: colors.surface }
      : tone === 'accent'
        ? { borderColor: colors.accent, backgroundColor: colors.accentSoft }
        : tone === 'raised'
          ? { backgroundColor: colors.surfaceRaised }
          : null;
  const base = [styles.card, padded ? styles.cardPadded : null, toneStyle, style];
  if (!onPress && !onLongPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        haptic('light');
        onPress?.();
      }}
      onLongPress={onLongPress}
      style={({ pressed }) => [...base, pressed ? { opacity: 0.82 } : null]}
    >
      {children}
    </Pressable>
  );
}

export type ListRowProps = {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  iconColor?: string;
  /** value shown on the right (mono, muted) */
  value?: string;
  right?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  tone?: 'default' | 'danger';
  showChevron?: boolean;
  disabled?: boolean;
  testID?: string;
  titleColor?: string;
};

export function ListRow({ title, subtitle, icon: Icon, iconColor, value, right, onPress, onLongPress, tone = 'default', showChevron, disabled, testID, titleColor }: ListRowProps) {
  const danger = tone === 'danger' || titleColor === colors.accentText;
  const content = (
    <>
      {Icon ? (
        <View style={styles.rowIcon}>
          <Icon size={20} color={iconColor ?? (danger ? colors.accentText : colors.text)} strokeWidth={1.9} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <AppText variant="body" weight="medium" color={danger ? colors.accentText : disabled ? colors.textFaint : colors.text} numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ marginTop: 2 }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {value ? (
        <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ maxWidth: 140 }}>
          {value}
        </AppText>
      ) : null}
      {right}
      {showChevron ?? (onPress && !right ? <ChevronRight size={18} color={colors.textFaint} strokeWidth={2} /> : null)}
    </>
  );
  if (!onPress && !onLongPress) return <View style={[styles.row, disabled ? { opacity: 0.5 } : null]}>{content}</View>;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      disabled={disabled}
      onPress={() => {
        haptic('light');
        onPress?.();
      }}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, disabled ? { opacity: 0.5 } : null, pressed ? { backgroundColor: colors.surfaceRaised } : null]}
    >
      {content}
    </Pressable>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.stroke, marginLeft: inset }} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.stroke,
    overflow: 'hidden',
  },
  cardPadded: { padding: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: sizes.row,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.md,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, minWidth: 0 },
});
