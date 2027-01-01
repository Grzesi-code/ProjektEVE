/**
 * Plugin lifecycle provider (host side).
 *
 * Owns the persisted registry (driven by Ustawienia → Wtyczki), lazily loads
 * plugin modules (dynamic import — nothing of a disabled plugin is evaluated),
 * activates them with a scoped PluginHost and exposes the active tab screens
 * for the bottom navigation.
 *
 * Lifecycle: install (consent + activate) → enabled/disabled (de)activate →
 * uninstall (the plugin wipes its own data, the host drops the record).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import Constants from 'expo-constants';
import { useRouter, type Href } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  isCoreVersionCompatible,
  installPlugin,
  normalizeRegistry,
  setPluginEnabled,
  uninstallPlugin,
  type EvePlugin,
  type PluginActivation,
  type PluginHost,
  type PluginManifest,
  type PluginPermission,
  type PluginRegistry,
} from '@eve/plugin-sdk';
import { useApp } from '../state/AppProvider';
import { createPluginHost } from './host';
import { PLUGIN_CATALOG, findCatalogEntry } from './catalog';

const REGISTRY_KEY = 'eve.plugins.v1';

type ActivationRecord = {
  plugin: EvePlugin;
  activation: PluginActivation;
  host: PluginHost;
};

type PluginsContextValue = {
  /** registry has been loaded from storage */
  ready: boolean;
  registry: PluginRegistry;
  /** Installs after the user confirmed permissions; activates immediately. */
  install: (pluginID: string, grantedPermissions: PluginPermission[]) => Promise<{ ok: boolean; error?: string }>;
  /** Deactivates, lets the plugin wipe its data, drops the record. */
  uninstall: (pluginID: string) => Promise<void>;
  setEnabled: (pluginID: string, enabled: boolean) => Promise<void>;
  /** Tab screen of an activated plugin (host already bound), or null while not visible. */
  getScreenForTabRoute: (tabRoute: string) => ComponentType | null;
  /** True when the plugin is enabled, declares a tab and its screen is ready. */
  isTabVisible: (pluginID: string) => boolean;
};

const PluginsContext = createContext<PluginsContextValue | null>(null);

export function usePlugins(): PluginsContextValue {
  const ctx = useContext(PluginsContext);
  if (!ctx) throw new Error('usePlugins must be used inside <PluginProvider>');
  return ctx;
}

const CORE_VERSION = Constants.expoConfig?.version ?? '0.0.0';

export function PluginProvider({ children }: { children: ReactNode }) {
  const app = useApp();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [registry, setRegistry] = useState<PluginRegistry>({});
  /** Bumped whenever an activation appears/disappears so consumers re-render. */
  const [activationVersion, setActivationVersion] = useState(0);
  /** pluginID → live activation (module loaded, resources open) */
  const activationsRef = useRef<Map<string, ActivationRecord>>(new Map());
  /** pluginID → stable wrapper component (recreated only when the activation changes) */
  const boundScreensRef = useRef<Map<string, { version: number; Component: ComponentType }>>(new Map());

  // Keep the latest app context for hosts created earlier (engine restarts).
  const appRef = useRef(app);
  appRef.current = app;
  const routerRef = useRef(router);
  routerRef.current = router;

  const makeHost = useCallback((manifest: PluginManifest): PluginHost => {
    return createPluginHost({
      manifest,
      coreVersion: CORE_VERSION,
      getApp: () => {
        const current = appRef.current;
        return {
          adapter: current.adapter,
          models: current.models,
          defaultModel: current.defaultModel,
          showNotice: current.showNotice,
        };
      },
      navigate: (path) => {
        void routerRef.current.push(path as Href);
      },
      openChat: (sessionID) => {
        void routerRef.current.push(`/chat/${sessionID}` as Href);
      },
    });
  }, []);

  const persist = useCallback((next: PluginRegistry) => {
    setRegistry(next);
    void AsyncStorage.setItem(REGISTRY_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  /** Loads the module and activates the plugin; stores the live record. */
  const activate = useCallback(
    async (pluginID: string): Promise<ActivationRecord | null> => {
      const entry = findCatalogEntry(pluginID);
      if (!entry) return null;
      const existing = activationsRef.current.get(pluginID);
      if (existing) return existing;
      const module = await entry.load();
      const plugin = module.createPlugin();
      const host = makeHost(plugin.manifest);
      const activation = await plugin.activate(host);
      const record: ActivationRecord = { plugin, activation, host };
      activationsRef.current.set(pluginID, record);
      setActivationVersion((v) => v + 1);
      return record;
    },
    [makeHost],
  );

  const deactivate = useCallback(async (pluginID: string) => {
    const record = activationsRef.current.get(pluginID);
    activationsRef.current.delete(pluginID);
    if (record) {
      try {
        await record.plugin.deactivate?.();
      } catch {
        // deactivation must never brick the app
      }
      setActivationVersion((v) => v + 1);
    }
  }, []);

  // Boot: load the registry and activate everything that is enabled.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let loaded: PluginRegistry = {};
      try {
        const raw = await AsyncStorage.getItem(REGISTRY_KEY);
        if (raw) {
          loaded = normalizeRegistry(JSON.parse(raw) as unknown, PLUGIN_CATALOG.map((entry) => entry.manifest));
        }
      } catch {
        loaded = {};
      }
      if (cancelled) return;
      // Disable records whose plugin is incompatible with this core version.
      let current = loaded;
      for (const [id, record] of Object.entries(loaded)) {
        if (!isCoreVersionCompatible(CORE_VERSION, record.manifest)) {
          current = setPluginEnabled(current, id, false);
        }
      }
      setRegistry(current);
      setReady(true);
      for (const [id, record] of Object.entries(current)) {
        if (!record.enabled || cancelled) continue;
        try {
          await activate(id);
        } catch {
          // A plugin that fails to activate is disabled, not fatal.
          current = setPluginEnabled(current, id, false);
          persist(current);
          appRef.current.showNotice(`Wtyczka „${record.manifest.name}” nie uruchomiła się i została wyłączona.`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const install = useCallback(
    async (pluginID: string, grantedPermissions: PluginPermission[]) => {
      const entry = findCatalogEntry(pluginID);
      if (!entry) return { ok: false, error: 'Nieznana wtyczka.' };
      if (!isCoreVersionCompatible(CORE_VERSION, entry.manifest)) {
        return { ok: false, error: `Wtyczka wymaga nowszej wersji EVE (min. ${entry.manifest.minCoreVersion}).` };
      }
      if (registry[pluginID]) return { ok: true };
      try {
        await activate(pluginID);
      } catch {
        return { ok: false, error: 'Nie udało się uruchomić wtyczki.' };
      }
      const result = installPlugin(registry, entry.manifest, grantedPermissions, Date.now());
      if (!result.ok) return { ok: false, error: result.error };
      persist(result.registry);
      return { ok: true };
    },
    [activate, persist, registry],
  );

  const uninstall = useCallback(
    async (pluginID: string) => {
      // Drop the record FIRST so the UI unmounts the plugin screen before its
      // data is wiped (the screen itself also guards against a closed database).
      persist(uninstallPlugin(registry, pluginID));
      const record = activationsRef.current.get(pluginID);
      if (record) {
        try {
          await record.plugin.uninstall?.(record.host);
        } catch {
          // data wipe is best effort; the record is dropped regardless
        }
        await deactivate(pluginID);
      }
    },
    [deactivate, persist, registry],
  );

  const setEnabled = useCallback(
    async (pluginID: string, enabled: boolean) => {
      const record = registry[pluginID];
      if (!record) return;
      if (enabled) {
        try {
          await activate(pluginID);
        } catch {
          appRef.current.showNotice('Nie udało się uruchomić wtyczki.');
          return;
        }
        persist(setPluginEnabled(registry, pluginID, true));
      } else {
        // Update the registry FIRST so the tab unmounts before resources close.
        persist(setPluginEnabled(registry, pluginID, false));
        await deactivate(pluginID);
      }
    },
    [activate, deactivate, persist, registry],
  );

  const getScreenForTabRoute = useCallback(
    (tabRoute: string): ComponentType | null => {
      const entry = PLUGIN_CATALOG.find((candidate) => candidate.tabRoute === tabRoute);
      if (!entry) return null;
      const record = registry[entry.manifest.id];
      if (!record?.enabled || !record.manifest.tab) return null;
      const activation = activationsRef.current.get(entry.manifest.id);
      const screen = activation?.activation.TabScreen;
      if (!screen) return null;
      // The wrapper must keep a stable identity between renders, otherwise the
      // plugin screen remounts (and loses its internal state) on every render.
      const cached = boundScreensRef.current.get(entry.manifest.id);
      if (cached && cached.version === activationVersion) return cached.Component;
      const host = activation.host;
      const Bound = function PluginTabScreen() {
        return <ScreenComponent Component={screen} host={host} />;
      };
      boundScreensRef.current.set(entry.manifest.id, { version: activationVersion, Component: Bound });
      return Bound;
    },
    // activationVersion forces a fresh wrapper after activations change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registry, activationVersion],
  );

  const isTabVisible = useCallback(
    (pluginID: string): boolean => {
      const record = registry[pluginID];
      if (!record?.enabled || !record.manifest.tab) return false;
      const activation = activationsRef.current.get(pluginID);
      return Boolean(activation?.activation.TabScreen);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [registry, activationVersion],
  );

  const value = useMemo<PluginsContextValue>(
    () => ({ ready, registry, install, uninstall, setEnabled, getScreenForTabRoute, isTabVisible }),
    [ready, registry, install, uninstall, setEnabled, getScreenForTabRoute, isTabVisible],
  );

  return <PluginsContext.Provider value={value}>{children}</PluginsContext.Provider>;
}

/** Renders the plugin's tab screen with its bound host. */
function ScreenComponent({ Component, host }: { Component: ComponentType<{ host: PluginHost }>; host: PluginHost }) {
  return <Component host={host} />;
}