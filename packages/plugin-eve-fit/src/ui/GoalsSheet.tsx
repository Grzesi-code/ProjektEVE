/** Daily goals sheet: kcal + macros target set by the user in the Fit profile. */
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { AppText, Pill, Sheet, colors, space } from '@eve/ui';
import type { FitGoals } from '../domain/types';
import { DEFAULT_GOALS } from '../domain/types';

function GoalField({ label, value, onChange, unit }: { label: string; value: number; onChange: (value: number) => void; unit: string }) {
  return (
    <View style={styles.field}>
      <AppText variant="caption" color={colors.textFaint} uppercase>
        {label} ({unit})
      </AppText>
      <TextInput
        value={value === 0 ? '' : String(Math.round(value))}
        onChangeText={(text) => {
          const parsed = Number.parseInt(text.replace(/[^0-9]/g, ''), 10);
          onChange(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
        }}
        keyboardType="number-pad"
        placeholder="0"
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        style={styles.input}
        accessibilityLabel={label}
      />
    </View>
  );
}

export function GoalsSheet({
  visible,
  goals,
  onClose,
  onSave,
}: {
  visible: boolean;
  goals: FitGoals | null;
  onClose: () => void;
  onSave: (goals: FitGoals) => void;
}) {
  const [draft, setDraft] = useState<FitGoals>(goals ?? DEFAULT_GOALS);
  useEffect(() => {
    if (visible) setDraft(goals ?? DEFAULT_GOALS);
  }, [visible, goals]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Cele dnia" subtitle="bilans Fit liczy się do tych wartości">
      <View style={styles.grid}>
        <GoalField label="Kalorie" unit="kcal" value={draft.kcal} onChange={(kcal) => setDraft((prev) => ({ ...prev, kcal }))} />
        <GoalField label="Białko" unit="g" value={draft.protein} onChange={(protein) => setDraft((prev) => ({ ...prev, protein }))} />
        <GoalField label="Tłuszcze" unit="g" value={draft.fat} onChange={(fat) => setDraft((prev) => ({ ...prev, fat }))} />
        <GoalField label="Węgle" unit="g" value={draft.carbs} onChange={(carbs) => setDraft((prev) => ({ ...prev, carbs }))} />
      </View>
      <Pill
        label="Zapisz cele"
        tone="accent"
        selected
        fullWidth
        disabled={draft.kcal <= 0}
        onPress={() => onSave(draft)}
        style={{ marginTop: space.lg }}
      />
      <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
       Cele są ustawiane ręcznie w profilu Fit — EVE ich nie zmienia na własną rękę.
      </AppText>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space.md },
  field: { gap: 4 },
  input: {
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: 14,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
});