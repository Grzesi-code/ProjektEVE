/**
 * Plugin registry — pure state machine for install / enable / disable / uninstall.
 *
 * The host persists the registry (one JSON blob under a settings key) and drives
 * every transition through these functions so the rules live in one place and
 * can be unit-tested without a device.
 */
import type { PluginManifest, PluginPermission } from './manifest';

/** Persisted per-plugin state. */
export type PluginRecord = {
  /** Manifest snapshot at install time (the settings screen shows it without loading the plugin). */
  manifest: PluginManifest;
  /** Epoch ms of the install consent. */
  installedAt: number;
  /** True while the plugin is active (tab visible, resources may be held). */
  enabled: boolean;
  /** Permissions the user actually confirmed (subset of the manifest at install time). */
  grantedPermissions: PluginPermission[];
};

export type PluginRegistry = Record<string, PluginRecord>;

export const EMPTY_REGISTRY: PluginRegistry = {};

/**
 * Parses an unknown persisted value into a registry. Unknown plugin ids and
 * malformed records are dropped; a corrupted store yields an empty registry
 * instead of crashing the app.
 */
export function normalizeRegistry(input: unknown, knownManifests: PluginManifest[] = []): PluginRegistry {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const byId = new Map<string, PluginManifest>();
  for (const m of knownManifests) byId.set(m.id, m);
  const out: PluginRegistry = {};
  for (const [id, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue;
    const rec = raw as Record<string, unknown>;
    const manifest = (rec.manifest ?? byId.get(id)) as PluginManifest | undefined;
    if (!manifest || typeof manifest.id !== 'string' || manifest.id !== id) continue;
    if (typeof rec.installedAt !== 'number' || !Number.isFinite(rec.installedAt)) continue;
    const granted = Array.isArray(rec.grantedPermissions)
      ? (rec.grantedPermissions as unknown[]).filter((p): p is PluginPermission => typeof p === 'string')
      : manifest.permissions;
    out[id] = {
      manifest,
      installedAt: rec.installedAt,
      enabled: rec.enabled === true,
      grantedPermissions: granted,
    };
  }
  return out;
}

export type InstallResult = { ok: true; registry: PluginRegistry } | { ok: false; error: string };

/**
 * Installs a plugin after the user confirmed its permissions. Installing an
 * already-installed plugin is a no-op success (idempotent).
 */
export function installPlugin(
  registry: PluginRegistry,
  manifest: PluginManifest,
  grantedPermissions: PluginPermission[],
  now: number,
): InstallResult {
  if (registry[manifest.id]) return { ok: true, registry };
  return {
    ok: true,
    registry: {
      ...registry,
      [manifest.id]: {
        manifest,
        installedAt: now,
        enabled: true,
        grantedPermissions: [...grantedPermissions],
      },
    },
  };
}

/** Enables or disables an installed plugin. Unknown ids are ignored. */
export function setPluginEnabled(registry: PluginRegistry, pluginID: string, enabled: boolean): PluginRegistry {
  const rec = registry[pluginID];
  if (!rec || rec.enabled === enabled) return registry;
  return { ...registry, [pluginID]: { ...rec, enabled } };
}

/** Removes a plugin record entirely (data cleanup is the plugin's `uninstall` hook). */
export function uninstallPlugin(registry: PluginRegistry, pluginID: string): PluginRegistry {
  if (!registry[pluginID]) return registry;
  const next = { ...registry };
  delete next[pluginID];
  return next;
}

/** Ids of plugins that are installed and enabled, sorted by display name. */
export function activePluginIDs(registry: PluginRegistry): string[] {
  return Object.values(registry)
    .filter((rec) => rec.enabled)
    .sort((a, b) => a.manifest.name.localeCompare(b.manifest.name, 'pl'))
    .map((rec) => rec.manifest.id);
}

/** True when the plugin is installed and enabled and declares a tab. */
export function hasVisibleTab(registry: PluginRegistry, pluginID: string): boolean {
  const rec = registry[pluginID];
  return Boolean(rec?.enabled && rec.manifest.tab);
}

/** Permission ids a record still needs but was not granted (host re-check on update). */
export function missingPermissions(registry: PluginRegistry, manifest: PluginManifest): PluginPermission[] {
  const rec = registry[manifest.id];
  if (!rec) return [];
  return manifest.permissions.filter((p) => !rec.grantedPermissions.includes(p));
}