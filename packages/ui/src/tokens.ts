/**
 * EVE design tokens — Nothing OS style (docs/UI.md).
 * Pure black canvas, white type, Nothing red only for action/state, dot-matrix accents.
 */
export const colors = {
  bg: '#000000',
  surface: '#111113',
  surfaceRaised: '#17171A',
  stroke: '#26262A',
  strokeStrong: '#3A3A40',
  text: '#FFFFFF',
  textMuted: '#A1A1AA',
  textFaint: '#6B6B73',
  accent: '#D71921',
  accentText: '#FF4D55',
  accentSoft: 'rgba(215,25,33,0.16)',
  ok: '#3DDC84',
  warn: '#FFB020',
  black: '#000000',
  white: '#FFFFFF',
  overlay: 'rgba(0,0,0,0.72)',
} as const;

export const radius = {
  card: 20,
  cardSmall: 14,
  sheet: 28,
  pill: 999,
  bubbleUser: 20,
  bubbleUserCorner: 6,
  chip: 10,
} as const;

export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
  screen: 20,
} as const;

export const sizes = {
  circle: 48,
  circleSmall: 40,
  circleTiny: 36,
  circleLarge: 56,
  touch: 48,
  composer: 56,
  row: 60,
  header: 56,
  tabBar: 64,
} as const;

export const motion = {
  fast: 120,
  base: 200,
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
} as const;

export type TextVariant =
  | 'display'
  | 'title'
  | 'heading'
  | 'body'
  | 'callout'
  | 'caption'
  | 'label'
  | 'mono'
  | 'code';

/** Base font metrics per variant (scaled at render time by the user's font size setting). */
export const typeScale: Record<TextVariant, { size: number; lineHeight: number; font: string; spacing?: number }> = {
  display: { size: 28, lineHeight: 34, font: fonts.bold },
  title: { size: 20, lineHeight: 26, font: fonts.semibold },
  heading: { size: 17, lineHeight: 24, font: fonts.semibold },
  body: { size: 16, lineHeight: 24, font: fonts.regular },
  callout: { size: 15, lineHeight: 22, font: fonts.regular },
  caption: { size: 13, lineHeight: 18, font: fonts.medium },
  label: { size: 11, lineHeight: 14, font: fonts.semibold, spacing: 0.9 },
  mono: { size: 13, lineHeight: 18, font: fonts.mono },
  code: { size: 13, lineHeight: 20, font: fonts.mono },
};

export const layout = {
  screenPadding: 20,
  listGap: 8,
  composerRadius: 28,
  fabSize: 56,
  fabMargin: 20,
  maxContentWidth: 720,
} as const;
