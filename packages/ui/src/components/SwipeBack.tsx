import { useMemo, useRef } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { ReactNode } from 'react';
import { colors } from '../tokens';
import { haptic } from '../haptics';

export type SwipeBackOptions = {
  /** Gesture is ignored when false (e.g. while a sheet is open). */
  enabled?: boolean;
  /** Called when the swipe passes the release threshold. */
  onBack?: () => void;
};

/**
 * Rightward swipe-to-go-back gesture shared by every pushed screen.
 *
 * Works like the Android/iOS system back gesture: a drag that starts near the
 * left edge is claimed early, while a drag anywhere else must be clearly
 * horizontal and rightward. The screen follows the finger and springs back
 * when the gesture is cancelled; releasing past roughly a quarter of the
 * screen width (or with a quick flick) goes back.
 */
export function useSwipeBack({ enabled = true, onBack }: SwipeBackOptions) {
  const { width } = useWindowDimensions();
  const translateX = useRef(new Animated.Value(0)).current;
  const widthRef = useRef(width);
  widthRef.current = width;
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const busyRef = useRef(false);

  const springBack = useMemo(
    () => () => {
      Animated.spring(translateX, {
        toValue: 0,
        speed: 18,
        bounciness: 4,
        useNativeDriver: false,
      }).start();
    },
    [translateX],
  );

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_event, gesture) => {
          if (!enabledRef.current || busyRef.current) return false;
          if (gesture.dx <= 0) return false;
          const dy = Math.abs(gesture.dy);
          if (dy >= gesture.dx) return false;
          // Edge drags (system-style) respond almost immediately; drags that
          // start inside the content need a clearer horizontal intent so
          // vertical scrolling and taps stay untouched.
          const fromEdge = gesture.x0 <= 32;
          if (fromEdge) return gesture.dx > 8 && gesture.dx > dy * 1.2;
          return gesture.dx > 28 && gesture.dx > dy * 2.2;
        },
        onPanResponderGrant: () => {
          translateX.stopAnimation();
        },
        onPanResponderMove: (_event, gesture) => {
          if (gesture.dx <= 0) return;
          translateX.setValue(Math.min(widthRef.current, gesture.dx));
        },
        onPanResponderTerminationRequest: () => true,
        onPanResponderRelease: (_event, gesture) => {
          const w = widthRef.current;
          const passed = gesture.dx > Math.min(110, w * 0.26) || (gesture.vx > 0.35 && gesture.dx > 36);
          if (!passed || !onBackRef.current) {
            springBack();
            return;
          }
          busyRef.current = true;
          haptic('select');
          Animated.timing(translateX, {
            toValue: w,
            duration: 140,
            useNativeDriver: false,
          }).start(() => {
            translateX.setValue(0);
            busyRef.current = false;
            onBackRef.current?.();
          });
        },
        onPanResponderTerminate: () => springBack(),
      }),
    [springBack, translateX],
  );

  const animatedStyle = useMemo(
    () => ({
      transform: [{ translateX }],
      opacity: translateX.interpolate({
        inputRange: [0, Math.max(280, width)],
        outputRange: [1, 0.82],
        extrapolate: 'clamp' as const,
      }),
    }),
    [translateX, width],
  );

  return { panHandlers: responder.panHandlers, animatedStyle };
}

/** Animated container that follows a rightward swipe and calls `onBack`. */
export function SwipeBackView({
  children,
  enabled = true,
  onBack,
  style,
}: {
  children: ReactNode;
  enabled?: boolean;
  onBack?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { panHandlers, animatedStyle } = useSwipeBack({ enabled, onBack });
  return (
    <Animated.View style={[styles.root, style, animatedStyle]} {...panHandlers}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
