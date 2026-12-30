import * as Haptics from 'expo-haptics';

export type HapticKind = 'light' | 'select' | 'success' | 'warn' | 'medium';

/** Fire-and-forget haptics; silently ignored on devices without a vibrator. */
export function haptic(kind: HapticKind = 'light'): void {
  try {
    switch (kind) {
      case 'select':
        void Haptics.selectionAsync();
        break;
      case 'success':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      case 'warn':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break;
      case 'medium':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      default:
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // haptics are optional
  }
}
