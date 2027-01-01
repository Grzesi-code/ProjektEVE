import { useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Check,
  CloudOff,
  Cpu,
  ExternalLink,
  KeyRound,
  RefreshCw,
  Smartphone,
  UserX,
  type LucideIcon,
} from 'lucide-react-native';
import {
  AppText,
  Card,
  CircleButton,
  colors,
  DotMatrix,
  radius,
  space,
  StatusDot,
} from '@eve/ui';
import { PROVIDER_PRESETS, filterModels, formatPrice, sortModels, type ModelInfo } from '@eve/core';
import { Field, SearchField } from '@/components/Field';
import { useApp } from '@/state/AppProvider';

const STEPS = ['Powitanie', 'Silnik', 'Klucz', 'Model', 'Gotowe'] as const;
type Step = 0 | 1 | 2 | 3 | 4;

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    engine,
    engineBusy,
    startEngine,
    models,
    credentials,
    defaultModel,
    setModelKey,
    saveKey,
    removeCredential,
    refreshModels,
    updateSettings,
    providerNames,
    showNotice,
  } = useApp();

  const [step, setStep] = useState<Step>(0);
  const [providerId, setProviderId] = useState<string>('opencode');
  const [key, setKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [chosenKey, setChosenKey] = useState<string | undefined>(undefined);

  const preset = PROVIDER_PRESETS.find((p) => p.id === providerId);
  const sorted = useMemo(() => sortModels(models, new Set(credentials.map((c) => c.integrationID))), [models, credentials]);
  const filtered = useMemo(() => filterModels(sorted, undefined, query), [sorted, query]);
  const selectedKey = chosenKey ?? defaultModel?.key;
  const selectedModel: ModelInfo | undefined = models.find((m) => m.key === selectedKey) ?? defaultModel;
  const engineRunning = engine.status === 'running';
  const opencodeCred = credentials.find((c) => c.integrationID === 'opencode');

  const goNext = () => setStep((s) => (Math.min(4, s + 1) as Step));
  const goBack = () => setStep((s) => (Math.max(0, s - 1) as Step));

  const finish = () => {
    updateSettings({ onboarded: true, ...(selectedModel ? { modelKey: selectedModel.key } : {}) });
    router.replace('/(tabs)');
  };

  const onSaveKey = async () => {
    if (!preset || preset.local || key.trim().length === 0) {
      // Empty key is allowed: free models (e.g. Big Pickle) work without one.
      goNext();
      return;
    }
    if (key.trim().length < 8) {
      setKeyError('To nie wygląda na klucz API. Wklej pełny klucz providera albo zostaw pole puste.');
      return;
    }
    setSaving(true);
    setKeyError(null);
    try {
      await saveKey(preset.opencodeProvider, key);
      setKey('');
      showNotice(`Zapisano klucz ${preset.name} lokalnie na telefonie.`);
      goNext();
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Nie udało się zapisać klucza.');
    } finally {
      setSaving(false);
    }
  };

  const enginePending = engineBusy || engine.status === 'starting';
  // TEMP-TEST-BYPASS (x86_64 emulator bez binarki silnika) — REVERT PRZED COMMITEM:
  const canContinue =
    step === 0 ? true : step === 1 ? engineRunning || !enginePending : step === 2 ? true : step === 3 ? Boolean(selectedModel) || models.length === 0 : true;
  const primaryLabel =
    step === 0
      ? 'Zaczynamy'
      : step === 1
        ? engineRunning
          ? 'Dalej'
          : enginePending
            ? 'Uruchamiam silnik…'
            : engine.status === 'error'
              ? 'Spróbuj ponownie'
              : 'Uruchom silnik'
        : step === 2
          ? !preset || preset.local || key.trim().length === 0
            ? 'Dalej bez klucza'
            : 'Zapisz klucz i dalej'
          : step === 3
            ? 'Dalej'
            : 'Otwórz rozmowy';

  const onPrimary = () => {
    if (step === 1 && !engineRunning) {
      // TEMP-TEST-BYPASS (x86_64 emulator bez binarki silnika) — REVERT PRZED COMMITEM:
      if (engine.status === 'error') {
        goNext();
        return;
      }
      if (!enginePending) void startEngine();
      return;
    }
    if (step === 2) {
      void onSaveKey();
      return;
    }
    if (step === 3 && selectedModel) {
      setModelKey(selectedModel.key);
    }
    if (step === 4) {
      finish();
      return;
    }
    goNext();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top + 16, paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
      <View style={styles.topBar}>
        {step > 0 && step < 4 ? (
          <CircleButton icon={ArrowLeft} accessibilityLabel="Wstecz" onPress={goBack} variant="ghost" size={40} iconSize={20} />
        ) : (
          <View style={{ width: 40 }} />
        )}
        <View style={{ flex: 1, alignItems: 'center' }}>
          <DotMatrix columns={STEPS.length} rows={3} dotSize={5} gap={7} progress={(step + 1) as number} />
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {step === 0 ? (
          <View style={{ marginTop: space.xxl }}>
            <AppText variant="label" color={colors.accentText} uppercase>
              {STEPS[step]}
            </AppText>
            <AppText variant="display" style={{ fontSize: 56, lineHeight: 60, marginTop: space.sm, letterSpacing: -1 }}>
              EVE
            </AppText>
            <AppText variant="mono" color={colors.textMuted} uppercase style={{ marginTop: space.sm, letterSpacing: 1.2 }}>
              Twój asystent. Twój telefon.
            </AppText>
            <AppText variant="body" color={colors.textMuted} style={{ marginTop: space.lg }}>
              Codzienny asystent AI, który działa lokalnie na Twoim telefonie. Bez konta, bez chmury EVE, bez subskrypcji.
            </AppText>
            <View style={{ gap: space.sm, marginTop: space.xxl }}>
              <PrincipleCard icon={UserX} title="Bez konta" text="Nie logujesz się nigdzie. Nie ma konta EVE." />
              <PrincipleCard icon={CloudOff} title="Bez chmury EVE" text="Żadnych serwerów EVE, telemetrii ani push relay." />
              <PrincipleCard icon={Smartphone} title="Działa lokalnie" text="Silnik OpenCode i rozmowy zostają na telefonie." />
            </View>
          </View>
        ) : null}

        {step === 1 ? (
          <View style={{ marginTop: space.lg }}>
            <AppText variant="label" color={colors.accentText} uppercase>
              {STEPS[step]}
            </AppText>
            <AppText variant="display" style={{ marginTop: space.sm }}>
              Silnik na telefonie
            </AppText>
            <AppText variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
              EVE uruchamia wbudowany OpenCode jako lokalny silnik na 127.0.0.1. Nic nie nasłuchuje na sieci.
            </AppText>
            <Card style={{ marginTop: space.xxl }} testID="engine-card">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={styles.engineIcon}>
                  <Cpu size={22} color={engineRunning ? colors.text : colors.textMuted} strokeWidth={1.9} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <StatusDot
                      color={
                        engineRunning ? colors.ok : engine.status === 'error' ? colors.accent : engineBusy || engine.status === 'starting' ? colors.warn : colors.textFaint
                      }
                      size={9}
                    />
                    <AppText variant="heading">
                      {engineRunning
                        ? 'Silnik działa'
                        : engine.status === 'error'
                          ? 'Silnik nie wystartował'
                          : engineBusy || engine.status === 'starting'
                            ? 'Uruchamiam silnik…'
                            : 'Silnik zatrzymany'}
                    </AppText>
                  </View>
                  <AppText variant="mono" color={colors.textMuted} style={{ marginTop: 2 }}>
                    {engineRunning
                      ? `OpenCode ${engine.version ?? ''} · 127.0.0.1:${engine.port}`
                      : engine.status === 'error'
                        ? 'Sprawdź ponownie lub uruchom silnik jeszcze raz.'
                        : 'Pierwszy start może potrwać kilka sekund.'}
                  </AppText>
                </View>
              </View>
              {engine.status === 'error' && engine.error ? (
                <AppText variant="callout" color={colors.accentText} style={{ marginTop: space.md }}>
                  {engine.error}
                </AppText>
              ) : null}
              {!engineRunning ? (
                <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
                  <CircleButton icon={RefreshCw} accessibilityLabel="Uruchom silnik ponownie" variant="default" size={44} onPress={() => void startEngine()} disabled={engineBusy} />
                  <AppText variant="caption" color={colors.textMuted} style={{ flex: 1, alignSelf: 'center' }}>
                    {engineBusy || engine.status === 'starting' ? 'Trwa uruchamianie…' : 'Dotknij, aby uruchomić silnik ponownie.'}
                  </AppText>
                </View>
              ) : (
                <View style={{ marginTop: space.lg, gap: space.xs }}>
                  <InfoRow label="ADRES" value={`http://127.0.0.1:${engine.port}`} />
                  <InfoRow label="DANE" value="prywatny katalog aplikacji" />
                  <InfoRow label="UPRAWNIENIA" value="tylko loopback (127.0.0.1)" />
                </View>
              )}
            </Card>
          </View>
        ) : null}

        {step === 2 ? (
          <View style={{ marginTop: space.lg }}>
            <AppText variant="label" color={colors.accentText} uppercase>
              {STEPS[step]}
            </AppText>
            <AppText variant="display" style={{ marginTop: space.sm }}>
              Twój klucz modelu
            </AppText>
            <AppText variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
              Klucz zostaje wyłącznie w lokalnym silniku na telefonie. EVE nigdy go nie loguje ani nie wysyła nigdzie poza wybranego providera.
            </AppText>

            <View style={styles.wrapPills}>
              {PROVIDER_PRESETS.map((p) => {
                const selected = p.id === providerId;
                const connected = p.local ? opencodeCred !== undefined : credentials.some((c) => c.integrationID === p.opencodeProvider);
                return (
                  <ProviderPill key={p.id} label={p.name} selected={selected} connected={connected} local={p.local} onPress={() => { setProviderId(p.id); setKeyError(null); }} />
                );
              })}
            </View>

            {preset && !preset.local ? (
              <Card style={{ marginTop: space.lg }}>
                <AppText variant="label" color={colors.textMuted} uppercase>
                  {preset.keyLabel}
                </AppText>
                <Field
                  containerStyle={{ marginTop: space.sm }}
                  shape="box"
                  value={key}
                  onChangeText={(t) => {
                    setKey(t);
                    setKeyError(null);
                  }}
                  placeholder={preset.keyPlaceholder}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{ fontFamily: 'JetBrainsMono_400Regular', fontSize: 14 }}
                  invalid={Boolean(keyError)}
                />
                {keyError ? (
                  <AppText variant="caption" color={colors.accentText} style={{ marginTop: space.sm }}>
                    {keyError}
                  </AppText>
                ) : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.md, gap: space.sm }}>
                  <Pressable
                    accessibilityRole="link"
                    onPress={() => void Linking.openURL(preset.helpUrl).catch(() => {})}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 }}
                  >
                    <ExternalLink size={15} color={colors.accentText} strokeWidth={2} />
                    <AppText variant="caption" color={colors.accentText}>
                      Jak zdobyć klucz?
                    </AppText>
                  </Pressable>
                  {opencodeCred && preset.opencodeProvider === 'opencode' ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        void removeCredential(opencodeCred.id).then(() => showNotice('Usunięto klucz z silnika.'));
                      }}
                      style={{ paddingVertical: 8 }}
                    >
                      <AppText variant="caption" color={colors.textMuted}>
                        Usuń zapisany klucz
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
                <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.xs }}>
                  Darmowy model „Big Pickle” (OpenCode Zen) działa od razu, bez klucza. Możesz też pominąć ten krok.
                </AppText>
              </Card>
            ) : (
              <Card style={{ marginTop: space.lg }}>
                <AppText variant="heading">Lokalny model (Ollama / llama.cpp)</AppText>
                <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }}>
                  Lokalny model nie wymaga klucza. Skonfiguruj go w OpenCode (provider lokalny) i wybierz go w następnym kroku.
                </AppText>
              </Card>
            )}
          </View>
        ) : null}

        {step === 3 ? (
          <View style={{ marginTop: space.lg }}>
            <AppText variant="label" color={colors.accentText} uppercase>
              {STEPS[step]}
            </AppText>
            <AppText variant="display" style={{ marginTop: space.sm }}>
              Wybierz model
            </AppText>
            <AppText variant="body" color={colors.textMuted} style={{ marginTop: space.sm }}>
              To domyślny model dla nowych rozmów. Zawsze możesz go zmienić w czacie.
            </AppText>
            <View style={{ marginTop: space.lg }}>
              <SearchField value={query} onChangeText={setQuery} placeholder="Szukaj modelu…" />
            </View>
            {filtered.length === 0 ? (
              <Card style={{ marginTop: space.lg }}>
                <AppText variant="heading">Brak modeli</AppText>
                <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.sm }}>
                  {models.length === 0
                    ? 'Lista modeli jeszcze się ładuje. Silnik uzupełnia katalog chwilę po starcie — odśwież listę albo poczekaj.'
                    : 'Żaden model nie pasuje do wyszukiwania.'}
                </AppText>
                {models.length === 0 && engineRunning ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void refreshModels()}
                    style={({ pressed }) => [
                      { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 8, marginTop: space.md, paddingVertical: 8 },
                      pressed ? { opacity: 0.7 } : null,
                    ]}
                  >
                    <RefreshCw size={15} color={colors.accentText} strokeWidth={2} />
                    <AppText variant="caption" color={colors.accentText}>
                      Odśwież listę modeli
                    </AppText>
                  </Pressable>
                ) : null}
              </Card>
            ) : (
              <Card padded={false} style={{ marginTop: space.md }}>
                {filtered.map((m, idx) => {
                  const active = m.key === selectedKey;
                  return (
                    <View key={m.key}>
                      {idx > 0 ? <View style={styles.sep} /> : null}
                      <Pressable
                        accessibilityRole="radio"
                        accessibilityState={{ selected: active }}
                        onPress={() => {
                          setChosenKey(m.key);
                          setModelKey(m.key);
                        }}
                        style={({ pressed }) => [styles.modelRow, pressed ? { backgroundColor: colors.surfaceRaised } : null]}
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <AppText variant="body" weight="medium" numberOfLines={1}>
                            {m.name}
                          </AppText>
                          <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ marginTop: 2, fontSize: 12 }}>
                            {m.providerName} · {m.free ? 'DARMOWY' : formatPrice(m) || m.key}
                          </AppText>
                        </View>
                        {active ? (
                          <View style={styles.check}>
                            <Check size={14} color={colors.white} strokeWidth={2.6} />
                          </View>
                        ) : (
                          <View style={styles.radio} />
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </Card>
            )}
          </View>
        ) : null}

        {step === 4 ? (
          <View style={{ marginTop: space.lg }}>
            <AppText variant="label" color={colors.accentText} uppercase>
              {STEPS[step]}
            </AppText>
            <AppText variant="display" style={{ marginTop: space.sm }}>
              Wszystko lokalnie.{'\n'}Na Twoim telefonie.
            </AppText>
            <Card style={{ marginTop: space.xl }}>
              <InfoRow label="MODEL" value={selectedModel ? selectedModel.name : 'nie wybrano'} />
              <View style={styles.sep} />
              <InfoRow label="PROVIDER" value={selectedModel ? selectedModel.providerName : '—'} />
              <View style={styles.sep} />
              <InfoRow label="SILNIK" value={engine.version ? `OpenCode ${engine.version}` : 'OpenCode'} />
              <View style={styles.sep} />
              <InfoRow label="ADRES" value={`127.0.0.1:${engine.port}`} />
              <View style={styles.sep} />
              <InfoRow label="DANE" value="tylko na tym telefonie" />
            </Card>
            <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.lg }}>
              Na zewnątrz wychodzą tylko zapytania do wybranego przez Ciebie providera modelu (albo nic, jeśli korzystasz z modelu lokalnego). EVE nie zbiera niczego.
            </AppText>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        {step === 2 ? (
          <Pressable accessibilityRole="button" onPress={goNext} style={{ paddingVertical: 10, alignSelf: 'center', marginBottom: space.sm }}>
            <AppText variant="caption" color={colors.textMuted}>
              Pomiń — wybiorę model bez klucza
            </AppText>
          </Pressable>
        ) : null}
        <Pressable
          testID="onboarding-primary"
          accessibilityRole="button"
          accessibilityState={{ disabled: !canContinue }}
          disabled={!canContinue}
          onPress={onPrimary}
          style={({ pressed }) => [styles.primary, { opacity: canContinue ? (pressed ? 0.85 : 1) : 0.35 }]}
        >
          <AppText variant="body" weight="semibold" color={colors.black}>
            {primaryLabel}
          </AppText>
        </Pressable>
        {step === 3 && models.length === 0 && engineRunning && credentials.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => setStep(2)} style={{ paddingVertical: 10, alignSelf: 'center' }}>
            <AppText variant="caption" color={colors.accentText}>
              Wróć do klucza
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function PrincipleCard({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }} padded>
      <View style={styles.principleIcon}>
        <Icon size={20} color={colors.text} strokeWidth={1.9} />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="heading">{title}</AppText>
        <AppText variant="callout" color={colors.textMuted} style={{ marginTop: 2 }}>
          {text}
        </AppText>
      </View>
    </Card>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.md, paddingVertical: 8 }}>
      <AppText variant="label" color={colors.textFaint} uppercase>
        {label}
      </AppText>
      <AppText variant="mono" color={colors.text} numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right', fontSize: 12 }}>
        {value}
      </AppText>
    </View>
  );
}

function ProviderPill({ label, selected, connected, local, onPress }: { label: string; selected: boolean; connected?: boolean; local?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.providerPill, selected ? styles.providerPillSelected : null, pressed ? { opacity: 0.8 } : null]}
    >
      <AppText variant="callout" weight="semibold" color={selected ? colors.black : colors.text} style={{ fontSize: 14, lineHeight: 19 }}>
        {label}
      </AppText>
      {connected ? <StatusDot color={selected ? colors.black : colors.ok} size={7} /> : null}
      {local ? <KeyRound size={13} color={selected ? colors.black : colors.textMuted} strokeWidth={2} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.screen },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  content: { paddingBottom: space.xxxl },
  footer: { paddingTop: space.md },
  primary: {
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  engineIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  principleIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.stroke,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wrapPills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xl },
  providerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 42,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  providerPillSelected: { backgroundColor: colors.white, borderColor: colors.white },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.stroke, marginLeft: 16 },
  modelRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12, minHeight: 60 },
  check: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.strokeStrong },
});
