import { Text, type TextProps, type TextStyle } from 'react-native';
import { colors, typeScale, type TextVariant } from '../tokens';
import { useEveTheme } from '../theme';

export type AppTextProps = TextProps & {
  variant?: TextVariant;
  color?: string;
  weight?: 'regular' | 'medium' | 'semibold' | 'bold';
  center?: boolean;
  uppercase?: boolean;
};

const WEIGHTS: Record<NonNullable<AppTextProps['weight']>, string> = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
};

/** Themed Text: Inter / JetBrains Mono with the user's font scale. Use everywhere. */
export function AppText({ variant = 'body', color = colors.text, weight, center, uppercase, style, ...rest }: AppTextProps) {
  const { scale } = useEveTheme();
  const base = typeScale[variant];
  const isMono = variant === 'mono' || variant === 'code';
  const fontFamily = weight ? WEIGHTS[weight] : base.font;
  const fontSize = Math.round(base.size * scale * 10) / 10;
  const lineHeight = Math.round(base.lineHeight * scale);
  const textStyle: TextStyle = {
    color,
    fontFamily: isMono && weight ? (weight === 'semibold' || weight === 'bold' ? 'JetBrainsMono_500Medium' : base.font) : fontFamily,
    fontSize,
    lineHeight,
    letterSpacing: base.spacing,
    textAlign: center ? 'center' : undefined,
    textTransform: uppercase ? 'uppercase' : undefined,
  };
  return <Text {...rest} style={[textStyle, style]} />;
}
