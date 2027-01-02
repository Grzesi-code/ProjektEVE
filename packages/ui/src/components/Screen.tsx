import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, sizes, space } from '../tokens';
import { AppText } from './AppText';
import { DotMatrix } from './DotMatrix';
import { Pill } from './Buttons';
import { SwipeBackView } from './SwipeBack';
import type { LucideIcon } from 'lucide-react-native';

/** Full-screen black canvas with safe-area aware padding (top optional). */
export function Screen({
  children,
  scroll = false,
  padded = true,
  topInset = true,
  bottomInset = false,
  tabBarInset = false,
  style,
  contentStyle,
  footer,
  onSwipeBack,
  swipeBackEnabled = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  topInset?: boolean;
  bottomInset?: boolean;
  /** Add extra bottom padding for the floating tab bar (height 46 + small gap) */
  tabBarInset?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  /** fixed element pinned to the bottom (outside the scroll view) */
  footer?: ReactNode;
  /** Called when the user swipes right to go back (pushed screens). */
  onSwipeBack?: () => void;
  swipeBackEnabled?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const paddingTop = topInset ? insets.top : 0;
  const systemBottom = bottomInset ? insets.bottom : 0;
  // Tab bar height (46) + small gap (8) = 54; added on top of system inset
  const tabBarExtra = tabBarInset ? 54 : 0;
  const paddingBottom = systemBottom + tabBarExtra;
  const inner = [padded ? { paddingHorizontal: layout.screenPadding } : null, contentStyle];
  const content = (
    <View style={[styles.root, { paddingTop, paddingBottom }, style]}>
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[{ paddingBottom: space.xxxl }, ...(Array.isArray(inner) ? inner : [inner])]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
      {footer}
    </View>
  );
  if (!onSwipeBack) return content;
  return (
    <SwipeBackView enabled={swipeBackEnabled} onBack={onSwipeBack}>
      {content}
    </SwipeBackView>
  );
}

/** Screen header: title + mono subtitle, optional right node. */
export function Header({
  title,
  subtitle,
  right,
  left,
  style,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  left?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.header, style]}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="title" numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="mono" color={colors.textMuted} numberOfLines={1} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.6 }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** Group label above a card (mono, uppercase, faint). */
export function SectionLabel({ children, style }: { children: string; style?: StyleProp<ViewStyle> }) {
  return (
    <AppText variant="label" color={colors.textFaint} uppercase style={[{ marginBottom: space.sm, marginTop: space.xl, marginLeft: 4 }, style as never]}>
      {children}
    </AppText>
  );
}

/** Empty state with the dot-matrix signature. */
export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
  columns = 7,
  rows = 5,
}: {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: LucideIcon;
  columns?: number;
  rows?: number;
}) {
  return (
    <View style={styles.empty}>
      <DotMatrix columns={columns} rows={rows} dim dotSize={6} gap={10} />
      <AppText variant="title" center style={{ marginTop: space.xxl }}>
        {title}
      </AppText>
      {description ? (
        <AppText variant="callout" color={colors.textMuted} center style={{ marginTop: space.sm, maxWidth: 300 }}>
          {description}
        </AppText>
      ) : null}
      {actionLabel && onAction ? <Pill label={actionLabel} icon={icon} onPress={onAction} size="lg" selected style={{ marginTop: space.xl }} /> : null}
    </View>
  );
}

/** Small status dot (green = running, red = error, grey = stopped). */
export function StatusDot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: sizes.header,
    paddingVertical: space.sm,
  },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.huge, paddingHorizontal: space.xl },
});
