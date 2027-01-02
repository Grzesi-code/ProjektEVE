import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import {
  Archive,
  Box,
  Brain,
  Cpu,
  Database,
  Download,
  HardDrive,
  KeyRound,
  RefreshCw,
  ScrollText,
  Trash2,
  type LucideIcon,
} from 'lucide-react-native';
import {
  AppText,
  BackButton,
  Card,
  CircleButton,
  colors,
  Divider,
  ListRow,
  Pill,
  radius,
  Sheet,
  space,
  SwipeBackView,
} from '@eve/ui';
import {
  buildStorageBreakdown,
  conversationsLabel,
  formatBytes,
  messagesLabel,
  profileHasContent,
  type ConversationSummary,
  type StorageBreakdown,
  type StorageCategoryId,
  type StorageCategorySummary,
} from '@eve/core';
import {
  clearStorageCache,
  clearStorageHistory,
  clearStorageLogs,
  clearStorageModels,
  getStorageSnapshot,
  type NativeStorageSnapshot,
} from '@eve/runtime';
import { describeError, type CredentialInfo } from '@eve/opencode-adapter';
import { useConfirm } from '@/components/ConfirmProvider';
import { useApp } from '@/state/AppProvider';
import { exportConversationsToJson } from '@/utils/exportConversations';

const APP_VERSION = Constants.expoConfig?.version ?? '0.1.0';

type CategoryMeta = { title: string; subtitle: string; icon: LucideIcon };

const CATEGORY_META: Record<StorageCategoryId, CategoryMeta> = {
  history: {
    title: 'Historia czatów',
    subtitle: 'rozmowy i wiadomości w bazie silnika',
    icon: Database,
  },
  cache: {
    title: 'Cache',
    subtitle: 'dane tymczasowe aplikacji i silnika',
    icon: Archive,
  },
  models: {
    title: 'Modele',
    subtitle: 'pobrane listy i pliki modeli w cache',
    icon: Box,
  },
  engine: {
    title: 'Silnik',
    subtitle: 'pliki robocze, konfiguracja i stan OpenCode',
    icon: Cpu,
  },
  logs: {
    title: 'Logi silnika',
    subtitle: 'dziennik działania — tylko do diagnozy',
    icon: ScrollText,
  },
  keys: {
    title: 'Klucze providerów',
    subtitle: 'klucze API zapisane lokalnie w silniku',
    icon: KeyRound,
  },
  memory: {
    title: 'Pamięć EVE',
    subtitle: 'profil, persona, AGENTS.md i MEMORY.md',
    icon: Brain,
  },
  app: {
    title: 'Dane aplikacji',
    subtitle: 'ustawienia, pamięć JSON, metadane rozmów',
    icon: HardDrive,
  },
};

const MAX_PREVIEW_FILES = 40;

/** Shortens a data-relative path to something readable on a phone. */
function displayPath(path: string): string {
  if (path.startsWith('files/engine/home/')) return `~/${path.slice('files/engine/home/'.length)}`;
  if (path.startsWith('files/engine/')) return `silnik/${path.slice('files/engine/'.length)}`;
  if (path.startsWith('files/')) return `pliki/${path.slice('files/'.length)}`;
  return path;
}

function providerLabel(c: CredentialInfo, names: Record<string, string>): string {
  return names[c.integrationID] ?? c.integrationID;
}

function formatChatDate(timestamp: number): string {
  if (!timestamp) return 'brak daty';
  try {
    return new Date(timestamp).toLocaleString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'brak daty';
  }
}

export default function StorageScreen() {
  const router = useRouter();
  const confirm = useConfirm();
  const insets = useSafeAreaInsets();
  const {
    adapter,
    engine,
    engineBusy,
    startEngine,
    stopEngine,
    credentials,
    providerNames,
    removeCredential,
    memory,
    clearSessionMemory,
    settings,
    updateSettings,
    bumpSessions,
    sessionsVersion,
    showNotice,
  } = useApp();

  const [snapshot, setSnapshot] = useState<NativeStorageSnapshot | null>(null);
  const [scanning, setScanning] = useState(true);
  const [selected, setSelected] = useState<StorageCategoryId | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ConversationSummary[] | null>(null);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [messageCounts, setMessageCounts] = useState<Record<string, number> | null>(null);
  const [countsLoading, setCountsLoading] = useState(false);

  const refresh = useCallback(() => {
    setScanning(true);
    try {
      setSnapshot(getStorageSnapshot());
    } catch {
      showNotice('Nie udało się odczytać rozmiaru danych.');
    } finally {
      setScanning(false);
    }
  }, [showNotice]);

  /** Conversation list for the history section (needs the engine; count only comes from the engine). */
  const loadSessions = useCallback(async () => {
    if (!adapter) {
      setSessions(null);
      setSessionsError(null);
      setSessionsLoading(false);
      return;
    }
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      setSessions(await adapter.listSessions());
    } catch (err) {
      setSessions(null);
      setSessionsError(describeError(err));
    } finally {
      setSessionsLoading(false);
    }
  }, [adapter]);

  // Rescan whenever the screen gains focus (or the conversation list changed).
  useFocusEffect(
    useCallback(() => {
      refresh();
      void loadSessions();
    }, [refresh, loadSessions, sessionsVersion]),
  );

  // Message counts are only fetched while the history sheet is open (one local call per chat).
  useEffect(() => {
    if (selected !== 'history' || !adapter || !sessions) {
      setMessageCounts(null);
      setCountsLoading(false);
      return;
    }
    if (sessions.length === 0) {
      setMessageCounts({});
      setCountsLoading(false);
      return;
    }
    let cancelled = false;
    setCountsLoading(true);
    void (async () => {
      try {
        const entries = await Promise.all(
          sessions.map(async (s) => [s.id, (await adapter.getMessages(s.id)).length] as const),
        );
        if (!cancelled) setMessageCounts(Object.fromEntries(entries));
      } catch {
        if (!cancelled) setMessageCounts(null);
      } finally {
        if (!cancelled) setCountsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected, adapter, sessions]);

  const totalMessages = useMemo(() => {
    if (!sessions || !messageCounts) return null;
    return sessions.reduce((sum, s) => sum + (messageCounts[s.id] ?? 0), 0);
  }, [sessions, messageCounts]);

  const breakdown: StorageBreakdown | null = useMemo(
    () =>
      snapshot
        ? buildStorageBreakdown({
            files: snapshot.files,
            apkBytes: snapshot.apkBytes,
            nativeLibBytes: snapshot.nativeLibBytes,
            truncated: snapshot.truncated,
          })
        : null,
    [snapshot],
  );

  const categoryOf = useCallback(
    (id: StorageCategoryId): StorageCategorySummary | undefined => breakdown?.categories.find((c) => c.id === id),
    [breakdown],
  );
  const selectedCat = selected ? categoryOf(selected) : undefined;
  const selectedMeta = selected ? CATEGORY_META[selected] : null;

  const runClear = useCallback(
    (kind: 'cache' | 'models' | 'logs') => {
      if (busy) return;
      setBusy(kind);
      try {
        const freed = kind === 'cache' ? clearStorageCache() : kind === 'models' ? clearStorageModels() : clearStorageLogs();
        refresh();
        const label = kind === 'cache' ? 'cache' : kind === 'models' ? 'modele z cache' : 'logi silnika';
        showNotice(freed > 0 ? `Wyczyszczono ${label} — zwolniono ${formatBytes(freed)}.` : `Nie było czego czyścić (${label}).`);
      } catch (err) {
        showNotice(err instanceof Error ? err.message : 'Nie udało się wyczyścić danych.');
      } finally {
        setBusy(null);
      }
    },
    [busy, refresh, showNotice],
  );

  const onDeleteAllChats = useCallback(() => {
    if (busy || engineBusy) return;
    const engineWasRunning = engine.status === 'running';
    confirm({
      title: 'Usunąć wszystkie rozmowy?',
      message: engineWasRunning
        ? 'Wszystkie rozmowy i ich historia zostaną trwale usunięte z silnika na telefonie (silnik zostanie na chwilę zrestartowany, żeby zwolnić miejsce bazy). Klucze providerów i pamięć długotrwała zostaną zachowane.'
        : 'Wszystkie rozmowy i ich historia zostaną trwale usunięte z silnika na telefonie. Klucze providerów i pamięć długotrwała zostaną zachowane.',
      confirmLabel: 'Usuń wszystko',
      destructive: true,
      onConfirm: () => {
        setBusy('history');
        void (async () => {
          let removed = 0;
          try {
            if (adapter) {
              const sessions = await adapter.listSessions();
              for (const s of sessions) await adapter.deleteSession(s.id);
              removed = sessions.length;
              const clearedMeta: typeof settings.localMeta = {};
              for (const s of sessions) clearedMeta[s.id] = { favorite: false, customTitle: '' };
              updateSettings({ localMeta: { ...settings.localMeta, ...clearedMeta } });
            }
            clearSessionMemory();
            bumpSessions();
            let freed = 0;
            if (engineWasRunning) {
              await stopEngine();
              try {
                freed = clearStorageHistory();
              } finally {
                await startEngine();
              }
            } else {
              freed = clearStorageHistory();
            }
            refresh();
            if (removed === 0 && freed === 0) showNotice('Nie było żadnych rozmów do usunięcia.');
            else showNotice(`Usunięto ${removed} rozmów — zwolniono ${formatBytes(freed)}.`);
          } catch (err) {
            refresh();
            showNotice(err instanceof Error ? err.message : 'Nie udało się usunąć rozmów.');
          } finally {
            setBusy(null);
          }
        })();
      },
    });
  }, [
    adapter,
    busy,
    bumpSessions,
    clearSessionMemory,
    confirm,
    engine.status,
    engineBusy,
    refresh,
    settings.localMeta,
    showNotice,
    startEngine,
    stopEngine,
    updateSettings,
  ]);

  const onDeleteOneChat = useCallback(
    (session: ConversationSummary) => {
      if (!adapter || busy || engineBusy) return;
      const title = settings.localMeta[session.id]?.customTitle?.trim() || session.title || 'Rozmowa bez tytułu';
      confirm({
        title: 'Usunąć rozmowę?',
        message: `Rozmowa „${title}” i cała jej historia zostaną trwale usunięte z silnika na telefonie.`,
        confirmLabel: 'Usuń rozmowę',
        destructive: true,
        onConfirm: () => {
          setBusy('history-one');
          void (async () => {
            try {
              await adapter.deleteSession(session.id);
              if (settings.localMeta[session.id]) {
                updateSettings({
                  localMeta: { ...settings.localMeta, [session.id]: { favorite: false, customTitle: '' } },
                });
              }
              clearSessionMemory(session.id);
              setSessions((prev) => (prev ? prev.filter((s) => s.id !== session.id) : prev));
              bumpSessions();
              refresh();
              showNotice('Usunięto rozmowę.');
            } catch (err) {
              showNotice(describeError(err));
            } finally {
              setBusy(null);
            }
          })();
        },
      });
    },
    [
      adapter,
      busy,
      bumpSessions,
      clearSessionMemory,
      confirm,
      engineBusy,
      refresh,
      settings.localMeta,
      showNotice,
      updateSettings,
    ],
  );

  const onExportChats = useCallback(async () => {
    if (!adapter || busy || engineBusy || !sessions || sessions.length === 0) return;
    setBusy('export');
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
      const countLabel = result.count === 1 ? '1 rozmowę' : conversationsLabel(result.count);
      confirm({
        title: 'Wyeksportowano',
        message: `Zapisano ${countLabel} do pliku ${result.filename}.`,
        icon: 'info',
        cancelLabel: null,
        confirmLabel: 'Gotowe',
      });
    } catch (err) {
      showNotice(describeError(err));
    } finally {
      setBusy(null);
    }
  }, [adapter, busy, confirm, engineBusy, sessions, settings.localMeta, showNotice]);

  const onDeleteAllKeys = useCallback(() => {
    if (!adapter || credentials.length === 0 || busy) return;
    confirm({
      title: 'Usunąć wszystkie klucze?',
      message: `Zostanie usuniętych ${credentials.length} kluczy providerów z lokalnego silnika. Rozmowy i pamięć zostaną.`,
      confirmLabel: 'Usuń klucze',
      destructive: true,
      onConfirm: () => {
        setBusy('keys');
        void (async () => {
          try {
            for (const c of [...credentials]) await removeCredential(c.id);
            refresh();
            showNotice('Usunięto wszystkie klucze providerów.');
          } catch (err) {
            showNotice(err instanceof Error ? err.message : 'Nie udało się usunąć kluczy.');
          } finally {
            setBusy(null);
          }
        })();
      },
    });
  }, [adapter, busy, confirm, credentials, refresh, removeCredential, showNotice]);

  const onDeleteOneKey = useCallback(
    (c: CredentialInfo) => {
      if (busy) return;
      const label = providerLabel(c, providerNames);
      confirm({
        title: 'Usunąć klucz?',
        message: `Klucz ${label} zostanie usunięty z lokalnego silnika.`,
        confirmLabel: 'Usuń',
        destructive: true,
        onConfirm: () => {
          setBusy('keys');
          void (async () => {
            try {
              await removeCredential(c.id);
              refresh();
              showNotice(`Usunięto klucz ${label}.`);
            } catch (err) {
              showNotice(err instanceof Error ? err.message : 'Nie udało się usunąć klucza.');
            } finally {
              setBusy(null);
            }
          })();
        },
      });
    },
    [busy, confirm, providerNames, refresh, removeCredential, showNotice],
  );

  const engineRunning = engine.status === 'running';
  const summaryCount = Object.values(memory.sessions).filter((s) => s.summary?.trim()).length;
  const profileFilled = profileHasContent(memory.profile);

  const totalAppBytes = breakdown ? breakdown.apkBytes + breakdown.nativeLibBytes : 0;

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/settings');
  }, [router]);

  return (
    <SwipeBackView style={[styles.root, { paddingTop: insets.top + space.sm }]} onBack={goBack}>
      <View style={styles.header}>
        <BackButton onPress={goBack} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="display" style={{ letterSpacing: -0.5 }}>
            Dane
          </AppText>
          <AppText variant="mono" color={colors.textMuted} uppercase style={{ fontSize: 11, lineHeight: 15, letterSpacing: 0.8, marginTop: 2 }}>
            silnik · cache · modele · historia · klucze
          </AppText>
        </View>
        <CircleButton
          icon={RefreshCw}
          accessibilityLabel="Odśwież rozmiary"
          variant="ghost"
          size={42}
          iconSize={19}
          onPress={() => {
            refresh();
            void loadSessions();
          }}
          disabled={scanning}
        />
      </View>

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 120 + Math.max(insets.bottom, 12) }]} showsVerticalScrollIndicator={false}>
        {!breakdown ? (
          <Card style={{ marginTop: space.md }}>
            <AppText variant="callout" color={colors.textMuted}>
              {scanning ? 'Skanuję prywatny katalog EVE…' : 'Brak danych o rozmiarze — spróbuj odświeżyć.'}
            </AppText>
          </Card>
        ) : (
          <>
            <Card style={{ marginTop: space.md }}>
              <AppText variant="label" color={colors.textMuted} uppercase>
                EVE zajmuje łącznie
              </AppText>
              <AppText variant="display" style={{ marginTop: space.xs, letterSpacing: -1 }}>
                {formatBytes(breakdown.totalBytes)}
              </AppText>
              <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.xs }}>
                dane na telefonie + aplikacja (APK i biblioteki natywne)
              </AppText>
              <View style={styles.heroPills}>
                <Pill label={`Dane ${formatBytes(breakdown.dataBytes)}`} size="sm" />
                <Pill label={`Aplikacja ${formatBytes(totalAppBytes)}`} size="sm" />
              </View>
              <AppText variant="mono" color={colors.textFaint} style={styles.heroMono}>
                APK {formatBytes(breakdown.apkBytes)} · biblioteki {formatBytes(breakdown.nativeLibBytes)}
                {'\n'}dane {formatBytes(breakdown.dataBytes)}
              </AppText>
              {breakdown.truncated ? (
                <AppText variant="caption" color={colors.warn} style={{ marginTop: space.sm }}>
                  Skan osiągnął limit liczby plików — rozmiary mogą być zaniżone.
                </AppText>
              ) : null}
              <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.md }}>
                Wszystko trzymane jest w prywatnym katalogu aplikacji na tym telefonie. Zero chmury, zero kont.
              </AppText>
            </Card>

            <View style={{ marginTop: space.xl }}>
              <Card padded={false}>
                {breakdown.categories.map((cat, index) => {
                  const meta = CATEGORY_META[cat.id];
                  return (
                    <View key={cat.id}>
                      {index > 0 ? <Divider inset={16} /> : null}
                      <ListRow
                        icon={meta.icon}
                        title={meta.title}
                        subtitle={
                          cat.id === 'history' && sessions
                            ? `${conversationsLabel(sessions.length)} · baza silnika`
                            : cat.id === 'history' && sessionsLoading
                              ? 'liczę rozmowy…'
                              : meta.subtitle
                        }
                        value={formatBytes(cat.bytes)}
                        onPress={() => setSelected(cat.id)}
                      />
                    </View>
                  );
                })}
              </Card>
            </View>

            <AppText variant="mono" color={colors.textFaint} center uppercase style={styles.footer}>
              podgląd i czyszczenie · wszystko lokalnie
            </AppText>
          </>
        )}
      </ScrollView>

      {/* Category preview sheet */}
      <Sheet
        visible={selected !== null && selectedCat !== undefined}
        onClose={() => setSelected(null)}
        title={selectedMeta?.title ?? 'Dane'}
        subtitle={selectedCat ? `${formatBytes(selectedCat.bytes)} · ${selectedCat.fileCount} ${selectedCat.fileCount === 1 ? 'plik' : 'plików'}` : undefined}
        maxHeightRatio={0.86}
      >
        {selected && selectedCat && selectedMeta ? (
          <ScrollView style={{ maxHeight: 520 }} showsVerticalScrollIndicator={false}>
            {selected === 'keys' ? (
              <>
                <AppText variant="caption" color={colors.textMuted}>
                  Klucze są przechowywane w pliku auth.json lokalnego silnika. EVE nie pokazuje ich treści — widać tylko providerów.
                </AppText>
                {credentials.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <AppText variant="callout" color={colors.textMuted}>
                      Brak zapisanych kluczy. Darmowe modele działają bez klucza.
                    </AppText>
                  </View>
                ) : (
                  <View style={styles.keyList}>
                    {credentials.map((c, index) => (
                      <View key={c.id}>
                        {index > 0 ? <Divider inset={0} /> : null}
                        <View style={styles.keyRow}>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <AppText variant="body" weight="medium" numberOfLines={1}>
                              {providerLabel(c, providerNames)}
                            </AppText>
                            <AppText variant="mono" color={colors.textFaint} numberOfLines={1} style={{ fontSize: 11, lineHeight: 16, marginTop: 2 }}>
                              {c.integrationID}
                            </AppText>
                          </View>
                          <CircleButton
                            icon={Trash2}
                            accessibilityLabel={`Usuń klucz ${providerLabel(c, providerNames)}`}
                            variant="ghost"
                            size={36}
                            iconSize={16}
                            onPress={() => onDeleteOneKey(c)}
                            disabled={busy !== null}
                          />
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </>
            ) : selected === 'memory' ? (
              <>
                <View style={styles.memPills}>
                  <Pill label={`${memory.facts.length} faktów`} size="sm" />
                  <Pill label={`${summaryCount} streszczeń`} size="sm" />
                  <Pill label={profileFilled ? 'profil uzupełniony' : 'profil pusty'} size="sm" />
                </View>
                <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
                  Pamięć jest generowana z ekranu Pamięć i persona. Czyszczenie profilu, faktów i streszczeń znajdziesz tam.
                </AppText>
                {selectedCat.files.length > 0 ? (
                  <View style={styles.fileList}>
                    {selectedCat.files.map((f) => (
                      <View key={f.path} style={styles.fileRow}>
                        <AppText variant="mono" color={colors.textMuted} numberOfLines={2} style={styles.filePath}>
                          {displayPath(f.path)}
                        </AppText>
                        <AppText variant="mono" color={colors.text} style={styles.fileSize}>
                          {formatBytes(f.bytes)}
                        </AppText>
                      </View>
                    ))}
                  </View>
                ) : (
                  <View style={styles.emptyBox}>
                    <AppText variant="callout" color={colors.textMuted}>
                      {memory.settings.enabled ? 'Pliki pamięci zostaną zapisane przy najbliższej zmianie.' : 'Pamięć jest wyłączona — pliki AGENTS.md i MEMORY.md są usunięte.'}
                    </AppText>
                  </View>
                )}
              </>
            ) : selected === 'history' ? (
              <>
                <View style={styles.memPills}>
                  <Pill label={formatBytes(selectedCat.bytes)} size="sm" icon={Database} />
                  <Pill
                    label={sessions ? conversationsLabel(sessions.length) : sessionsLoading ? 'liczę rozmowy…' : '— rozmów'}
                    size="sm"
                  />
                  <Pill
                    label={
                      totalMessages !== null
                        ? messagesLabel(totalMessages)
                        : countsLoading
                          ? 'liczę wiadomości…'
                          : '— wiadomości'
                    }
                    size="sm"
                  />
                </View>
                {sessionsError ? (
                  <AppText variant="caption" color={colors.accentText} style={{ marginTop: space.sm }}>
                    {sessionsError}
                  </AppText>
                ) : null}
                {!adapter ? (
                  <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
                    Silnik jest zatrzymany — liczba rozmów i eksport są niedostępne. Możesz nadal usunąć całą historię.
                  </AppText>
                ) : null}
                {sessions && sessions.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <AppText variant="callout" color={colors.textMuted}>
                      Brak rozmów — historia jest pusta.
                    </AppText>
                  </View>
                ) : null}
                {sessions && sessions.length > 0 ? (
                  <View style={styles.keyList}>
                    {sessions.map((s, index) => {
                      const title = settings.localMeta[s.id]?.customTitle?.trim() || s.title || 'Rozmowa bez tytułu';
                      const count = messageCounts?.[s.id];
                      return (
                        <View key={s.id}>
                          {index > 0 ? <Divider inset={0} /> : null}
                          <View style={styles.keyRow}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <AppText variant="body" weight="medium" numberOfLines={1}>
                                {title}
                              </AppText>
                              <AppText
                                variant="mono"
                                color={colors.textFaint}
                                numberOfLines={1}
                                style={{ fontSize: 11, lineHeight: 16, marginTop: 2 }}
                              >
                                {formatChatDate(s.updatedAt)}
                                {count !== undefined ? ` · ${messagesLabel(count)}` : ''}
                              </AppText>
                            </View>
                            <CircleButton
                              icon={Trash2}
                              accessibilityLabel={`Usuń rozmowę ${title}`}
                              variant="ghost"
                              size={36}
                              iconSize={16}
                              onPress={() => onDeleteOneChat(s)}
                              disabled={busy !== null || engineBusy}
                            />
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
                {selectedCat.files.length > 0 ? (
                  <>
                    <AppText variant="label" color={colors.textMuted} uppercase style={{ marginTop: space.lg }}>
                      Pliki bazy
                    </AppText>
                    <View style={styles.fileList}>
                      {selectedCat.files.map((f) => (
                        <View key={f.path} style={styles.fileRow}>
                          <AppText variant="mono" color={colors.textMuted} numberOfLines={2} style={styles.filePath}>
                            {displayPath(f.path)}
                          </AppText>
                          <AppText variant="mono" color={colors.text} style={styles.fileSize}>
                            {formatBytes(f.bytes)}
                          </AppText>
                        </View>
                      ))}
                    </View>
                  </>
                ) : null}
              </>
            ) : selectedCat.files.length === 0 ? (
              <View style={styles.emptyBox}>
                <AppText variant="callout" color={colors.textMuted}>
                  {selected === 'models'
                    ? 'Brak pobranych modeli w cache. EVE korzysta z modeli providerów przez internet.'
                    : selected === 'cache'
                      ? 'Cache jest pusty.'
                      : selected === 'logs'
                        ? 'Brak logów silnika.'
                        : 'Brak plików w tej kategorii.'}
                </AppText>
              </View>
            ) : (
              <>
                <View style={styles.fileList}>
                  {selectedCat.files.slice(0, MAX_PREVIEW_FILES).map((f) => (
                    <View key={f.path} style={styles.fileRow}>
                      <AppText variant="mono" color={colors.textMuted} numberOfLines={2} style={styles.filePath}>
                        {displayPath(f.path)}
                      </AppText>
                      <AppText variant="mono" color={colors.text} style={styles.fileSize}>
                        {formatBytes(f.bytes)}
                      </AppText>
                    </View>
                  ))}
                </View>
                {selectedCat.files.length > MAX_PREVIEW_FILES ? (
                  <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.sm }}>
                    Pokazano {MAX_PREVIEW_FILES} największych plików z {selectedCat.files.length}.
                  </AppText>
                ) : null}
              </>
            )}

            {/* Contextual note + action */}
            <View style={styles.sheetActions}>
              {selected === 'cache' ? (
                <>
                  <AppText variant="caption" color={colors.textMuted}>
                    Cache można bezpiecznie usunąć — aplikacja i silnik odtworzą potrzebne pliki. Modele zostaną nietknięte.
                  </AppText>
                  <Pill
                    label={busy === 'cache' ? 'Czyszczę…' : 'Wyczyść cache'}
                    size="lg"
                    selected
                    tone="accent"
                    fullWidth
                    disabled={selectedCat.bytes === 0 || busy !== null}
                    onPress={() => {
                      setSelected(null);
                      runClear('cache');
                    }}
                    style={{ marginTop: space.md }}
                  />
                </>
              ) : null}

              {selected === 'models' ? (
                <>
                  <AppText variant="caption" color={colors.textMuted}>
                    Usunięcie modeli z cache zwalnia miejsce; przy następnym użyciu silnik może pobrać je ponownie.
                  </AppText>
                  <Pill
                    label={busy === 'models' ? 'Usuwam…' : 'Usuń modele z cache'}
                    size="lg"
                    selected
                    tone="accent"
                    fullWidth
                    disabled={selectedCat.bytes === 0 || busy !== null}
                    onPress={() => {
                      setSelected(null);
                      runClear('models');
                    }}
                    style={{ marginTop: space.md }}
                  />
                </>
              ) : null}

              {selected === 'logs' ? (
                <>
                  <AppText variant="caption" color={colors.textMuted}>
                    Logi służą tylko do diagnozy problemów. Można je bezpiecznie usunąć w każdej chwili.
                  </AppText>
                  <Pill
                    label={busy === 'logs' ? 'Czyszczę…' : 'Wyczyść logi silnika'}
                    size="lg"
                    selected
                    tone="accent"
                    fullWidth
                    disabled={selectedCat.bytes === 0 || busy !== null}
                    onPress={() => {
                      setSelected(null);
                      runClear('logs');
                    }}
                    style={{ marginTop: space.md }}
                  />
                </>
              ) : null}

              {selected === 'history' ? (
                <>
                  <AppText variant="caption" color={colors.textMuted}>
                    Eksport zapisuje wszystkie rozmowy z wiadomościami do pliku JSON w wybranym folderze. Usunięcie wszystkich rozmów czyści też ich pamięć krótkotrwałą oraz pliki bazy (silnik restartuje się przy tym, żeby odzyskać miejsce); pamięć długotrwała i klucze zostają.
                  </AppText>
                  <Pill
                    icon={Download}
                    label={busy === 'export' ? 'Eksportuję…' : 'Eksportuj wszystkie rozmowy'}
                    size="lg"
                    tone="outline"
                    fullWidth
                    disabled={!adapter || busy !== null || engineBusy || !sessions || sessions.length === 0}
                    onPress={() => void onExportChats()}
                    style={{ marginTop: space.md }}
                  />
                  <Pill
                    icon={Trash2}
                    label={busy === 'history' ? 'Usuwam i restartuję silnik…' : 'Usuń wszystkie rozmowy'}
                    size="lg"
                    selected
                    tone="accent"
                    fullWidth
                    disabled={busy !== null || engineBusy}
                    onPress={() => {
                      setSelected(null);
                      onDeleteAllChats();
                    }}
                    style={{ marginTop: space.sm }}
                  />
                  {!engineRunning ? (
                    <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
                      Silnik jest zatrzymany — historia zostanie usunięta bez restartu.
                    </AppText>
                  ) : null}
                </>
              ) : null}

              {selected === 'keys' ? (
                <>
                  <AppText variant="caption" color={colors.textMuted}>
                    Usunięcie kluczy nie kasuje rozmów ani pamięci. Modele wymagające klucza przestaną działać do ponownego zapisania klucza.
                  </AppText>
                  <Pill
                    label={busy === 'keys' ? 'Usuwam…' : 'Usuń wszystkie klucze'}
                    size="lg"
                    selected
                    tone="accent"
                    fullWidth
                    disabled={credentials.length === 0 || !adapter || busy !== null}
                    onPress={() => {
                      setSelected(null);
                      onDeleteAllKeys();
                    }}
                    style={{ marginTop: space.md }}
                  />
                  {!engineRunning ? (
                    <AppText variant="caption" color={colors.textFaint} style={{ marginTop: space.sm }}>
                      Silnik jest zatrzymany — klucze można usuwać, gdy silnik działa.
                    </AppText>
                  ) : null}
                </>
              ) : null}

              {selected === 'memory' ? (
                <>
                  <Pill
                    label="Otwórz pamięć i personę"
                    size="lg"
                    selected
                    fullWidth
                    onPress={() => {
                      setSelected(null);
                      router.push('/memory');
                    }}
                  />
                  <AppText variant="caption" color={colors.textMuted} style={{ marginTop: space.md }}>
                    Tam wyczyścisz profil, fakty i streszczenia rozmów.
                  </AppText>
                </>
              ) : null}

              {selected === 'engine' ? (
                <AppText variant="caption" color={colors.textMuted}>
                  Pliki silnika są potrzebne do działania EVE. Miejsce zwolnisz, czyszcząc historię czatów, cache lub logi — albo pamięć na jej ekranie.
                </AppText>
              ) : null}

              {selected === 'app' ? (
                <AppText variant="caption" color={colors.textMuted}>
                  Ustawienia, pamięć w JSON i metadane rozmów są potrzebne do działania aplikacji. Nie czyścimy ich z tego panelu — pamięć wyczyścisz na ekranie Pamięć i persona.
                </AppText>
              ) : null}
            </View>
          </ScrollView>
        ) : null}
      </Sheet>
    </SwipeBackView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.screen, minHeight: 56, marginBottom: space.xs },
  content: { paddingHorizontal: space.screen },
  heroPills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  heroMono: { fontSize: 11, lineHeight: 17, marginTop: space.md },
  footer: { marginTop: space.xxl, fontSize: 11, lineHeight: 15, letterSpacing: 0.7 },
  emptyBox: { paddingVertical: space.lg },
  keyList: {
    marginTop: space.md,
    borderRadius: radius.cardSmall,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
  },
  keyRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  memPills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  fileList: {
    marginTop: space.md,
    borderRadius: radius.cardSmall,
    borderWidth: 1,
    borderColor: colors.stroke,
    backgroundColor: colors.surface,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  fileRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingVertical: space.sm },
  filePath: { flex: 1, minWidth: 0, fontSize: 11, lineHeight: 16 },
  fileSize: { fontSize: 12, lineHeight: 16 },
  sheetActions: { marginTop: space.lg, paddingBottom: space.sm },
});
