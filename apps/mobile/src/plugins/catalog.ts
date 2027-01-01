/**
 * Built-in plugin catalog.
 *
 * The manifest of every shipped plugin is imported eagerly (pure data — no
 * React Native), so Ustawienia → Wtyczki can render the list, the permission
 * preview and the compatibility state without loading any plugin code. The
 * plugin implementation itself is loaded lazily (dynamic import) only when the
 * user installs/enables it — nothing of a disabled plugin is ever evaluated.
 */
import { EVE_FIT_MANIFEST } from '@eve/plugin-eve-fit/manifest';
import type { EvePluginModule, PluginManifest } from '@eve/plugin-sdk';

export type PluginCatalogEntry = {
  manifest: PluginManifest;
  /** expo-router tab route for plugins with the `tab` capability (file in app/(tabs)). */
  tabRoute?: string;
  /** Lazily loads the plugin implementation module. */
  load: () => Promise<EvePluginModule>;
};

export const PLUGIN_CATALOG: PluginCatalogEntry[] = [
  {
    manifest: EVE_FIT_MANIFEST,
    tabRoute: 'fit',
    load: async () => {
      const mod = await import('@eve/plugin-eve-fit');
      return mod.eveFitModule;
    },
  },
];

export function findCatalogEntry(pluginID: string): PluginCatalogEntry | undefined {
  return PLUGIN_CATALOG.find((entry) => entry.manifest.id === pluginID);
}