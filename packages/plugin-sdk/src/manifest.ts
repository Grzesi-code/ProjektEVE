/**
 * EVE plugin manifest — the declarative part of the plugin contract.
 *
 * The manifest is pure data: the host (EVE) reads it to decide compatibility,
 * show the install consent, list permissions and register the plugin tab.
 * It never imports React Native or any runtime code.
 */

/** Known permission ids. Unknown permissions fail manifest validation. */
export const PLUGIN_PERMISSIONS = [
  /** Local key-value storage and the plugin database in the app's private dir. */
  'storage',
  /** Local notifications and reminders (system notification channels). */
  'notifications',
  /** Camera / photo library access (meal photos). */
  'camera',
  /** Outbound HTTPS to approved product databases (e.g. Open Food Facts). */
  'network',
  /** One-shot model calls through the local engine (vision, summaries). */
  'ai',
  /** Dedicated plugin conversations in the shared chat engine. */
  'chat',
  /** Contribution rows and dashboard snapshot in the EVE home-screen widgets. */
  'widget',
] as const;

export type PluginPermission = (typeof PLUGIN_PERMISSIONS)[number];

/** What the plugin may register in the host UI. */
export const PLUGIN_CAPABILITIES = ['tab', 'chat'] as const;

export type PluginCapability = (typeof PLUGIN_CAPABILITIES)[number];

export type PluginManifest = {
  /** Stable reverse-domain id, e.g. `dev.eve.plugin.fit`. Never changes after release. */
  id: string;
  /** User-facing name shown in Ustawienia → Wtyczki. */
  name: string;
  /** Plugin version, SemVer `X.Y.Z`. */
  version: string;
  /** Minimum EVE core version the plugin works with, SemVer `X.Y.Z`. */
  minCoreVersion: string;
  /** Short one-line description for the install consent. */
  description: string;
  permissions: PluginPermission[];
  capabilities: PluginCapability[];
  /** Bottom-navigation tab registration; required when capabilities include `tab`. */
  tab?: { label: string };
};

const PLUGIN_ID = /^dev\.eve\.plugin\.[a-z0-9][a-z0-9-]*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

/**
 * Validates an unknown object as a plugin manifest. Returns the narrowed
 * manifest or a Polish error message describing the first problem found.
 */
export function validateManifest(input: unknown): { ok: true; manifest: PluginManifest } | { ok: false; error: string } {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Manifest musi być obiektem.' };
  }
  const m = input as Record<string, unknown>;
  if (typeof m.id !== 'string' || !PLUGIN_ID.test(m.id)) {
    return { ok: false, error: 'Nieprawidłowe id pluginu (oczekiwano formatu dev.eve.plugin.<nazwa>).' };
  }
  if (typeof m.name !== 'string' || m.name.trim().length === 0) {
    return { ok: false, error: 'Manifest nie zawiera nazwy pluginu.' };
  }
  if (typeof m.version !== 'string' || !SEMVER.test(m.version)) {
    return { ok: false, error: 'Nieprawidłowa wersja pluginu (oczekiwano SemVer X.Y.Z).' };
  }
  if (typeof m.minCoreVersion !== 'string' || !SEMVER.test(m.minCoreVersion)) {
    return { ok: false, error: 'Nieprawidłowa minimalna wersja EVE (oczekiwano SemVer X.Y.Z).' };
  }
  if (typeof m.description !== 'string' || m.description.trim().length === 0) {
    return { ok: false, error: 'Manifest nie zawiera opisu pluginu.' };
  }
  if (!isStringArray(m.permissions) || !m.permissions.every((p): p is PluginPermission => (PLUGIN_PERMISSIONS as readonly string[]).includes(p))) {
    return { ok: false, error: 'Manifest zawiera nieznane uprawnienia.' };
  }
  if (!isStringArray(m.capabilities) || !m.capabilities.every((c): c is PluginCapability => (PLUGIN_CAPABILITIES as readonly string[]).includes(c))) {
    return { ok: false, error: 'Manifest zawiera nieznane możliwości pluginu.' };
  }
  const caps = m.capabilities as PluginCapability[];
  if (caps.includes('tab')) {
    const tab = m.tab as Record<string, unknown> | undefined;
    if (!tab || typeof tab.label !== 'string' || tab.label.trim().length === 0) {
      return { ok: false, error: 'Plugin z możliwością „tab” musi zadeklarować etykietę zakładki.' };
    }
  } else if (m.tab !== undefined) {
    return { ok: false, error: 'Zakładka wymaga możliwości „tab” w manifestie.' };
  }
  return { ok: true, manifest: m as unknown as PluginManifest };
}

/** SemVer compare: -1 when a < b, 0 when equal, 1 when a > b. Prerelease suffixes are ignored. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

/** True when the running core version satisfies the manifest minimum. */
export function isCoreVersionCompatible(coreVersion: string, manifest: PluginManifest): boolean {
  return compareVersions(coreVersion, manifest.minCoreVersion) >= 0;
}