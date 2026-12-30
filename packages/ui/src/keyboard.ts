import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Height of the on-screen keyboard (in dp) that actually overlaps the app window.
 *
 * React Native's KeyboardAvoidingView positions itself from `endCoordinates.screenY`,
 * which on Android 15/16 edge-to-edge can be the bottom of the display even while the
 * IME is open (the window itself is no longer resized), so it lifts nothing.
 * `endCoordinates.height` is still the real overlap above the system bars and is what
 * we use here.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      const next = Math.round(event.endCoordinates.height);
      setHeight((prev) => (prev === next ? prev : next));
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setHeight((prev) => (prev === 0 ? prev : 0));
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  return height;
}
