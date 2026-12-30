import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetch as expoFetch } from 'expo/fetch';
import type { FontScale } from '@eve/ui';
import {
  DEFAULT_MEMORY,
  defaultModel as pickDefaultModel,
  mergeFacts,
  normalizeMemoryState,
  renderAgentsMd,
  renderMemoryMd,
  type EngineStatus,
  type LocalConversationMeta,
  type MemoryProfile,
  type MemorySettings,
  type MemoryState,
  type ModelInfo,
  type SessionMemory,
} from '@eve/core';
import { createOpenCodeAdapter, describeError, type ConnectionState, type CredentialInfo, type OpenCodeAdapter } from '@eve/opencode-adapter';
import {
  deleteMemoryFile,
  probeEngine,
  restartEngine as restartNativeEngine,
  startEngine as startNativeEngine,
  stopEngine as stopNativeEngine,
  toEngineInfo,
  writeMemoryFile,
  type EngineSnapshot,
} from '@eve/runtime';

const SETTINGS_KEY = 'eve.settings.v1';
const MEMORY_KEY = 'eve.memory.v1';

export type Settings = {
  onboarded: boolean;
  fontScale: FontScale;
  modelKey?: string;
  webSearch: boolean;
  biometric: boolean;
  /** Horizontal swipe across a conversation returns to the chat list. */
  swipeBack: boolean;
  localMeta: Record<string, LocalConversationMeta>;
};

const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  fontScale: 'default',
  webSearch: true,
  biometric: false,
  swipeBack: true,
  localMeta: {},
};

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

  const [engine, setEngine] = useState<EngineSnapshot>(INITIAL_ENGINE);
  const [engineBusy, setEngineBusy] = useState(false);
  const [adapter, setAdapter] = useState<OpenCodeAdapter | null>(null);
  const [connection, setConnection] = useState<ConnectionState | 'offline'>('offline');
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [providerNames, setProviderNames] = useState<Record<string, string>>({});
  const [credentials, setCredentials] = useState<CredentialInfo[]>([]);
  const [sessionsVersion, setSessionsVersion] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const adapterRef = useRef<OpenCodeAdapter | null>(null);
  const startingRef = useRef(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    adapterRef.current?.stop();
    adapterRef.current = null;
    setAdapter(null);
    setConnection('offline');
  }, []);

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
      try {
        const res = await a.listModels();
        setModels(res.models);
        setProviderNames(res.providerNames);
        setCredentials(await a.listCredentials());
      } catch (err) {
        showNotice(describeError(err));
      }
    },
    [showNotice, teardownAdapter],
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
          loadedSettings = { ...DEFAULT_SETTINGS, ...parsed, localMeta: parsed.localMeta ?? {} };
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
      if (cancelled) return;
      setSettings(loadedSettings);
      setMemory(loadedMemory);
      memoryRef.current = loadedMemory;
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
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
      clearSessionMemory, engine, engineInfo, engineBusy, startEngine, restartEngine, stopEngine,
      adapter, connection, models, providerNames, credentials, refreshModels, refreshCredentials, defaultModel, setModelKey,
      saveKey, removeCredential, sessionsVersion, bumpSessions, notice, showNotice,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
