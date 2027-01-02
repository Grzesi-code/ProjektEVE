import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Animated, Modal, PanResponder, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { useKeyboardHeight } from '../keyboard';
import { colors, radius, space } from '../tokens';
import { haptic } from '../haptics';
import { AppText } from './AppText';
import { CircleButton } from './Buttons';

export type SheetProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** max height fraction of the screen */
  maxHeightRatio?: number;
  /**
   * Scroll the body when it is taller than the sheet. Sheets with their own list (model picker)
   * keep `false`; long forms need it, otherwise the action buttons fall off the screen.
   */
  scroll?: boolean;
  testID?: string;
};

/** Bottom sheet: raised surface, 28px top radius, grabber, title and close button. */
export function Sheet({ visible, onClose, title, subtitle, children, maxHeightRatio = 0.82, scroll = false, testID }: SheetProps) {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const translateY = useRef(new Animated.Value(0)).current;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (visible) translateY.setValue(0);
  }, [visible, translateY]);

  const drag = useMemo(() => {
    const springBack = () =>
      Animated.spring(translateY, { toValue: 0, speed: 18, bounciness: 4, useNativeDriver: true }).start();
    const dismiss = () => {
      haptic('light');
      Animated.timing(translateY, { toValue: 640, duration: 160, useNativeDriver: true }).start(() => {
        translateY.setValue(0);
        onCloseRef.current();
      });
    };
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_event, gesture) =>
        gesture.dy > 6 && gesture.dy > Math.abs(gesture.dx) * 1.4,
      onPanResponderMove: (_event, gesture) => {
        if (gesture.dy > 0) translateY.setValue(gesture.dy);
      },
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dy > 90 || (gesture.vy > 0.7 && gesture.dy > 30)) dismiss();
        else springBack();
      },
      onPanResponderTerminate: () => springBack(),
    });
    return { panHandlers: responder.panHandlers, springBack };
  }, [translateY]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {/* Android edge-to-edge does not resize the window for the IME, so lift the sheet with padding. */}
      <View style={[styles.root, { paddingBottom: keyboardHeight }]}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Zamknij arkusz" accessibilityRole="button" />
        <Animated.View
          testID={testID}
          style={[
            styles.sheet,
            {
              paddingBottom: Math.max(insets.bottom, 16),
              maxHeight: `${Math.round(maxHeightRatio * 100)}%` as `${number}%`,
              transform: [{ translateY }],
            },
          ]}
        >
          <View {...drag.panHandlers}>
            <View style={styles.grabber} />
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <AppText variant="title">{title}</AppText>
                {subtitle ? (
                  <AppText variant="mono" color={colors.textMuted} style={{ marginTop: 2 }} uppercase>
                    {subtitle}
                  </AppText>
                ) : null}
              </View>
              <CircleButton icon={X} accessibilityLabel="Zamknij" onPress={onClose} variant="ghost" size={40} iconSize={20} />
            </View>
          </View>
          {scroll ? (
            <ScrollView
              style={{ flexGrow: 0, flexShrink: 1 }}
              contentContainerStyle={{ paddingBottom: space.sm }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {children}
            </ScrollView>
          ) : (
            <View style={{ flexShrink: 1 }}>{children}</View>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.surfaceRaised,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.stroke,
    paddingHorizontal: space.screen,
    paddingTop: space.sm,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.strokeStrong, marginBottom: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
});
