import { Pressable, StyleSheet, View } from 'react-native';
import { colors } from '../tokens';
import { haptic } from '../haptics';

export type ToggleProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
  disabled?: boolean;
};

/** Nothing-style switch: red track when on, white thumb. */
export function Toggle({ value, onValueChange, accessibilityLabel, disabled }: ToggleProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => {
        haptic('select');
        onValueChange(!value);
      }}
      hitSlop={8}
      style={[styles.track, { backgroundColor: value ? colors.accent : colors.strokeStrong, opacity: disabled ? 0.5 : 1 }]}
    >
      <View style={[styles.thumb, { transform: [{ translateX: value ? 20 : 0 }], backgroundColor: value ? colors.white : colors.textMuted }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: 52, height: 32, borderRadius: 16, padding: 3, justifyContent: 'center' },
  thumb: { width: 26, height: 26, borderRadius: 13 },
});
