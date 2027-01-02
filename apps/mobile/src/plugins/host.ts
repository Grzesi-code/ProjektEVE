/**
 * PluginHost implementation for the EVE app.
 *
 * Bridges the pure plugin contract (@eve/plugin-sdk) to the real host services:
 *  - storage    → AsyncStorage, every key prefixed `eve.plugins.<id>.`
 *  - notifications → the app's reminder store (settings + widget) and @eve/runtime
 *  - ai         → the OpenCode adapter (local engine); the engine may be down,
 *                 so every call resolves the adapter lazily and fails with a
 *                 clear Polish message
 *  - cards      → the shared eve-card catalog prompt from @eve/core
 *  - navigate / openChat / showNotice → expo-router + AppProvider
 *
 * The host is created once per plugin activation and stays valid across engine
 * restarts (it reads the adapter through a getter, never a captured instance).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderCardsPrompt, type ModelInfo } from '@eve/core';
import type { OpenCodeAdapter } from '@eve/opencode-adapter';
import {
  areNotificationsEnabled,
  notifyNow,
  requestNotificationPermission,
  updateProgressNotification,
} from '@eve/runtime';
import type {
  PluginHost,
  PluginManifest,
  PluginModelRef,
  PluginModelSummary,
} from '@eve/plugin-sdk';
import { addReminder, removeReminder } from '../reminders';
import {
  refreshWidget,
  setPluginWidgetDashboard,
  setPluginWidgetRows,
  takePluginWidgetActions,
} from '../widgets';

export type PluginHostDeps = {
  manifest: PluginManifest;
  coreVersion: string;
  /** Live app context (adapter, models, default model, notices). */
  getApp: () => {
    adapter: OpenCodeAdapter | null;
    models: ModelInfo[];
    defaultModel: ModelInfo | undefined;
    showNotice: (text: string | null) => void;
  };
  navigate: (path: string) => void;
  openChat: (sessionID: string) => void;
};

const ENGINE_REQUIRED = 'Akcja wymaga uruchomionego silnika EVE.';

function modelRef(info: ModelInfo | undefined): PluginModelRef | null {
  if (!info) return null;
  return { providerID: info.providerID, modelID: info.id };
}

function toSummary(info: ModelInfo): PluginModelSummary {
  return { key: info.key, name: info.name, providerName: info.providerName, free: info.free };
}

export function createPluginHost(deps: PluginHostDeps): PluginHost {
  const { manifest } = deps;
  const storagePrefix = `eve.plugins.${manifest.id}.`;

  const requireAdapter = (): OpenCodeAdapter => {
    const adapter = deps.getApp().adapter;
    if (!adapter) throw new Error(ENGINE_REQUIRED);
    return adapter;
  };

  return {
    coreVersion: deps.coreVersion,
    pluginID: manifest.id,

    storage: {
      async get<T>(key: string): Promise<T | null> {
        try {
          const raw = await AsyncStorage.getItem(storagePrefix + key);
          return raw === null ? null : (JSON.parse(raw) as T);
        } catch {
          return null;
        }
      },
      async set(key: string, value: unknown): Promise<void> {
        await AsyncStorage.setItem(storagePrefix + key, JSON.stringify(value));
      },
      async remove(key: string): Promise<void> {
        await AsyncStorage.removeItem(storagePrefix + key);
      },
      async clear(): Promise<void> {
        try {
          const keys = await AsyncStorage.getAllKeys();
          const mine = keys.filter((k) => k.startsWith(storagePrefix));
          if (mine.length > 0) await AsyncStorage.multiRemove(mine);
        } catch {
          // best effort
        }
      },
    },

    notifications: {
      areEnabled: () => areNotificationsEnabled(),
      requestPermission: () => {
        requestNotificationPermission();
      },
      notify: ({ title, body, deepLink, category }) =>
        notifyNow(category === 'coach' ? 'coach' : 'reminder', title, body, deepLink),
      scheduleReminder: ({ id, title, body, at, deepLink, category, actions, payload, snoozeMinutes }) => {
        // Goes through the app's reminder store so the reminder also appears in
        // Ustawienia → Przypomnienia and the home-screen widget.
        void addReminder({
          id: `plugin-${manifest.id}-${id}`,
          title,
          body,
          at,
          deepLink,
          createdAt: Date.now(),
          category,
          actions,
          payload,
          snoozeMinutes,
        }).then(() => refreshWidget());
        return true;
      },
      cancelReminder: (id) => {
        void removeReminder(`plugin-${manifest.id}-${id}`).then(() => refreshWidget());
        return true;
      },
      setProgress: (progress) => {
        updateProgressNotification(progress);
      },
    },

    ai: {
      async defaultModel(): Promise<PluginModelRef | null> {
        return modelRef(deps.getApp().defaultModel);
      },
      async listModels(): Promise<PluginModelSummary[]> {
        return deps.getApp().models.map(toSummary);
      },
      async generateText(prompt: string, options?: { system?: string; model?: PluginModelRef }): Promise<string> {
        const adapter = requireAdapter();
        const full = options?.system ? `${options.system}\n\n${prompt}` : prompt;
        const ref = options?.model ? { providerID: options.model.providerID, modelID: options.model.modelID } : undefined;
        return adapter.generateText(full, ref);
      },
      async generateWithImage(
        prompt: string,
        image: { base64: string; mime: string; name?: string },
        options?: { model?: PluginModelRef },
      ): Promise<string> {
        const adapter = requireAdapter();
        const ref = options?.model ? { providerID: options.model.providerID, modelID: options.model.modelID } : undefined;
        return adapter.generateWithImage(prompt, image, ref);
      },
      async createChatSession(title: string): Promise<{ sessionID: string }> {
        const adapter = requireAdapter();
        const session = await adapter.createSession(title);
        return { sessionID: session.id };
      },
      async syncChatInstructions(sessionID: string, instructions: Record<string, string>): Promise<void> {
        const adapter = requireAdapter();
        await adapter.syncSessionInstructions(sessionID, instructions);
      },
    },

    cards: {
      prompt: () => renderCardsPrompt(),
    },

    widget: {
      setRows: (rows) => {
        void setPluginWidgetRows(manifest.id, rows);
      },
      setDashboard: (dashboard) => {
        void setPluginWidgetDashboard(manifest.id, dashboard);
      },
      takeActions: async () => takePluginWidgetActions(),
    },

    navigate: (path) => {
      deps.navigate(path);
    },
    openChat: (sessionID) => {
      deps.openChat(sessionID);
    },
    showNotice: (text) => {
      deps.getApp().showNotice(text);
    },
  };
}