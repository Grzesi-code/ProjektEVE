/**
 * Body profile and energy calculator: sex, age, height, weight, activity and
 * goal -> BMI with category, healthy weight range, BMR (Mifflin-St Jeor), TDEE,
 * daily calorie target with macro split and a saved weight history. Saving the
 * profile can also update the daily Fit goals used by the journal and meal plan.
 */
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppText, BackButton, Card, Divider, Header, Pill, Screen, SectionLabel, colors, radius, space } from '@eve/ui';
import {
  ACTIVITY_LABELS,
  BMI_CATEGORY_LABELS,
  BODY_GOAL_LABELS,
  DEFAULT_BODY_PROFILE,
  SEX_LABELS,
  calculateBody,
  isValidBodyProfile,
  upsertWeightEntry,
  weightChange,
  type ActivityLevel,
  type BiologicalSex,
  type BodyGoal,
  type BodyProfile,
  type WeightEntry,
} from '../domain/body';
import { formatKcal } from './bits';

export function BodyView({
  profile,
  weightLog,
  todayKey,
  onBack,
  onSave,
}: {
  profile: BodyProfile | null;
  weightLog: WeightEntry[];
  todayKey: string;
  onBack: () => void;
  onSave: (profile: BodyProfile, log: WeightEntry[]) => Promise<void>;
}) {
  const [draft, setDraft] = useState<BodyProfile>(() => profile ?? { ...DEFAULT_BODY_PROFILE });
  const [log, setLog] = useState<WeightEntry[]>(() => weightLog);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const valid = isValidBodyProfile(draft);
  const calc = useMemo(() => (valid ? calculateBody(draft) : null), [draft, valid]);
  const change = useMemo(() => weightChange(log), [log]);
  const last30 = useMemo(() => weightChange(log, 30), [log]);

  const patch = (next: Partial<BodyProfile>) => {
    setError(null);
    setDraft((prev) => ({ ...prev, ...next }));
  };

  const save = async () => {
    if (!valid || !calc) {
      setError('Sprawdź zakresy: wiek 18–100 lat, wzrost 100–250 cm, masa 30–300 kg.');
      return;
    }
    const now = Date.now();
    const nextLog = upsertWeightEntry(log, {
      id: `w-${todayKey}-${now.toString(36)}`,
      day: todayKey,
      weightKg: draft.weightKg,
      createdAt: now,
    });
    setSaving(true);
    setError(null);
    try {
      await onSave(draft, nextLog);
      setLog(nextLog);
    } catch {
      setError('Nie udało się zapisać profilu. Spróbuj ponownie.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen bottomInset tabBarInset>
      <Header
        title="Profil ciała"
        subtitle="BMI, BMR, TDEE i cel kaloryczny"
        left={<BackButton onPress={onBack} />}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Card style={styles.card}>
          <SectionLabel>Płeć</SectionLabel>
          <View style={styles.options}>
            {(Object.keys(SEX_LABELS) as BiologicalSex[]).map((sex) => (
              <Pill key={sex} label={SEX_LABELS[sex]} selected={draft.sex === sex} onPress={() => patch({ sex })} />
            ))}
          </View>
          <View style={styles.grid}>
            <NumberField label="Wiek" unit="lata" value={draft.age} onChange={(age) => patch({ age })} />
            <NumberField label="Wzrost" unit="cm" value={draft.heightCm} onChange={(heightCm) => patch({ heightCm })} />
            <NumberField label="Masa" unit="kg" value={draft.weightKg} onChange={(weightKg) => patch({ weightKg })} decimal />
          </View>
        </Card>

        <Card style={styles.card}>
          <SectionLabel>Aktywność w ciągu tygodnia</SectionLabel>
          <View style={styles.options}>
            {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((activity) => (
              <Pill
                key={activity}
                label={ACTIVITY_LABELS[activity]}
                selected={draft.activity === activity}
                onPress={() => patch({ activity })}
              />
            ))}
          </View>
          <SectionLabel>Cel</SectionLabel>
          <View style={styles.options}>
            {(Object.keys(BODY_GOAL_LABELS) as BodyGoal[]).map((goal) => (
              <Pill
                key={goal}
                label={BODY_GOAL_LABELS[goal]}
                selected={draft.goal === goal}
                onPress={() => patch({ goal })}
              />
            ))}
          </View>
        </Card>

        {calc ? (
          <Card style={styles.card}>
            <View style={styles.resultHead}>
              <View>
                <AppText variant="label" color={colors.textFaint} uppercase>
                  BMI
                </AppText>
                <AppText variant="display" style={{ fontSize: 30, lineHeight: 36 }}>
                  {calc.bmi.toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                </AppText>
                <AppText variant="callout" color={colors.textMuted}>
                  {BMI_CATEGORY_LABELS[calc.bmiCategory]}
                </AppText>
              </View>
              <View style={styles.resultRight}>
                <AppText variant="label" color={colors.textFaint} uppercase>
                  Prawidłowa masa
                </AppText>
                <AppText variant="callout" weight="medium">
                  {calc.healthyWeightMinKg.toLocaleString('pl-PL')}–{calc.healthyWeightMaxKg.toLocaleString('pl-PL')} kg
                </AppText>
              </View>
            </View>
            <Divider />
            <View style={styles.statRow}>
              <Stat label="BMR (podstawowa przemiana)" value={formatKcal(calc.bmr)} />
              <Stat label="TDEE (utrzymanie)" value={formatKcal(calc.tdee)} />
              <Stat
                label={`Cel: ${BODY_GOAL_LABELS[draft.goal]}`}
                value={formatKcal(calc.targetKcal)}
                hint={`${calc.deltaKcal >= 0 ? '+' : ''}${calc.deltaKcal} kcal/dzień · ok. ${Math.abs(calc.weeklyChangeKg).toLocaleString('pl-PL', { maximumFractionDigits: 2 })} kg/tydzień`}
              />
            </View>
            <Divider />
            <AppText variant="label" color={colors.textFaint} uppercase style={{ marginTop: space.md, marginBottom: space.sm }}>
              Proponowane makro
            </AppText>
            <View style={styles.macros}>
              <MacroChip label="Białko" value={`${calc.macros.protein} g`} />
              <MacroChip label="Tłuszcze" value={`${calc.macros.fat} g`} />
              <MacroChip label="Węgle" value={`${calc.macros.carbs} g`} />
            </View>
            <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.md }}>
              Woda: ok. {calc.waterMl.toLocaleString('pl-PL')} ml dziennie. Wzory: BMI (WHO), BMR Mifflin-St Jeor,
              TDEE z mnożnikiem aktywności. Wynik ma charakter informacyjny i nie zastępuje porady lekarza ani
              dietetyka.
            </AppText>
          </Card>
        ) : (
          <Card style={styles.card}>
            <AppText variant="callout" color={colors.accentText}>
              Uzupełnij poprawne wartości, aby zobaczyć wynik.
            </AppText>
          </Card>
        )}

        {log.length > 0 ? (
          <>
            <SectionLabel>Historia ważenia</SectionLabel>
            <Card style={styles.card}>
              {change ? (
                <AppText variant="callout" color={colors.textMuted} style={{ marginBottom: space.md }}>
                  Zmiana od pierwszego pomiaru: {change.deltaKg >= 0 ? '+' : ''}
                  {change.deltaKg.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} kg
                  {last30 ? ` · ostatnie 30 dni: ${last30.deltaKg >= 0 ? '+' : ''}${last30.deltaKg.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} kg` : ''}
                </AppText>
              ) : (
                <AppText variant="callout" color={colors.textMuted} style={{ marginBottom: space.md }}>
                  Zapisz kolejny pomiar w innym dniu, aby zobaczyć trend.
                </AppText>
              )}
              {[...log]
                .reverse()
                .slice(0, 8)
                .map((entry) => (
                  <View key={`${entry.day}-${entry.id}`} style={styles.logRow}>
                    <AppText variant="callout">{entry.day}</AppText>
                    <AppText variant="mono" color={colors.text} style={{ fontSize: 13, lineHeight: 18 }}>
                      {entry.weightKg.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} kg
                    </AppText>
                  </View>
                ))}
            </Card>
          </>
        ) : null}

        {error ? (
          <AppText variant="caption" color={colors.accentText} style={{ marginBottom: space.md }}>
            {error}
          </AppText>
        ) : null}

        <Pill
          label="Zapisz profil i ustaw cele dnia"
          tone="accent"
          selected
          fullWidth
          size="lg"
          disabled={!valid || saving}
          onPress={() => void save()}
        />
        <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.md }}>
          Zapis aktualizuje dzisiejsze ważenie i cele kcal/makro w dzienniku Fit. Cel kaloryczny jest liczony
          z profilem płci i nigdy nie schodzi poniżej 1200 kcal (kobiety) ani 1500 kcal (mężczyźni). Istniejący plan
          żywieniowy nie zmienia się automatycznie — użyj „Ułóż od nowa”, aby przeliczyć go na nowe cele.
        </AppText>
      </ScrollView>
    </Screen>
  );
}

function NumberField({
  label,
  unit,
  value,
  onChange,
  decimal,
}: {
  label: string;
  unit: string;
  value: number;
  onChange: (value: number) => void;
  decimal?: boolean;
}) {
  const [text, setText] = useState(() => String(value).replace('.', ','));
  return (
    <View style={styles.field}>
      <AppText variant="caption" color={colors.textFaint} uppercase>
        {label} ({unit})
      </AppText>
      <TextInput
        value={text}
        onChangeText={(next) => {
          const cleaned = decimal ? next.replace(/[^0-9,.]/g, '') : next.replace(/[^0-9]/g, '');
          setText(cleaned);
          const parsed = Number.parseFloat(cleaned.replace(',', '.'));
          onChange(Number.isFinite(parsed) ? parsed : 0);
        }}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        placeholder="0"
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.accent}
        cursorColor={colors.accent}
        style={styles.input}
        accessibilityLabel={`${label} w ${unit}`}
      />
    </View>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="caption" color={colors.textMuted}>
        {label}
      </AppText>
      <AppText variant="heading" style={{ marginTop: 2 }}>
        {value}
      </AppText>
      {hint ? (
        <AppText variant="caption" color={colors.textFaint} style={{ marginTop: 2 }}>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

function MacroChip({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.macroChip}>
      <AppText variant="caption" color={colors.textMuted} uppercase>
        {label}
      </AppText>
      <AppText variant="mono" color={colors.text} style={{ fontSize: 13, lineHeight: 18, marginTop: 2 }}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xl },
  card: { marginBottom: space.md },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  field: { flexGrow: 1, minWidth: 96, gap: 4 },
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
  resultHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: space.md, gap: space.md },
  resultRight: { alignItems: 'flex-end', flexShrink: 1 },
  statRow: { gap: space.md, marginTop: space.md },
  stat: { gap: 1 },
  macros: { flexDirection: 'row', gap: space.sm },
  macroChip: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.stroke,
    borderRadius: radius.cardSmall,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  logRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
});
