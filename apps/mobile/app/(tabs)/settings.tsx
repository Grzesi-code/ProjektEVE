import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as LocalAuthentication from 'expo-local-authentication';
import {
  ArrowLeftRight,
  Bell,
  Blocks,
  Brain,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Fingerprint,
  Globe,
  HardDrive,
  KeyRound,
  MapPin,
  Palette,
  Play,
  RefreshCw,
  Search,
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
import {
  NIM_HELP_URL,
  NIM_KEY_PLACEHOLDER,
  NIM_MODELS,
  NIM_PROVIDER_NAME,
  PROVIDER_PRESETS,
  WEB_SEARCH_PROVIDERS,
  webSearchProvider,
  type WebSearchProviderID,
} from '@eve/core';
import { describeError } from '@eve/opencode-adapter';
import type { FontScale } from '@eve/ui';
import { Field } from '@/components/Field';
import { ModelPickerSheet } from '@/components/ModelPickerSheet';
import { useConfirm } from '@/components/ConfirmProvider';
import { useApp } from '@/state/AppProvider';
import { usePlugins } from '@/plugins/PluginProvider';
import { exportConversationsToJson } from '@/utils/exportConversations';
import { checkForUpdate, downloadUpdate, formatUpdateSize, installUpdate, type UpdateCheck } from '@/updater';
import { areNotificationsEnabled, getNetworkStatus, requestNotificationPermission, type NetworkStatus } from '@eve/runtime';
import { loadReminders, removeReminder, type SavedReminder } from '@/reminders';
import { refreshWidget } from '@/widgets';

/** Full date for the reminder list ("31 gru 18:00"). */
function formatReminderWhen(at: number): string {
  const when = new Date(at);
  return Number.isFinite(when.getTime())
    ? when.toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '';
}

/** Human label for the connectivity row ("Wi-Fi · online", "sieć komórkowa · bez internetu"). */
function networkLabel(status: NetworkStatus | null): string {
  if (!status) return '…';
  if (!status.available) return 'brak połączenia';
  const type =
    status.type === 'wifi'
      ? 'Wi-Fi'
      : status.type === 'cellular'
        ? 'sieć komórkowa'
        : status.type === 'ethernet'
          ? 'Ethernet'
          : status.type === 'vpn'
            ? 'VPN'
            : 'inna sieć';
  return status.validated ? `${type} · online` : `${type} · bez internetu`;
}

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
    places,
    saveWebSearch,
    saveNimKey,
  } = useApp();
  const { registry } = usePlugins();

  const [modelSheet, setModelSheet] = useState(false);
  const [keysSheet, setKeysSheet] = useState(false);
  const [webSheet, setWebSheet] = useState(false);
  const [webProvider, setWebProvider] = useState<WebSearchProviderID>(settings.webSearchProvider);
  const [webKey, setWebKey] = useState('');
  const [webBusy, setWebBusy] = useState(false);
  const [nimSheet, setNimSheet] = useState(false);
  const [nimKey, setNimKey] = useState('');
  const [nimBusy, setNimBusy] = useState(false);
  const [nimError, setNimError] = useState<string | null>(null);
  const [modelsBusy, setModelsBusy] = useState(false);
  const [providerId, setProviderId] = useState('openai');
  const [keyValue, setKeyValue] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // In-app updater (GitHub Releases → download APK → system installer dialog).
  const [updateCheck, setUpdateCheck] = useState<UpdateCheck | null>(null);
  const [updateBusy, setUpdateBusy] = useState<'checking' | 'downloading' | null>(null);
  const [updateProgress, setUpdateProgress] = useState(0);
  const [updateFileUri, setUpdateFileUri] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);

  // Local notifications: system permission, connectivity status, scheduled reminders.
  const [notifGranted, setNotifGranted] = useState(true);
  const [netStatus, setNetStatus] = useState<NetworkStatus | null>(null);
  const [reminderList, setReminderList] = useState<SavedReminder[]>([]);

  const reloadReminders = useCallback(async () => {
    const list = await loadReminders();
    list.sort((a, b) => a.at - b.at);
    setReminderList(list);
  }, []);

  useEffect(() => {
    void reloadReminders();
    setNotifGranted(areNotificationsEnabled());
    setNetStatus(getNetworkStatus());
    const timer = setInterval(() => setNetStatus(getNetworkStatus()), 15_000);
    return () => clearInterval(timer);
  }, [reloadReminders]);

  const onRequestNotifPermission = () => {
    requestNotificationPermission();
    setTimeout(() => setNotifGranted(areNotificationsEnabled()), 1500);
  };

  const onCancelReminder = (id: string) => {
    void removeReminder(id).then(() => {
      void reloadReminders();
      void refreshWidget();
      showNotice('Usunięto przypomnienie.');
    });
  };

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

  const onCheckUpdate = async () => {
    if (updateBusy) return;
    setUpdateBusy('checking');
    setUpdateError(null);
    try {
      const check = await checkForUpdate();
      setUpdateCheck(check);
      setUpdateFileUri(null);
      setUpdateProgress(0);
      if (check.upToDate) showNotice(`Masz najnowszą wersję EVE (v${check.current}).`);
      else showNotice(`Nowa wersja: v${check.release?.version}. Pobierz i zainstaluj.`);
    } catch (err) {
      setUpdateCheck(null);
      setUpdateError(describeError(err));
    } finally {
      setUpdateBusy(null);
    }
  };

  const onUpdateDownload = async () => {
    if (updateBusy || !updateCheck?.release) return;
    setUpdateBusy('downloading');
    setUpdateProgress(0);
    setUpdateError(null);
    try {
      const uri = await downloadUpdate(updateCheck.release, setUpdateProgress);
      setUpdateFileUri(uri);
      showNotice('Pobrano aktualizację. Dotknij „Zainstaluj" i potwierdź w oknie Androida.');
    } catch (err) {
      setUpdateError(describeError(err));
    } finally {
      setUpdateBusy(null);
    }
  };

  const onUpdateInstall = () => {
    if (!updateFileUri) return;
    if (!installUpdate(updateFileUri)) showNotice('Nie udało się otworzyć instalatora Androida.');
  };

  const activeWebPreset = webSearchProvider(settings.webSearchProvider);
  const webDraftPreset = webSearchProvider(webProvider);

  const openWebSheet = () => {
    setWebProvider(settings.webSearchProvider);
    setWebKey(settings.webSearchKey ?? '');
    setWebSheet(true);
  };

  const onSaveWebSearch = async () => {
    if (webBusy) return;
    setWebBusy(true);
    try {
      await saveWebSearch(webProvider, webKey);
      setWebSheet(false);
      showNotice('Zapisano wyszukiwanie w sieci. Silnik uruchamia się ponownie…');
    } catch (err) {
      showNotice(describeError(err));
    } finally {
      setWebBusy(false);
    }
  };

  const nimHasKey = settings.nimKey.trim().length > 0;
  const nimModelCount = models.filter((m) => m.providerID === 'nvidia').length;

  const openNimSheet = () => {
    setNimKey(settings.nimKey ?? '');
    setNimError(null);
    setNimSheet(true);
  };

  const onSaveNimKey = async () => {
    if (nimBusy) return;
    const clean = nimKey.trim();
    if (clean.length > 0 && !clean.startsWith('nvapi-')) {
      setNimError('Klucz NVIDIA zaczyna się od „nvapi-”. Skopiuj go z build.nvidia.com.');
      return;
    }
    if (clean.length > 0 && clean.length < 20) {
      setNimError('To nie wygląda na klucz NVIDIA. Wklej pełny klucz.');
      return;
    }
    setNimBusy(true);
    setNimError(null);
    try {
      await saveNimKey(clean);
      setNimSheet(false);
      showNotice(
        clean.length > 0
          ? `Zapisano klucz ${NIM_PROVIDER_NAME}. Silnik uruchamia się ponownie…`
          : 'Usunięto klucz NVIDIA NIM. Silnik uruchamia się ponownie…',
      );
    } catch (err) {
      setNimError(describeError(err));
    } finally {
      setNimBusy(false);
    }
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
      const result = await exportConversationsToJson({
        adapter,
        version: APP_VERSION,
        localMeta: settings.localMeta,
      });
      if (!result) {
        showNotice('Nie wybrano folderu — eksport anulowany.');
        return;
      }
      confirm({
        title: 'Wyeksportowano',
        message: `Zapisano ${result.count} rozmów do pliku ${result.filename}.`,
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

        {/* WYSZUKIWANIE W SIECI */}
        <SectionLabel>WYSZUKIWANIE W SIECI</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Globe}
            title="Wyszukiwanie w sieci"
            subtitle="domyślnie włączone w nowych rozmowach (w czacie możesz to zmienić osobno)"
            right={
              <Toggle
                value={settings.webSearch}
                onValueChange={(v) => {
                  updateSettings({ webSearch: v });
                  showNotice(v ? 'Domyślnie wyszukiwanie w sieci włączone.' : 'Domyślnie wyszukiwanie w sieci wyłączone.');
                }}
                accessibilityLabel="Wyszukiwanie w sieci"
              />
            }
          />
          <Divider inset={16} />
          <ListRow
            icon={Search}
            title="Dostawca wyszukiwania"
            subtitle={`${activeWebPreset.note}${settings.webSearchKey ? ' · zapisany klucz' : ''}`}
            value={activeWebPreset.name}
            onPress={openWebSheet}
          />
        </Card>

        {/* NVIDIA NIM */}
        <SectionLabel>NVIDIA NIM</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Cpu}
            title="Klucz NVIDIA NIM"
            subtitle={
              nimHasKey
                ? `zapisany lokalnie · ${nimModelCount > 0 ? `${nimModelCount} modeli załadowanych w silnik` : 'modele wczytają się po starcie silnika'}`
                : 'brak klucza · modele NVIDIA nie są widoczne w czacie'
            }
            value={nimHasKey ? ' TAK' : 'brak'}
            onPress={openNimSheet}
          />
          {nimHasKey ? (
            <>
              <Divider inset={16} />
              <ListRow
                icon={Sparkles}
                title="Modele NVIDIA"
                subtitle={`katalog: ${NIM_MODELS.length} · załadowane w silnik: ${nimModelCount}`}
                value="Podgląd"
                onPress={openNimSheet}
              />
            </>
          ) : null}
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

        {/* WTYCZKI */}
        <SectionLabel>WTYCZKI</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Blocks}
            title="Wtyczki"
            subtitle="opcjonalne moduły (np. EVE Fit) · instalacja za zgodą, dane lokalnie"
            value={`${Object.keys(registry).length} zainst.`}
            onPress={() => router.push('/plugins')}
          />
        </Card>

        {/* MIEJSCA */}
        <SectionLabel>MIEJSCA</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={MapPin}
            title="Mapa i zapisane miejsca"
            subtitle="piny zapisane lokalnie · OpenStreetMap, bez klucza API"
            value={`${places.length}`}
            onPress={() => router.push('/map')}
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

        {/* SIEĆ */}
        <SectionLabel>SIEĆ</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Globe}
            title="Połączenie z internetem"
            subtitle="status systemowy (ConnectivityManager) — bez testowego ruchu"
            value={networkLabel(netStatus)}
          />
        </Card>

        {/* POWIADOMIENIA */}
        <SectionLabel>POWIADOMIENIA</SectionLabel>
        <Card padded={false}>
          <ListRow
            icon={Bell}
            title="Powiadomienia lokalne"
            subtitle="przypomnienia z czatów i nowe wersje — zero serwerów, zero push"
            right={<Toggle value={settings.notifications} onValueChange={(v) => updateSettings({ notifications: v })} accessibilityLabel="Powiadomienia lokalne" />}
          />
          <Divider inset={16} />
          <ListRow
            icon={Bell}
            title="Zgoda systemowa"
            subtitle={notifGranted ? 'Android pozwala EVE na powiadomienia' : 'powiadomienia EVE są zablokowane w ustawieniach aplikacji'}
            value={notifGranted ? 'dozwolone' : 'zablokowane'}
            right={notifGranted ? undefined : <Pill label="Włącz" size="sm" tone="accent" onPress={onRequestNotifPermission} />}
          />
          <Divider inset={16} />
          <ListRow
            icon={Bell}
            title="Przypomnienia z czatów"
            subtitle="model planuje je kartą reminder; dotknięcie powiadomienia otwiera czat"
            right={<Toggle value={settings.notifReminders} onValueChange={(v) => updateSettings({ notifReminders: v })} accessibilityLabel="Przypomnienia z czatów" />}
          />
          <Divider inset={16} />
          <ListRow
            icon={Bell}
            title="Nowe wersje aplikacji"
            subtitle="powiadomienie po znalezieniu aktualizacji na GitHubie"
            right={<Toggle value={settings.notifUpdates} onValueChange={(v) => updateSettings({ notifUpdates: v })} accessibilityLabel="Nowe wersje aplikacji" />}
          />
          <Divider inset={16} />
          <ListRow
            icon={Bell}
            title="Sprawdzanie przy starcie"
            subtitle="jedno zapytanie do api.github.com przy uruchomieniu; bez danych osobowych"
            right={<Toggle value={settings.notifAutoUpdateCheck} onValueChange={(v) => updateSettings({ notifAutoUpdateCheck: v })} accessibilityLabel="Sprawdzanie przy starcie" />}
          />
        </Card>
        {reminderList.length > 0 ? (
          <Card padded={false} style={{ marginTop: space.sm }}>
            {reminderList.slice(0, 8).map((reminder, i) => (
              <View key={reminder.id}>
                {i > 0 ? <Divider inset={16} /> : null}
                <ListRow
                  icon={Bell}
                  title={reminder.title}
                  subtitle={formatReminderWhen(reminder.at)}
                  value={reminder.at < Date.now() ? 'minione' : undefined}
                  right={<Pill label="Usuń" size="sm" tone="outline" onPress={() => onCancelReminder(reminder.id)} />}
                />
              </View>
            ))}
          </Card>
        ) : null}

        {/* AKTUALIZACJE */}
        <SectionLabel>AKTUALIZACJE</SectionLabel>
        <Card>
          <View style={styles.pillRowHead}>
            <Download size={20} color={colors.text} strokeWidth={1.9} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <AppText variant="body" weight="medium">
                Aktualizacja z GitHuba
              </AppText>
              <AppText variant="mono" color={updateError ? colors.accentText : colors.textMuted} numberOfLines={2} style={{ fontSize: 12, lineHeight: 17, marginTop: 2 }}>
                {updateBusy === 'checking'
                  ? 'sprawdzam wydania…'
                  : updateBusy === 'downloading'
                    ? `pobieram… ${updateProgress >= 0 ? `${updateProgress}%` : ''}`
                    : updateError
                      ? updateError
                      : updateFileUri
                        ? 'pobrano — czeka na instalację'
                        : updateCheck && !updateCheck.upToDate && updateCheck.release
                          ? `nowa wersja v${updateCheck.release.version}${updateCheck.release.sizeBytes ? ` · ${formatUpdateSize(updateCheck.release.sizeBytes)}` : ''}`
                          : `obecnie v${APP_VERSION}${updateCheck?.upToDate ? ' · najnowsza' : ''}`}
              </AppText>
            </View>
          </View>
          {updateCheck && !updateCheck.upToDate && updateCheck.release?.changelog && !updateFileUri && updateBusy !== 'downloading' ? (
            <AppText variant="callout" color={colors.textMuted} numberOfLines={6} style={{ marginTop: space.sm, lineHeight: 20, fontSize: 13 }}>
              {updateCheck.release.changelog.replace(/[#*`>]/g, '').replace(/-/g, '–').slice(0, 420)}
            </AppText>
          ) : null}
          {updateBusy === 'downloading' ? (
            <View
              style={{
                marginTop: space.sm,
                height: 6,
                borderRadius: 3,
                backgroundColor: colors.surfaceRaised,
                borderWidth: 1,
                borderColor: colors.stroke,
                overflow: 'hidden',
              }}
            >
              <View style={{ height: '100%', borderRadius: 3, backgroundColor: colors.accent, width: `${updateProgress >= 0 ? updateProgress : 6}%` }} />
            </View>
          ) : null}
          <View style={[styles.pillRow, { marginTop: space.md }]}>
            <Pill
              label={updateBusy === 'checking' ? 'Sprawdzam…' : 'Sprawdź aktualizacje'}
              icon={RefreshCw}
              size="sm"
              onPress={() => void onCheckUpdate()}
              disabled={Boolean(updateBusy)}
            />
            {updateCheck && !updateCheck.upToDate && !updateFileUri ? (
              <Pill
                label={updateBusy === 'downloading' ? 'Pobieram…' : 'Pobierz'}
                icon={Download}
                size="sm"
                tone="accent"
                onPress={() => void onUpdateDownload()}
                disabled={Boolean(updateBusy)}
              />
            ) : null}
            {updateFileUri ? (
              <Pill label="Zainstaluj" icon={Play} size="sm" tone="accent" onPress={onUpdateInstall} />
            ) : null}
          </View>
          <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm, fontSize: 11, lineHeight: 16 }}>
            sprawdzanie przez api.github.com · pobieranie z GitHub Releases (github.com) · ostateczną instalację potwierdza Android — bez tego żadna aplikacja nie zainstaluje się "po cichu"
          </AppText>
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
          <ListRow
            icon={Shield}
            title="Polityka prywatności"
            subtitle="EVE nie zbiera niczego. Wszystko zostaje na telefonie."
            showChevron
            onPress={() => void Linking.openURL(`${SOURCE_URL}/blob/main/PRIVACY.md`).catch(() => {})}
          />
          <Divider inset={16} />
          <ListRow
            icon={FileText}
            title="Licencja MIT"
            subtitle="Copyright (c) 2026 Grzesi-code · NOTICE i znaki towarowe"
            showChevron
            onPress={() => void Linking.openURL(`${SOURCE_URL}/blob/main/LICENSE`).catch(() => {})}
          />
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

      <Sheet visible={keysSheet} onClose={() => setKeysSheet(false)} title="Klucze providerów" subtitle="zapisane tylko w silniku na telefonie" scroll>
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

      <Sheet visible={webSheet} onClose={() => setWebSheet(false)} title="Wyszukiwanie w sieci" subtitle="dostawca dla lokalnego silnika OpenCode" scroll>
        <AppText variant="label" color={colors.textMuted} uppercase>
          Dostawca
        </AppText>
        <View style={[styles.keyProviders, { marginTop: space.sm }]}>
          {WEB_SEARCH_PROVIDERS.map((p) => {
            const selected = p.id === webProvider;
            return (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setWebProvider(p.id)}
                style={[styles.keyProvider, selected ? { borderColor: colors.white, backgroundColor: colors.surfaceRaised } : null]}
              >
                <AppText variant="callout" weight="semibold" color={colors.text}>
                  {p.name}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
          {webDraftPreset.name}: {webDraftPreset.note}.
        </AppText>

        <AppText variant="label" color={colors.textMuted} uppercase style={{ marginTop: space.lg }}>
          Klucz API (opcjonalny)
        </AppText>
        <Field
          containerStyle={{ marginTop: space.sm }}
          shape="box"
          value={webKey}
          onChangeText={setWebKey}
          placeholder={`${webDraftPreset.name} — wklej klucz albo zostaw puste`}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          style={{ fontFamily: 'JetBrainsMono_400Regular', fontSize: 14 }}
        />
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(webDraftPreset.helpUrl).catch(() => {})} style={[styles.helpBtn, { marginTop: space.sm, paddingHorizontal: 0 }]}>
          <ExternalLink size={15} color={colors.accentText} strokeWidth={2} />
          <AppText variant="caption" color={colors.accentText}>
            Strona dostawcy / klucz API
          </AppText>
        </Pressable>
        <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.xs }}>
          Exa (domyślny) działa bez klucza. Klucz zostaje tylko na tym telefonie i trafia wyłącznie do lokalnego procesu OpenCode jako zmienna środowiskowa. Po zapisie silnik uruchomi się ponownie.
        </AppText>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="button"
            disabled={webBusy}
            onPress={() => void onSaveWebSearch()}
            style={[styles.saveBtn, { opacity: webBusy ? 0.5 : 1 }]}
          >
            <AppText variant="body" weight="semibold" color={colors.black}>
              {webBusy ? 'Zapisuję…' : 'Zapisz i uruchom ponownie'}
            </AppText>
          </Pressable>
        </View>
        <View style={{ height: space.sm }} />
      </Sheet>

      <Sheet
        visible={nimSheet}
        onClose={() => setNimSheet(false)}
        title="NVIDIA NIM"
        subtitle="modele NVIDIA hostowane w Twoim silniku OpenCode"
        maxHeightRatio={0.9}
        scroll
      >
        <AppText variant="caption" color={colors.textMuted}>
          Klucz API z build.nvidia.com. EVE wysyła z nim zapytania wyłącznie do endpointu{' '}
          <AppText variant="mono" color={colors.text}>
            integrate.api.nvidia.com
          </AppText>{' '}
          — bez serwerów EVE, bez pośrednika. Klucz leży tylko na tym telefonie.
        </AppText>

        <AppText variant="label" color={colors.textMuted} uppercase style={{ marginTop: space.lg }}>
          Klucz API
        </AppText>
        <Field
          containerStyle={{ marginTop: space.sm }}
          shape="box"
          value={nimKey}
          onChangeText={(v) => {
            setNimKey(v);
            if (nimError) setNimError(null);
          }}
          placeholder={NIM_KEY_PLACEHOLDER}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          invalid={nimError != null}
          style={{ fontFamily: 'JetBrainsMono_400Regular', fontSize: 14 }}
        />
        {nimError ? (
          <AppText variant="caption" color={colors.accentText} style={{ marginTop: space.xs }}>
            {nimError}
          </AppText>
        ) : null}
        <Pressable
          accessibilityRole="link"
          onPress={() => void Linking.openURL(NIM_HELP_URL).catch(() => {})}
          style={[styles.helpBtn, { marginTop: space.sm, paddingHorizontal: 0 }]}
        >
          <ExternalLink size={15} color={colors.accentText} strokeWidth={2} />
          <AppText variant="caption" color={colors.accentText}>
            Skąd wziąć klucz NVIDIA (build.nvidia.com)
          </AppText>
        </Pressable>

        <AppText variant="label" color={colors.textMuted} uppercase style={{ marginTop: space.lg }}>
          Modele w EVE
        </AppText>
        <View style={{ marginTop: space.sm, gap: space.xs }}>
          {NIM_MODELS.map((m) => (
            <View key={m.id} style={styles.nimModelRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="callout" color={colors.text} numberOfLines={1}>
                  {m.name}
                </AppText>
                <AppText variant="mono" color={colors.textMuted} numberOfLines={1} style={{ fontSize: 11, lineHeight: 15 }}>
                  {m.id}
                  {m.note ? ` · ${m.note}` : ''}
                </AppText>
              </View>
              <AppText
                variant="mono"
                color={models.some((x) => x.providerID === 'nvidia' && x.key === `nvidia/${m.id}`) ? colors.accentText : colors.textMuted}
                style={{ fontSize: 11, lineHeight: 15 }}
              >
                {models.some((x) => x.providerID === 'nvidia' && x.key === `nvidia/${m.id}`) ? 'W SILNIKU' : '—'}
              </AppText>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="button"
            disabled={nimBusy}
            onPress={() => void onSaveNimKey()}
            style={[styles.saveBtn, { opacity: nimBusy ? 0.5 : 1 }]}
          >
            <AppText variant="body" weight="semibold" color={colors.black}>
              {nimBusy ? 'Zapisuję…' : nimHasKey ? 'Zapisz klucz' : 'Zapisz i uruchom ponownie'}
            </AppText>
          </Pressable>
          {nimHasKey ? (
            <Pressable
              accessibilityRole="button"
              disabled={nimBusy}
              onPress={() => setNimKey('')}
              style={{ paddingHorizontal: space.sm, paddingVertical: space.sm }}
            >
              <AppText variant="body" color={colors.textMuted}>
                Wyczyść klucz
              </AppText>
            </Pressable>
          ) : null}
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
  nimModelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingVertical: 8,
    paddingHorizontal: space.sm,
    borderRadius: radius.chip,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.stroke,
  },
});
