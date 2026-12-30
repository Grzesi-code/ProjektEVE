import type { ComponentRef, ReactNode } from 'react';
import { forwardRef } from 'react';
import { StyleSheet, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { Search } from 'lucide-react-native';
import { colors, fonts, radius, space } from '@eve/ui';

export type FieldProps = TextInputProps & {
  right?: ReactNode;
  left?: ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  /** pill = rounded search/filter field, box = card-like input for keys and code */
  shape?: 'pill' | 'box';
  invalid?: boolean;
};

/** Nothing-style text field: dark surface, thin stroke, white text. */
export const Field = forwardRef<ComponentRef<typeof TextInput>, FieldProps>(function Field({ right, left, containerStyle, shape = 'pill', invalid, style, multiline, ...rest }, ref) {
  return (
    <View style={[shape === 'pill' ? styles.pill : styles.box, invalid ? { borderColor: colors.accent } : null, multiline ? { alignItems: 'flex-start' } : null, containerStyle]}>
      {left}
      <TextInput
        ref={ref}
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        multiline={multiline}
        style={[styles.input, multiline ? styles.multiline : null, style]}
        {...rest}
      />
      {right}
    </View>
  );
});

export function SearchField(props: FieldProps) {
  return <Field left={<Search size={18} color={colors.textMuted} strokeWidth={2} />} placeholder="Szukaj…" autoCorrect={false} autoCapitalize="none" returnKeyType="search" {...props} />;
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 46,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 52,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 16,
    paddingVertical: 0,
    minWidth: 0,
  },
  multiline: { minHeight: 24, maxHeight: 132, textAlignVertical: 'top', paddingTop: 2 },
});
