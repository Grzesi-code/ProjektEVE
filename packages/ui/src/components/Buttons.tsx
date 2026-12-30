import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ArrowLeft, type LucideIcon } from 'lucide-react-native';
import { colors, radius, sizes, space } from '../tokens';
import { haptic, type HapticKind } from '../haptics';
import { AppText } from './AppText';

/* ----------------------------- CircleButton ----------------------------- */

export type CircleButtonProps = {
  icon?: LucideIcon;
  /** custom icon node (e.g. animated) */
  children?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel: string;
  size?: number;
  variant?: 'default' | 'ghost' | 'accent' | 'outlineAccent' | 'danger' | 'light';
  iconSize?: number;
  disabled?: boolean;
  hapticKind?: HapticKind;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function CircleButton({
  icon: Icon,
  children,
  onPress,
  onLongPress,
  accessibilityLabel,
  size = sizes.circle,
  variant = 'default',
  iconSize,
  disabled,
  hapticKind = 'light',
  style,
  testID,
}: CircleButtonProps) {
  const fg =
    variant === 'accent'
      ? colors.white
      : variant === 'light'
        ? colors.black
        : variant === 'outlineAccent' || variant === 'danger'
          ? colors.accentText
          : variant === 'ghost'
            ? colors.textMuted
            : colors.text;
  const bg =
    variant === 'accent'
      ? colors.accent
      : variant === 'light'
        ? colors.white
        : variant === 'ghost'
          ? 'transparent'
          : colors.surface;
  const border =
    variant === 'accent'
      ? colors.accent
      : variant === 'light'
        ? colors.white
        : variant === 'ghost'
          ? 'transparent'
          : variant === 'outlineAccent' || variant === 'danger'
            ? colors.accent
            : colors.stroke;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        if (disabled) return;
        haptic(hapticKind);
        onPress?.();
      }}
      onLongPress={onLongPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, borderColor: border, opacity: disabled ? 0.4 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {children ?? (Icon ? <Icon size={iconSize ?? Math.round(size * 0.46)} color={fg} strokeWidth={1.9} /> : null)}
    </Pressable>
  );
}

/* -------------------------------- IconButton (header back etc.) -------------------------------- */

export function BackButton({ onPress, label = 'Wróć' }: { onPress: () => void; label?: string }) {
  return <CircleButton icon={ArrowLeft} accessibilityLabel={label} onPress={onPress} variant="ghost" size={sizes.circle} />;
}

/* ---------------------------------- Pill ---------------------------------- */

export type PillProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: LucideIcon;
  count?: number;
  tone?: 'default' | 'accent' | 'outline';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  fullWidth?: boolean;
};

export function Pill({ label, selected, onPress, icon: Icon, count, tone = 'default', size = 'md', disabled, style, testID, fullWidth }: PillProps) {
  const accentTone = tone === 'accent' || tone === 'outline';
  const height = size === 'sm' ? 34 : size === 'lg' ? 52 : 40;
  const bg = selected ? (accentTone ? colors.accent : colors.white) : colors.surface;
  const fg = selected ? (accentTone ? colors.white : colors.black) : accentTone ? colors.accentText : colors.text;
  const border = selected ? (accentTone ? colors.accent : colors.white) : accentTone ? colors.accent : colors.stroke;
  const fontSize = size === 'sm' ? 13 : size === 'lg' ? 16 : 14;
  const content = (
    <>
      {Icon ? <Icon size={size === 'sm' ? 15 : 17} color={fg} strokeWidth={2} /> : null}
      <AppText variant="callout" weight="semibold" color={fg} numberOfLines={1} style={{ fontSize, lineHeight: fontSize + 5 }}>
        {label}
      </AppText>
      {count !== undefined ? (
        <View style={[styles.count, { backgroundColor: selected ? 'rgba(0,0,0,0.12)' : colors.stroke }]}>
          <AppText variant="mono" color={fg} style={{ fontSize: 11, lineHeight: 14, fontFamily: 'JetBrainsMono_500Medium' }}>
            {count}
          </AppText>
        </View>
      ) : null}
    </>
  );
  const base = [
    styles.pill,
    { height, paddingHorizontal: size === 'sm' ? 12 : 16, backgroundColor: bg, borderColor: border, opacity: disabled ? 0.45 : 1 },
    fullWidth ? styles.fullWidth : null,
    style,
  ];
  if (!onPress) return <View style={base}>{content}</View>;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        if (disabled) return;
        haptic('select');
        onPress();
      }}
      style={({ pressed }) => [...base, pressed ? { opacity: 0.8 } : null]}
    >
      {content}
    </Pressable>
  );
}

/* ---------------------------------- Chip ---------------------------------- */

export function Chip({ label, color = colors.textMuted, icon: Icon, style }: { label: string; color?: string; icon?: LucideIcon; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.chip, style]}>
      {Icon ? <Icon size={12} color={color} strokeWidth={2} /> : null}
      <AppText variant="mono" color={color} uppercase style={{ fontSize: 11, lineHeight: 14, letterSpacing: 0.6 }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    flexShrink: 0,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  fullWidth: { alignSelf: 'stretch' },
  count: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.chip,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignSelf: 'flex-start',
  },
});
