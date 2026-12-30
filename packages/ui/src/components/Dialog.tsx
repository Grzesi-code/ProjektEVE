import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { CircleHelp, Info, Trash2 } from 'lucide-react-native';
import { colors, radius, space } from '../tokens';
import { AppText } from './AppText';
import { Pill } from './Buttons';

export type ConfirmDialogIcon = 'trash' | 'question' | 'info';

export type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message?: string;
  /** primary button label (default: „OK”) */
  confirmLabel?: string;
  /** secondary button label; pass `null` to hide it (info dialogs) */
  cancelLabel?: string | null;
  /** red destructive style for the primary action */
  destructive?: boolean;
  icon?: ConfirmDialogIcon;
  onCancel: () => void;
  onConfirm: () => void;
  testID?: string;
};

/**
 * EVE's own confirmation dialog, shown instead of Android's native Alert (which uses the
 * Material teal accent and a grey sheet). Pure black card, circle icon, pill buttons.
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'OK',
  cancelLabel = 'Anuluj',
  destructive,
  icon,
  onCancel,
  onConfirm,
  testID,
}: ConfirmDialogProps) {
  const kind = icon ?? (destructive ? 'trash' : 'question');
  const Icon = kind === 'trash' ? Trash2 : kind === 'info' ? Info : CircleHelp;
  const accent = destructive || kind === 'trash' ? colors.accentText : colors.text;
  const iconStyle =
    kind === 'trash'
      ? { backgroundColor: colors.accentSoft, borderColor: colors.accent }
      : kind === 'info'
        ? { backgroundColor: colors.surfaceRaised, borderColor: colors.strokeStrong }
        : { backgroundColor: colors.surfaceRaised, borderColor: colors.strokeStrong };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root} accessibilityViewIsModal>
        <Pressable style={styles.backdrop} onPress={onCancel} accessibilityRole="button" accessibilityLabel="Zamknij okno" />
        <View testID={testID} style={styles.card}>
          <View style={[styles.iconWrap, iconStyle]}>
            <Icon size={21} color={accent} strokeWidth={1.9} />
          </View>
          <AppText variant="title" style={{ marginTop: space.lg }}>
            {title}
          </AppText>
          {message ? (
            <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }}>
              {message}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            {cancelLabel !== null ? <Pill label={cancelLabel} size="lg" onPress={onCancel} style={styles.action} /> : null}
            <Pill
              label={confirmLabel}
              size="lg"
              selected
              tone={destructive || kind === 'trash' ? 'accent' : 'default'}
              onPress={onConfirm}
              style={styles.action}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxl },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.82)' },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surfaceRaised,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.strokeStrong,
    padding: space.xl,
    elevation: 16,
  },
  iconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xl },
  action: { flex: 1 },
});
