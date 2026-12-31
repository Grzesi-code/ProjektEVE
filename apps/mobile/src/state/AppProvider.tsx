import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetch as expoFetch } from 'expo/fetch';
import type { FontScale } from '@eve/ui';
import {
  addPlace as addPlaceCore,
  buildEngineConfig,
  DEFAULT_MEMORY,
  DEFAULT_WEB_SEARCH_PROVIDER,
  defaultModel as pickDefaultModel,
  isWebSearchProviderID,
  mergeFacts,
  nimKeyEnv,
  normalizeMemoryState,
  normalizePlaces,
  removePlace as removePlaceCore,
  renderAgentsMd,
  renderMemoryMd,
  updatePlace as updatePlaceCore,
  webSearchKeyEnv,
  type EngineStatus,
  type LocalConversationMeta,
  type MemoryProfile,
  type MemorySettings,
  type MemoryState,
  type ModelInfo,
  type PlaceInput,
  type SavedPlace,
  type SessionMemory,
  type WebSearchProviderID,
} from '@eve/core';
import { createOpenCodeAdapter, describeError, type ConnectionState, type CredentialInfo, type OpenCodeAdapter } from '@eve/opencode-adapter';
import {
  deleteMemoryFile,
  notifyNow,
  probeEngine,
  restartEngine as restartNativeEngine,
  startEngine as startNativeEngine,
  stopEngine as stopNativeEngine,
  toEngineInfo,
  writeMemoryFile,
  writeOpenCodeConfig,
  writeSearchKeys,
  type EngineSnapshot,
} from '@eve/runtime';
import { checkForUpdate } from '../updater';
import { refreshWidget } from '../widgets';
import { syncRemindersFromStorage } from '../reminders';

const SETTINGS_KEY = 'eve.settings.v1';
const MEMORY_KEY = 'eve.memory.v1';
const PLACES_KEY = 'eve.places.v1';

export type Settings = {
  onboarded: boolean;
  fontScale: FontScale;
  modelKey?: string;
  /** global default for the per-chat web search toggle */
  webSearch: boolean;
  /** web search provider selected for the local OpenCode engine (default: Exa) */
  webSearchProvider: WebSearchProviderID;
  /** optional API key for the selected provider; stored only on this phone */
  webSearchKey: string;
  /** optional NVIDIA NIM key (NVIDIA-hosted models through the local engine); phone only */
  nimKey: string;
  biometric: boolean;
  /** Horizontal swipe across a conversation returns to the chat list. */
  swipeBack: boolean;
  /** master switch for all local notifications (reminders and app updates) */
  notifications: boolean;
  /** category: task reminders extracted from chat answers */
  notifReminders: boolean;
  /** category: new-app-version notices */
  notifUpdates: boolean;
  /** check GitHub Releases for a new version at app launch (single HTTPS GET, no personal data) */
  notifAutoUpdateCheck: boolean;
  localMeta: Record<string, LocalConversationMeta>;
};

const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  fontScale: 'default',
  webSearch: true,
  webSearchProvider: DEFAULT_WEB_SEARCH_PROVIDER,
  webSearchKey: '',
  nimKey: '',
  biometric: false,
  swipeBack: true,
  notifications: true,
  notifReminders: true,
  notifUpdates: true,
  notifAutoUpdateCheck: true,
  localMeta: {},
};

/** A location picked on the map, waiting to be attached to the chat that opened it. */
export type PickedLocation = { lat: number; lon: number; name?: string };

const STREAMING_FETCH = expoFetch as unknown as typeof globalThis.fetch;

type AppContextValue = {
  /** settings have been loaded from storage */
  ready: boolean;
  settings: Settings;
  updateSettings: (patch: Partial<Settings>) => void;
  setLocalMeta: (sessionID: string, meta: LocalConversationMeta) => void;
  /** persona/profile, long-term facts and per-chat short-term summaries (stored locally) */
  memory: MemoryState;
  updateMemoryProfile: (patch: Partial<MemoryProfile>) => void;
  updateMemorySettings: (patch: Partial<MemorySettings>) => void;
  addMemoryFact: (text: string, pinned?: boolean) => void;
  removeMemoryFact: (id: string) => void;
  toggleMemoryFactPin: (id: string) => void;
  clearMemoryFacts: () => void;
  clearMemoryProfile: () => void;
  addExtractedFacts: (facts: string[]) => void;
  setSessionMemory: (sessionID: string, patch: Partial<SessionMemory>) => void;
  /** clear one chat's short-term memory, or every chat's when sessionID is omitted */
  clearSessionMemory: (sessionID?: string) => void;
  /** saved map pins, stored locally */
  places: SavedPlace[];
  savePlace: (input: PlaceInput) => SavedPlace;
  editPlace: (id: string, patch: { name?: string; note?: string }) => void;
  deletePlace: (id: string) => void;
  /** location picked on the map screen, consumed by the chat screen */
  pendingLocation: PickedLocation | null;
  setPendingLocation: (location: PickedLocation | null) => void;
  /** saves the web search provider + optional key and restarts the engine so it picks them up */
  saveWebSearch: (provider: WebSearchProviderID, key: string) => Promise<void>;
  /** saves the NVIDIA NIM key (empty clears it) and restarts the engine so the provider appears */
  saveNimKey: (key: string) => Promise<void>;
  engine: EngineSnapshot;
  engineBusy: boolean;
  startEngine: () => Promise<void>;
  restartEngine: () => Promise<void>;
  stopEngine: () => Promise<void>;
  adapter: OpenCodeAdapter | null;
  connection: ConnectionState | 'offline';
  models: ModelInfo[];
  providerNames: Record<string, string>;
  credentials: CredentialInfo[];
  refreshModels: () => Promise<void>;
  refreshCredentials: () => Promise<void>;
  defaultModel: ModelInfo | undefined;
  setModelKey: (key: string) => void;
  saveKey: (integrationID: string, key: string) => Promise<void>;
  removeCredential: (credentialID: string) => Promise<void>;
  sessionsVersion: number;
  bumpSessions: () => void;
  /** global, transient notice shown at the bottom of the screen */
  notice: string | null;
  showNotice: (text: string | null) => void;
};

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppProvider>');
  return ctx;
}

const INITIAL_ENGINE: EngineSnapshot = { status: 'stopped' as EngineStatus, baseUrl: 'http://127.0.0.1:4097', port: 4097, password: '' };

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [memory, setMemory] = useState<MemoryState>(DEFAULT_MEMORY);
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  const placesRef = useRef(places);
  placesRef.current = places;
  const [pendingLocation, setPendingLocation] = useState<PickedLocation | null>(null);

  const [engine, setEngine] = useState<EngineSnapshot>(INITIAL_ENGINE);
  const engineRef = useRef(engine);
  engineRef.current = engine;
  const [engineBusy, setEngineBusy] = useState(false);
  const [adapter, setAdapter] = useState<OpenCodeAdapter | null>(null);
  const [connection, setConnection] = useState<ConnectionState | 'offline'>('offline');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const modelsRef = useRef(models);
  modelsRef.current = models;
  const [providerNames, setProviderNames] = useState<Record<string, string>>({});
  const [credentials, setCredentials] = useState<CredentialInfo[]>([]);
  const [sessionsVersion, setSessionsVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const adapterRef = useRef<OpenCodeAdapter | null>(null);
  const startingRef = useRef(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** pending "model catalog not ready yet" retries after an engine start */
  const warmupTimers = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const clearModelWarmup = useCallback(() => {
    for (const timer of warmupTimers.current) clearTimeout(timer);
    warmupTimers.current = [];
  }, []);

  const bumpSessions = useCallback(() => setSessionsVersion((v) => v + 1), []);

  const showNotice = useCallback((text: string | null) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice(text);
    if (text) {
      noticeTimer.current = setTimeout(() => setNotice(null), 4500);
    }
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const setLocalMeta = useCallback((sessionID: string, meta: LocalConversationMeta) => {
    setSettings((prev) => {
      const merged = { ...(prev.localMeta[sessionID] ?? {}), ...meta };
      const localMeta = { ...prev.localMeta, [sessionID]: merged };
      const next = { ...prev, localMeta };
      void AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const commitPlaces = useCallback((updater: (prev: SavedPlace[]) => SavedPlace[]) => {
    setPlaces((prev) => {
      const next = normalizePlaces(updater(prev));
      placesRef.current = next;
      void AsyncStorage.setItem(PLACES_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const savePlace = useCallback(
    (input: PlaceInput): SavedPlace => {
      const result = addPlaceCore(placesRef.current, input);
      commitPlaces(() => result.places);
      return result.place;
    },
    [commitPlaces],
  );

  const editPlace = useCallback(
    (id: string, patch: { name?: string; note?: string }) => {
      commitPlaces((prev) => updatePlaceCore(prev, id, patch));
    },
    [commitPlaces],
  );

  const deletePlace = useCallback(
    (id: string) => {
      commitPlaces((prev) => removePlaceCore(prev, id));
    },
    [commitPlaces],
  );

  const commitMemory = useCallback((updater: (prev: MemoryState) => MemoryState) => {
    setMemory((prev) => {
      const next = normalizeMemoryState(updater(prev));
      memoryRef.current = next;
      void AsyncStorage.setItem(MEMORY_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const updateMemoryProfile = useCallback(
    (patch: Partial<MemoryProfile>) => {
      commitMemory((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
    },
    [commitMemory],
  );

  const updateMemorySettings = useCallback(
    (patch: Partial<MemorySettings>) => {
      commitMemory((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    },
    [commitMemory],
  );

  const addMemoryFact = useCallback(
    (text: string, pinned = true) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      commitMemory((prev) => ({
        ...prev,
        facts: [
          ...prev.facts,
          {
            id: `fact-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            text: trimmed,
            createdAt: Date.now(),
            pinned: pinned ? true : undefined,
          },
        ],
      }));
    },
    [commitMemory],
  );

  const removeMemoryFact = useCallback(
    (id: string) => {
      commitMemory((prev) => ({ ...prev, facts: prev.facts.filter((f) => f.id !== id) }));
    },
    [commitMemory],
  );

  const toggleMemoryFactPin = useCallback(
    (id: string) => {
      commitMemory((prev) => ({
        ...prev,
        facts: prev.facts.map((f) => (f.id === id ? { ...f, pinned: f.pinned ? undefined : true } : f)),
      }));
    },
    [commitMemory],
  );

  const clearMemoryFacts = useCallback(() => {
    commitMemory((prev) => ({ ...prev, facts: [] }));
  }, [commitMemory]);

  const clearMemoryProfile = useCallback(() => {
    commitMemory((prev) => ({ ...prev, profile: { preferredName: '', aboutUser: '', persona: '' } }));
  }, [commitMemory]);

  const addExtractedFacts = useCallback(
    (facts: string[]) => {
      if (facts.length === 0) return;
      commitMemory((prev) => ({ ...prev, facts: mergeFacts(prev.facts, facts) }));
    },
    [commitMemory],
  );

  const setSessionMemory = useCallback(
    (sessionID: string, patch: Partial<SessionMemory>) => {
      commitMemory((prev) => ({
        ...prev,
        sessions: {
          ...prev.sessions,
          [sessionID]: { ...(prev.sessions[sessionID] ?? {}), ...patch, updatedAt: patch.updatedAt ?? Date.now() },
        },
      }));
    },
    [commitMemory],
  );

  const clearSessionMemory = useCallback(
    (sessionID?: string) => {
      commitMemory((prev) => {
        if (!sessionID) return { ...prev, sessions: {} };
        const sessions = { ...prev.sessions };
        delete sessions[sessionID];
        return { ...prev, sessions };
      });
    },
    [commitMemory],
  );

  const refreshModels = useCallback(async () => {
    const a = adapterRef.current;
    if (!a) return;
    try {
      const res = await a.listModels();
      setModels(res.models);
      setProviderNames(res.providerNames);
    } catch (err) {
      showNotice(describeError(err));
    }
  }, [showNotice]);

  /**
   * The engine fills its model catalog a moment after it starts, so the very first `model.list`
   * right after boot can legitimately come back empty. Retry a few times instead of leaving the
   * model picker stuck at "0 modeli" until the user refreshes by hand.
   */
  const scheduleModelWarmup = useCallback(() => {
    clearModelWarmup();
    for (const delay of [2000, 6000, 15000, 40000, 90000]) {
      const timer = setTimeout(async () => {
        const a = adapterRef.current;
        if (!a || modelsRef.current.length > 0) return;
        try {
          const res = await a.listModels();
          if (res.models.length > 0) {
            setModels(res.models);
            setProviderNames(res.providerNames);
          }
        } catch {
          // the engine may be restarting; a later timer (or a manual refresh) picks it up
        }
      }, delay);
      warmupTimers.current.push(timer);
    }
  }, [clearModelWarmup]);

  const refreshCredentials = useCallback(async () => {
    const a = adapterRef.current;
    if (!a) return;
    try {
      setCredentials(await a.listCredentials());
    } catch (err) {
      showNotice(describeError(err));
    }
  }, [showNotice]);

  const teardownAdapter = useCallback(() => {
    clearModelWarmup();
    adapterRef.current?.stop();
    adapterRef.current = null;
    setAdapter(null);
    setConnection('offline');
  }, [clearModelWarmup]);

  /** Engine is up: create the adapter, start SSE, load models. */
  const onEngineUp = useCallback(
    async (snap: EngineSnapshot) => {
      teardownAdapter();
      const a = createOpenCodeAdapter({ baseUrl: snap.baseUrl, password: snap.password, fetch: STREAMING_FETCH });
      adapterRef.current = a;
      setAdapter(a);
      setEngine(snap);
      a.subscribe((event) => {
        if (event.type === 'connection.state') setConnection(event.state);
        else if (event.type === 'sessions.changed') setSessionsVersion((v) => v + 1);
      });
      a.start();
      // Arm the warmup retries before the first catalog call: on a slow first start that
      // request can take a long time, and the retries are what unstick an empty model list.
      scheduleModelWarmup();
      try {
        const res = await a.listModels();
        setModels(res.models);
        setProviderNames(res.providerNames);
        setCredentials(await a.listCredentials());
      } catch (err) {
        showNotice(describeError(err));
      }
    },
    [scheduleModelWarmup, showNotice, teardownAdapter],
  );

  const startEngine = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    setEngineBusy(true);
    setConnection('offline');
    try {
      setEngine((prev) => ({ ...prev, status: 'starting', error: undefined }));
      const snap = await startNativeEngine({ onProgress: (s) => setEngine(s) });
      await onEngineUp(snap);
    } catch (err) {
      const message = err instanceof Error ? err.message : describeError(err);
      const probed = await probeEngine().catch(() => null);
      if (probed?.status === 'running') {
        // The engine became healthy after the wait timed out — use it instead of showing an error.
        await onEngineUp(probed);
        return;
      }
      setEngine({ ...(probed ?? INITIAL_ENGINE), status: 'error', error: message });
    } finally {
      startingRef.current = false;
      setEngineBusy(false);
    }
  }, [onEngineUp]);

  const restartEngine = useCallback(async () => {
    if (startingRef.current) return;
    startingRef.current = true;
    setEngineBusy(true);
    teardownAdapter();
    try {
      const snap = await restartNativeEngine({ onProgress: (s) => setEngine(s) });
      await onEngineUp(snap);
    } catch (err) {
      const message = err instanceof Error ? err.message : describeError(err);
      const probed = await probeEngine().catch(() => null);
      setEngine({ ...(probed ?? INITIAL_ENGINE), status: 'error', error: message });
    } finally {
      startingRef.current = false;
      setEngineBusy(false);
    }
  }, [onEngineUp, teardownAdapter]);

  const stopEngine = useCallback(async () => {
    if (startingRef.current) return;
    teardownAdapter();
    setEngineBusy(true);
    try {
      await stopNativeEngine();
      setEngine({ ...INITIAL_ENGINE, status: 'stopped' });
      setModels([]);
    } finally {
      setEngineBusy(false);
    }
  }, [teardownAdapter]);

  /**
   * Writes the engine config (web search provider + optional NVIDIA NIM block) and the provider
   * keys file, then restarts a running engine so it picks the changes up.
   */
  const writeEngineFiles = useCallback(
    (provider: WebSearchProviderID, webKey: string, nimKey: string) => {
      const cleanWeb = webKey.trim();
      const cleanNim = nimKey.trim();
      writeOpenCodeConfig(buildEngineConfig({ webSearch: provider, nim: cleanNim.length > 0 }));
      writeSearchKeys({ ...webSearchKeyEnv(provider, cleanWeb), ...nimKeyEnv(cleanNim) });
    },
    [],
  );

  const saveWebSearch = useCallback(
    async (provider: WebSearchProviderID, key: string) => {
      const cleanKey = key.trim();
      writeEngineFiles(provider, cleanKey, settingsRef.current.nimKey);
      updateSettings({ webSearchProvider: provider, webSearchKey: cleanKey });
      if (engineRef.current.status === 'running') {
        await restartEngine();
      }
    },
    [restartEngine, updateSettings, writeEngineFiles],
  );

  const saveNimKey = useCallback(
    async (key: string) => {
      const cleanKey = key.trim();
      const current = settingsRef.current;
      writeEngineFiles(current.webSearchProvider, current.webSearchKey, cleanKey);
      updateSettings({ nimKey: cleanKey });
      if (engineRef.current.status === 'running') {
        await restartEngine();
        await refreshModels();
      }
    },
    [refreshModels, restartEngine, updateSettings, writeEngineFiles],
  );

  const setModelKey = useCallback((key: string) => updateSettings({ modelKey: key }), [updateSettings]);

  const saveKey = useCallback(
    async (integrationID: string, key: string) => {
      const a = adapterRef.current;
      if (!a) throw new Error('Silnik nie jest uruchomiony.');
      await a.saveKey(integrationID, key.trim());
      await refreshCredentials();
      await refreshModels();
    },
    [refreshCredentials, refreshModels],
  );

  const removeCredential = useCallback(
    async (credentialID: string) => {
      const a = adapterRef.current;
      if (!a) return;
      await a.removeCredential(credentialID);
      await refreshCredentials();
      await refreshModels();
    },
    [refreshCredentials, refreshModels],
  );

  // Boot: load settings + memory once, then bring the engine up (after memory files are written).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let loadedSettings = DEFAULT_SETTINGS;
      try {
        const raw = await AsyncStorage.getItem(SETTINGS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<Settings>;
          loadedSettings = {
            ...DEFAULT_SETTINGS,
            ...parsed,
            webSearchProvider: isWebSearchProviderID(parsed.webSearchProvider) ? parsed.webSearchProvider : DEFAULT_WEB_SEARCH_PROVIDER,
            webSearchKey: typeof parsed.webSearchKey === 'string' ? parsed.webSearchKey : '',
            nimKey: typeof parsed.nimKey === 'string' ? parsed.nimKey : '',
            localMeta: parsed.localMeta ?? {},
          };
        }
      } catch {
        // corrupted settings → defaults
      }
      let loadedMemory = DEFAULT_MEMORY;
      try {
        const rawMemory = await AsyncStorage.getItem(MEMORY_KEY);
        if (rawMemory) loadedMemory = normalizeMemoryState(JSON.parse(rawMemory));
      } catch {
        // corrupted memory → defaults
      }
      let loadedPlaces: SavedPlace[] = [];
      try {
        const rawPlaces = await AsyncStorage.getItem(PLACES_KEY);
        if (rawPlaces) loadedPlaces = normalizePlaces(JSON.parse(rawPlaces));
      } catch {
        // corrupted places → empty map
      }
      // The engine must know the web search provider, optional provider keys and the NIM
      // provider block before it starts.
      try {
        writeEngineFiles(loadedSettings.webSearchProvider, loadedSettings.webSearchKey, loadedSettings.nimKey);
      } catch (err) {
        console.warn('[eve/engine] config sync failed', err);
      }
      if (cancelled) return;
      setSettings(loadedSettings);
      setMemory(loadedMemory);
      memoryRef.current = loadedMemory;
      setPlaces(loadedPlaces);
      placesRef.current = loadedPlaces;
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the engine's global AGENTS.md / MEMORY.md in sync with the in-app memory.
  // Runs before the engine starts on boot and after every edit.
  useEffect(() => {
    if (!ready) return;
    try {
      if (memory.settings.enabled) {
        writeMemoryFile('AGENTS.md', renderAgentsMd(memory));
        writeMemoryFile('MEMORY.md', renderMemoryMd(memory));
      } else {
        deleteMemoryFile('AGENTS.md');
        deleteMemoryFile('MEMORY.md');
      }
    } catch (err) {
      console.warn('[eve/memory] file sync failed', err);
    }
  }, [ready, memory]);

  useEffect(() => {
    if (!ready) return;
    void startEngine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Reminders: restore the native alarm mirror at boot and refresh the home-screen widget.
  useEffect(() => {
    if (!ready) return;
    void syncRemindersFromStorage().then(() => refreshWidget());
  }, [ready]);

  // Update notices: one HTTPS GET to api.github.com at launch (no personal data is sent);
  // a newer release posts a local notification. Failures stay silent — manual check exists.
  useEffect(() => {
    if (!ready || !settings.notifications || !settings.notifAutoUpdateCheck) return;
    let cancelled = false;
    void (async () => {
      try {
        const check = await checkForUpdate();
        if (cancelled || check.upToDate || !check.release) return;
        if (!settingsRef.current.notifUpdates) return;
        notifyNow(
          'update',
          `Nowa wersja EVE v${check.release.version}`,
          'Dotknij, aby otworzyć aktualizację w ustawieniach.',
          'eve://settings',
        );
      } catch {
        // offline or GitHub unreachable — silent
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, settings.notifications, settings.notifAutoUpdateCheck]);

  // Coming back to the app: if the engine died in the background, bring it back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !ready || startingRef.current) return;
      if (engine.status === 'running' && adapterRef.current) return;
      void startEngine();
    });
    return () => sub.remove();
  }, [engine.status, ready, startEngine]);

  useEffect(() => {
    return () => {
      adapterRef.current?.stop();
    };
  }, []);

  const defaultModel = useMemo(() => pickDefaultModel(models, settings.modelKey), [models, settings.modelKey]);

  const engineInfo = useMemo(() => toEngineInfo(engine), [engine]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      settings,
      updateSettings,
      setLocalMeta,
      memory,
      updateMemoryProfile,
      updateMemorySettings,
      addMemoryFact,
      removeMemoryFact,
      toggleMemoryFactPin,
      clearMemoryFacts,
      clearMemoryProfile,
      addExtractedFacts,
      setSessionMemory,
      clearSessionMemory,
      places,
      savePlace,
      editPlace,
      deletePlace,
      pendingLocation,
      setPendingLocation,
      saveWebSearch,
      saveNimKey,
      engine: { ...engine, ...engineInfo },
      engineBusy,
      startEngine,
      restartEngine,
      stopEngine,
      adapter,
      connection,
      models,
      providerNames,
      credentials,
      refreshModels,
      refreshCredentials,
      defaultModel,
      setModelKey,
      saveKey,
      removeCredential,
      sessionsVersion,
      bumpSessions,
      notice,
      showNotice,
    }),
    [
      ready, settings, updateSettings, setLocalMeta, memory, updateMemoryProfile, updateMemorySettings, addMemoryFact,
      removeMemoryFact, toggleMemoryFactPin, clearMemoryFacts, clearMemoryProfile, addExtractedFacts, setSessionMemory,
      clearSessionMemory, places, savePlace, editPlace, deletePlace, pendingLocation, saveWebSearch,
      engine, engineInfo, engineBusy, startEngine, restartEngine, stopEngine,
      adapter, connection, models, providerNames, credentials, refreshModels, refreshCredentials, defaultModel, setModelKey,
      saveKey, removeCredential, sessionsVersion, bumpSessions, notice, showNotice,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
