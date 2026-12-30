import { useCallback, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as LocalAuthentication from 'expo-local-authentication';
import * as FileSystem from 'expo-file-system/legacy';
import {
  ArrowLeftRight,
  Brain,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Fingerprint,
  HardDrive,
  KeyRound,
  Palette,
  Play,
  RefreshCw,
  Shield,
  Sparkles,
  Square,
  Star,
  Trash2,
  Type,
  type LucideIcon,
} from 'lucide-react-native';
import {
  AppText,
  Card,
  Chip,
  colors,
  Divider,
  ListRow,
  Pill,
  radius,
  SectionLabel,
  Sheet,
  space,
  StatusDot,
  Toggle,
} from '@eve/ui';
import { PROVIDER_PRESETS } from '@eve/core';
import { describeError } from '@eve/opencode-adapter';
import type { FontScale } from '@eve/ui';
import { Field } from '@/components/Field';
import { ModelPickerSheet } from '@/components/ModelPickerSheet';
import { useConfirm } from '@/components/ConfirmProvider';
import { useApp } from '@/state/AppProvider';

const APP_VERSION = Constants.expoConfig?.version ?? '0.1.0';
const SOURCE_URL = 'https://github.com/Grzesi-code/ProjektEVE';

const FONT_OPTIONS: Array<{ id: FontScale; label: string }> = [
  { id: 'small', label: 'Mała' },
  { id: 'default', label: 'Domyślna' },
  { id: 'large', label: 'Duża' },
];

const KEY_PROVIDERS = PROVIDER_PRESETS.filter((p) => !p.local);

export default function SettingsScreen() {
  const router = useRouter();
  const confirm = useConfirm();
  const insets = useSafeAreaInsets();
  const {
    settings,
    updateSettings,
    engine,
    engineBusy,
    restartEngine,
    stopEngine,
    adapter,
    models,
    credentials,
    defaultModel,
    setModelKey,
    saveKey,
    removeCredential,
    refreshModels,
    refreshCredentials,
    showNotice,
    sessionsVersion,
    bumpSessions,
    memory,
    clearSessionMemory,
  } = useApp();

  const [modelSheet, setModelSheet] = useState(false);
  const [keysSheet, setKeysSheet] = useState(false);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [providerId, setProviderId] = useState('openai');
  const [keyValue, setKeyValue] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const configuredProviders = useMemo(() => new Set(credentials.map((c) => c.integrationID)), [credentials]);
  const engineRunning = engine.status === 'running';
  const engineStatusColor = engineRunning ? colors.ok : engine.status === 'error' ? colors.accent : engine.status === 'starting' || engineBusy ? colors.warn : colors.textFaint;
  const engineLine = engineRunning
    ? `OpenCode ${engine.version ?? ''} · 127.0.0.1:${engine.port}`.replace('  ', ' ')
    : engine.status === 'error'
      ? 'Silnik nie wystartował'
      : engineBusy || engine.status === 'starting'
        ? 'Uruchamiam silnik…'
        : 'Silnik zatrzymany';
  const runtimeLine = engineRunning
    ? `PID ${engine.pid ?? '—'}${engine.startedAt ? ` · od ${new Date(engine.startedAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}` : ''}`
    : engine.error ?? 'brak działającego procesu';

  const preset = KEY_PROVIDERS.find((p) => p.id === providerId) ?? KEY_PROVIDERS[0]!;
  const savedForPreset = credentials.find((c) => c.integrationID === preset.opencodeProvider);

  const onRefreshModels = async () => {
    if (modelsBusy) return;
    setModelsBusy(true);
    try {
      await refreshModels();
      await refreshCredentials();
      showNotice('Odświeżono listę providerów i modeli.');
    } finally {
      setModelsBusy(false);
    }
  };

  const onSaveKey = async () => {
    if (keyBusy) return;
    if (keyValue.trim().length < 8) {
      setKeyError('To nie wygląda na klucz API. Wklej pełny klucz providera.');
      return;
    }
    setKeyBusy(true);
    setKeyError(null);
    try {
      await saveKey(preset.opencodeProvider, keyValue);
      setKeyValue('');
      showNotice(`Zapisano klucz ${preset.name} lokalnie na telefonie.`);
    } catch (err) {
      setKeyError(describeError(err));
    } finally {
      setKeyBusy(false);
    }
  };

  const onRemoveKey = (credentialID: string, name: string) => {
    confirm({
      title: 'Usunąć klucz?',
      message: `Klucz ${name} zostanie usunięty z lokalnego silnika.`,
      confirmLabel: 'Usuń',
      destructive: true,
      onConfirm: () => {
        void removeCredential(credentialID)
          .then(() => showNotice(`Usunięto klucz ${name}.`))
          .catch((err) => showNotice(describeError(err)));
      },
    });
  };

  const onToggleBiometric = useCallback(
    async (next: boolean) => {
      if (!next) {
        updateSettings({ biometric: false });
        return;
      }
      try {
        const [hasHardware, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
        if (!hasHardware || !enrolled) {
          showNotice('Ten telefon nie ma skonfigurowanej biometrii. Najpierw dodaj odcisk palca lub twarz w ustawieniach Androida.');
          return;
        }
        const check = await LocalAuthentication.authenticateAsync({ promptMessage: 'Potwierdź, aby włączyć blokadę EVE' });
        if (!check.success) return;
        updateSettings({ biometric: true });
        showNotice('Blokada biometryczna włączona.');
      } catch {
        showNotice('Nie udało się sprawdzić biometrii.');
      }
    },
    [showNotice, updateSettings],
  );

  const onExport = async () => {
    if (!adapter || exportBusy) return;
    setExportBusy(true);
    try {
      const sessions = await adapter.listSessions();
      const payload = {
        exportedAt: new Date().toISOString(),
        app: 'EVE',
        version: APP_VERSION,
        conversations: [] as Array<Record<string, unknown>>,
      };
      for (const s of sessions) {
        const messages = await adapter.getMessages(s.id);
        payload.conversations.push({
          id: s.id,
          title: s.title,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
          favorite: s.favorite || Boolean(settings.localMeta[s.id]?.favorite),
          messages: messages.map((m) => ({
            id: m.id,
            role: m.role,
            createdAt: m.createdAt,
            status: m.status,
            model: m.model,
            parts: m.parts,
          })),
        });
      }
      const json = JSON.stringify(payload, null, 2);
      const filename = `eve-eksport-${new Date().toISOString().slice(0, 10)}.json`;
      const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!perm.granted) {
        showNotice('Nie wybrano folderu — eksport anulowany.');
        return;
      }
      const fileUri = await FileSystem.StorageAccessFramework.createFileAsync(perm.directoryUri, filename, 'application/json');
      await FileSystem.writeAsStringAsync(fileUri, json, { encoding: FileSystem.EncodingType.UTF8 });
      confirm({
        title: 'Wyeksportowano',
        message: `Zapisano ${payload.conversations.length} rozmów do pliku ${filename}.`,
        icon: 'info',
        cancelLabel: null,
        confirmLabel: 'Gotowe',
      });
    } catch (err) {
      showNotice(describeError(err));
    } finally {
      setExportBusy(false);
    }
  };

  const onDeleteAll = () => {
    if (!adapter || deleteBusy) return;
    confirm({
      title: 'Usunąć wszystkie rozmowy?',
      message: 'Wszystkie rozmowy i ich historia zostaną trwale usunięte z silnika na telefonie. Klucze providerów i pamięć długotrwała zostaną zachowane.',
      confirmLabel: 'Usuń wszystko',
      destructive: true,
      onConfirm: () => {
        setDeleteBusy(true);
        void (async () => {
          try {
            const sessions = await adapter.listSessions();
            for (const s of sessions) await adapter.deleteSession(s.id);
            const clearedMeta: typeof settings.localMeta = {};
            for (const s of sessions) clearedMeta[s.id] = { favorite: false, customTitle: '' };
            updateSettings({ localMeta: { ...settings.localMeta, ...clearedMeta } });
            clearSessionMemory();
            bumpSessions();
            showNotice(`Usunięto ${sessions.length} rozmów.`);
          } catch (err) {
            showNotice(describeError(err));
          } finally {
            setDeleteBusy(false);
          }
        })();
      },
    });
  };

  const favoritesCount = Object.values(settings.localMeta).filter((m) => m?.favorite).length;

  return (
    <View style={[styles.root, { paddingTop: insets.top + space.sm }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 140 + Math.max(insets.bottom, 12) }]} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <AppText variant="display" style={{ letterSpacing: -0.5 }}>
              Ustawienia
            </AppText>
            <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.8, marginTop: 2 }}>
              Wszystko lokalnie · bez konta
            </AppText>
          </View>
        </View>

        {/* SILNIK */}
        <SectionLabel>SILNIK</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Cpu}
            title={engineLine}
            subtitle={runtimeLine}
            right={<StatusDot color={engineStatusColor} size={10} />}
            showChevron={false}
          />
          <Divider inset={16} />
          <ListRow
            icon={RefreshCw}
            title="Uruchom ponownie"
            subtitle="restart lokalnego silnika OpenCode"
            onPress={() => void restartEngine()}
            disabled={engineBusy}
          />
          <Divider inset={16} />
          <ListRow
            icon={Square}
            title="Zatrzymaj silnik"
            subtitle="rozmowy nie będą dostępne do następnego startu"
            tone="danger"
            onPress={() => {
              confirm({
                title: 'Zatrzymać silnik?',
                message: 'EVE przestanie odpowiadać, dopóki silnik nie zostanie uruchomiony ponownie.',
                confirmLabel: 'Zatrzymaj',
                destructive: true,
                icon: 'question',
                onConfirm: () => void stopEngine(),
              });
            }}
            disabled={engineBusy || (!engineRunning && engine.status !== 'error')}
          />
        </Card>

        {/* MODEL */}
        <SectionLabel>MODEL</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Sparkles}
            title="Domyślny model"
            subtitle={defaultModel ? `${defaultModel.providerName}${defaultModel.free ? ' · darmowy' : ''}` : 'nie wybrano'}
            value={defaultModel?.name ?? 'Wybierz'}
            onPress={() => setModelSheet(true)}
            disabled={!adapter}
          />
          <Divider inset={16} />
          <ListRow
            icon={KeyRound}
            title="Klucze providerów"
            subtitle={credentials.length === 0 ? 'brak zapisanych kluczy (darmowy model działa bez klucza)' : `zapisane lokalnie: ${credentials.length}`}
            onPress={() => {
              setKeyError(null);
              setKeysSheet(true);
            }}
            disabled={!adapter}
          />
          <Divider inset={16} />
          <ListRow
            icon={RefreshCw}
            title="Providerzy i modele"
            subtitle={`${models.length} modeli · odśwież listę z silnika`}
            onPress={() => void onRefreshModels()}
            disabled={modelsBusy || !adapter}
          />
        </Card>

        {/* ROZMOWY */}
        <SectionLabel>ROZMOWY</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Download}
            title={exportBusy ? 'Eksportuję…' : 'Eksportuj rozmowy'}
            subtitle="zapisz wszystkie rozmowy jako plik JSON"
            onPress={() => void onExport()}
            disabled={exportBusy || !adapter}
          />
          <Divider inset={16} />
          <ListRow
            icon={Trash2}
            title={deleteBusy ? 'Usuwam…' : 'Usuń wszystkie rozmowy'}
            subtitle="tego nie można cofnąć"
            tone="danger"
            onPress={onDeleteAll}
            disabled={deleteBusy || !adapter}
          />
          <Divider inset={16} />
          <ListRow
            icon={Star}
            title="Ulubione"
            subtitle="rozmowy oznaczone gwiazdką"
            value={`${favoritesCount}`}
            showChevron={false}
          />
        </Card>

        {/* PAMIĘĆ I PERSONA */}
        <SectionLabel>PAMIĘĆ I PERSONA</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Brain}
            title="Pamięć i persona"
            subtitle={`${memory.facts.length} faktów · ${Object.values(memory.sessions).filter((s) => s.summary?.trim()).length} streszczeń · profil, AGENTS.md i MEMORY.md`}
            value={memory.settings.enabled ? 'Włączona' : 'Wyłączona'}
            onPress={() => router.push('/memory')}
          />
        </Card>

        {/* DANE URZĄDZENIA */}
        <SectionLabel>DANE URZĄDZENIA</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={HardDrive}
            title="Dane i pamięć"
            subtitle="ile EVE zajmuje: silnik, cache, modele, historia czatów, klucze — podgląd i czyszczenie"
            value="Podgląd"
            onPress={() => router.push('/storage')}
          />
        </Card>

        {/* WYGLĄD I DOSTĘP */}
        <SectionLabel>WYGLĄD I DOSTĘP</SectionLabel>
        <Card padded={false}>
          <View style={styles.pillRow}>
            <View style={styles.pillRowHead}>
              <Type size={20} color={colors.text} strokeWidth={1.9} />
              <View style={{ flex: 1 }}>
                <AppText variant="body" weight="medium">
                  Rozmiar czcionki
                </AppText>
                <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 12, lineHeight: 17, marginTop: 2 }}>
                  dotyczy całej aplikacji
                </AppText>
              </View>
            </View>
            <View style={styles.fontPills}>
              {FONT_OPTIONS.map((opt) => (
                <Pill
                  key={opt.id}
                  label={opt.label}
                  size="sm"
                  selected={settings.fontScale === opt.id}
                  onPress={() => updateSettings({ fontScale: opt.id })}
                />
              ))}
            </View>
          </View>
          <Divider inset={16} />
          <ListRow icon={Fingerprint} title="Blokada biometryczna" subtitle="wymagaj odcisku palca lub twarzy przy wejściu" right={<Toggle value={settings.biometric} onValueChange={(v) => void onToggleBiometric(v)} accessibilityLabel="Blokada biometryczna" />} />
          <Divider inset={16} />
          <ListRow
            icon={ArrowLeftRight}
            title="Gest cofania"
            subtitle="przesuń w poprzek, aby wrócić do czatów"
            right={
              <Toggle
                value={settings.swipeBack !== false}
                onValueChange={(v) => updateSettings({ swipeBack: v })}
                accessibilityLabel="Gest cofania"
              />
            }
          />
        </Card>

        {/* O APLIKACJI */}
        <SectionLabel>O APLIKACJI</SectionLabel>
        <Card padded={false}>
          <View style={styles.aboutHead}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <AppText variant="title">EVE</AppText>
              <Chip label={`v${APP_VERSION}`} color={colors.accentText} />
            </View>
            <AppText variant="callout" color={colors.textMuted} style={{ marginTop: space.xs }}>
              Twój asystent. Twój telefon. Otwarty kod na licencji MIT.
            </AppText>
          </View>
          <Divider inset={16} />
          <ListRow icon={Shield} title="Polityka prywatności" subtitle="EVE nie zbiera niczego. Wszystko zostaje na telefonie." showChevron={false} />
          <Divider inset={16} />
          <ListRow icon={FileText} title="Licencja MIT" subtitle="Copyright (c) 2026 Grzesi-code" showChevron={false} />
          <Divider inset={16} />
          <ListRow
            icon={ExternalLink}
            title="Kod źródłowy"
            subtitle="github.com/Grzesi-code/ProjektEVE"
            onPress={() => void Linking.openURL(SOURCE_URL).catch(() => showNotice('Nie udało się otworzyć przeglądarki.'))}
          />
          <Divider inset={16} />
          <View style={styles.metaRow}>
            <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 12, lineHeight: 17 }}>
              SILNIK · {engine.version ? `OpenCode ${engine.version}` : 'OpenCode'}
            </AppText>
            <AppText variant="mono" color={colors.textMuted} style={{ fontSize: 12, lineHeight: 17 }}>
              APLIKACJA · {APP_VERSION}
            </AppText>
          </View>
        </Card>

        <AppText variant="mono" color={colors.textFaint} center uppercase style={{ marginTop: space.xxl, fontSize: 11, lineHeight: 15, letterSpacing: 0.7 }}>
          0 kont · 0 serwerów EVE · 0 telemetrii
        </AppText>
      </ScrollView>

      <ModelPickerSheet
        visible={modelSheet}
        onClose={() => setModelSheet(false)}
        title="Domyślny model"
        models={models}
        configuredProviders={configuredProviders}
        selectedKey={defaultModel?.key}
        onSelect={(m) => {
          setModelKey(m.key);
          showNotice(`Domyślny model: ${m.name}`);
        }}
        onRefresh={onRefreshModels}
        refreshing={modelsBusy}
      />

      <Sheet visible={keysSheet} onClose={() => setKeysSheet(false)} title="Klucze providerów" subtitle="zapisane tylko w silniku na telefonie">
        <ScrollView style={{ maxHeight: 260 }} showsVerticalScrollIndicator={false}>
          <View style={styles.keyProviders}>
            {KEY_PROVIDERS.map((p) => {
              const connected = configuredProviders.has(p.opencodeProvider);
              const selected = p.id === preset.id;
              return (
                <Pressable
                  key={p.id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setProviderId(p.id);
                    setKeyError(null);
                  }}
                  style={[styles.keyProvider, selected ? { borderColor: colors.white, backgroundColor: colors.surfaceRaised } : null]}
                >
                  <AppText variant="callout" weight="semibold" color={colors.text}>
                    {p.name}
                  </AppText>
                  {connected ? <StatusDot color={colors.ok} size={8} /> : null}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>

        <View style={{ marginTop: space.lg }}>
          <AppText variant="label" color={colors.textMuted} uppercase>
            {preset.keyLabel}
          </AppText>
          <Field
            containerStyle={{ marginTop: space.sm }}
            shape="box"
            value={keyValue}
            onChangeText={(t) => {
              setKeyValue(t);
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
          {savedForPreset ? (
            <View style={styles.savedRow}>
              <StatusDot color={colors.ok} size={8} />
              <AppText variant="mono" color={colors.textMuted} style={{ flex: 1, fontSize: 12, lineHeight: 17 }}>
                Klucz zapisany ({savedForPreset.label || savedForPreset.integrationID})
              </AppText>
              <Pressable accessibilityRole="button" onPress={() => { setKeysSheet(false); onRemoveKey(savedForPreset.id, preset.name); }} hitSlop={8}>
                <AppText variant="caption" color={colors.accentText}>
                  Usuń klucz
                </AppText>
              </Pressable>
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg, alignItems: 'center' }}>
            <Pressable
              accessibilityRole="button"
              disabled={keyBusy || keyValue.trim().length === 0}
              onPress={() => void onSaveKey()}
              style={[styles.saveBtn, { opacity: keyBusy || keyValue.trim().length === 0 ? 0.4 : 1 }]}
            >
              <AppText variant="body" weight="semibold" color={colors.black}>
                {keyBusy ? 'Zapisuję…' : 'Zapisz'}
              </AppText>
            </Pressable>
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(preset.helpUrl).catch(() => {})} style={styles.helpBtn}>
              <ExternalLink size={15} color={colors.accentText} strokeWidth={2} />
              <AppText variant="caption" color={colors.accentText}>
                Jak zdobyć klucz?
              </AppText>
            </Pressable>
          </View>
          <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.md }}>
            Darmowy model „Big Pickle” (OpenCode Zen) działa bez żadnego klucza. Klucz jest potrzebny tylko dla płatnych providerów.
          </AppText>
        </View>
        <View style={{ height: space.sm }} />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.screen },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, marginBottom: space.xs },
  pillRow: { paddingHorizontal: space.md, paddingVertical: space.md, gap: space.md },
  pillRowHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: 2 },
  fontPills: { flexDirection: 'row', gap: space.sm, paddingLeft: 52 },
  aboutHead: { paddingHorizontal: space.md, paddingVertical: space.lg },
  metaRow: { paddingHorizontal: space.md, paddingVertical: space.md, gap: 4 },
  keyProviders: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  keyProvider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
  saveBtn: { height: 50, paddingHorizontal: 28, borderRadius: radius.pill, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  helpBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: 12 },
});
