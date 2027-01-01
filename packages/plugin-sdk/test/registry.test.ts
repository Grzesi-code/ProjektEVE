import { describe, expect, it } from 'vitest';
import {
  activePluginIDs,
  EMPTY_REGISTRY,
  hasVisibleTab,
  installPlugin,
  missingPermissions,
  normalizeRegistry,
  setPluginEnabled,
  uninstallPlugin,
  type PluginRegistry,
} from '../src/registry';
import type { PluginManifest } from '../src/manifest';

const FIT: PluginManifest = {
  id: 'dev.eve.plugin.fit',
  name: 'EVE Fit',
  version: '0.1.0',
  minCoreVersion: '0.7.0',
  description: 'Fit',
  permissions: ['storage', 'camera'],
  capabilities: ['tab'],
  tab: { label: 'Fit' },
};

const OTHER: PluginManifest = {
  ...FIT,
  id: 'dev.eve.plugin.other',
  name: 'Astra',
  tab: undefined,
  capabilities: ['chat'],
};

describe('installPlugin', () => {
  it('installs an enabled record with granted permissions', () => {
    const result = installPlugin(EMPTY_REGISTRY, FIT, ['storage'], 1000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.registry[FIT.id]!.enabled).toBe(true);
    expect(result.registry[FIT.id]!.installedAt).toBe(1000);
    expect(result.registry[FIT.id]!.grantedPermissions).toEqual(['storage']);
  });

  it('is idempotent for an already installed plugin', () => {
    const first = installPlugin(EMPTY_REGISTRY, FIT, ['storage'], 1000);
    if (!first.ok) throw new Error('install failed');
    const second = installPlugin(first.registry, FIT, [], 2000);
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.registry[FIT.id]!.installedAt).toBe(1000);
  });
});

describe('setPluginEnabled / uninstallPlugin', () => {
  it('toggles enabled without touching other fields', () => {
    const installed = installPlugin(EMPTY_REGISTRY, FIT, ['storage'], 1000);
    if (!installed.ok) throw new Error('install failed');
    const off = setPluginEnabled(installed.registry, FIT.id, false);
    expect(off[FIT.id]!.enabled).toBe(false);
    expect(off[FIT.id]!.installedAt).toBe(1000);
    const on = setPluginEnabled(off, FIT.id, true);
    expect(on[FIT.id]!.enabled).toBe(true);
  });

  it('ignores unknown ids and no-op transitions', () => {
    expect(setPluginEnabled(EMPTY_REGISTRY, 'nope', true)).toBe(EMPTY_REGISTRY);
    const installed = installPlugin(EMPTY_REGISTRY, FIT, [], 1);
    if (!installed.ok) throw new Error('install failed');
    expect(setPluginEnabled(installed.registry, FIT.id, true)).toBe(installed.registry);
    expect(uninstallPlugin(EMPTY_REGISTRY, 'nope')).toBe(EMPTY_REGISTRY);
  });

  it('removes the record on uninstall', () => {
    const installed = installPlugin(EMPTY_REGISTRY, FIT, [], 1);
    if (!installed.ok) throw new Error('install failed');
    expect(uninstallPlugin(installed.registry, FIT.id)[FIT.id]).toBeUndefined();
  });
});

describe('queries', () => {
  it('lists active plugins sorted by name', () => {
    const first = installPlugin(EMPTY_REGISTRY, OTHER, [], 1);
    if (!first.ok) throw new Error('install failed');
    const second = installPlugin(first.registry, FIT, [], 2);
    if (!second.ok) throw new Error('install failed');
    let reg: PluginRegistry = setPluginEnabled(second.registry, OTHER.id, false);
    expect(activePluginIDs(reg)).toEqual([FIT.id]);
    reg = setPluginEnabled(reg, OTHER.id, true);
    expect(activePluginIDs(reg)).toEqual([OTHER.id, FIT.id]);
  });

  it('reports tab visibility only for enabled tab plugins', () => {
    const installed = installPlugin(EMPTY_REGISTRY, FIT, [], 1);
    if (!installed.ok) throw new Error('install failed');
    expect(hasVisibleTab(installed.registry, FIT.id)).toBe(true);
    expect(hasVisibleTab(setPluginEnabled(installed.registry, FIT.id, false), FIT.id)).toBe(false);
    expect(hasVisibleTab(installed.registry, OTHER.id)).toBe(false);
    expect(hasVisibleTab(installed.registry, 'ghost')).toBe(false);
  });

  it('computes missing permissions against the current manifest', () => {
    const installed = installPlugin(EMPTY_REGISTRY, FIT, ['storage'], 1);
    if (!installed.ok) throw new Error('install failed');
    const updated: PluginManifest = { ...FIT, permissions: ['storage', 'camera', 'network'] };
    expect(missingPermissions(installed.registry, updated)).toEqual(['camera', 'network']);
    // Only `storage` was granted at install; FIT also asks for `camera`.
    expect(missingPermissions(installed.registry, FIT)).toEqual(['camera']);
    expect(missingPermissions(installed.registry, OTHER)).toEqual([]);
  });
});

describe('normalizeRegistry', () => {
  it('drops malformed records and keeps valid ones', () => {
    const installed = installPlugin(EMPTY_REGISTRY, FIT, ['storage'], 1);
    if (!installed.ok) throw new Error('install failed');
    const raw = {
      ...installed.registry,
      broken: { manifest: FIT, installedAt: 'x', enabled: true },
      'dev.eve.plugin.mismatch': { manifest: OTHER, installedAt: 2, enabled: true },
      nullish: null,
    };
    const reg = normalizeRegistry(raw);
    expect(Object.keys(reg)).toEqual([FIT.id]);
    expect(reg[FIT.id]!.grantedPermissions).toEqual(['storage']);
  });

  it('repairs the manifest snapshot from known manifests', () => {
    const reg = normalizeRegistry({ [FIT.id]: { installedAt: 5, enabled: false } }, [FIT]);
    expect(reg[FIT.id]!.manifest.name).toBe('EVE Fit');
    expect(reg[FIT.id]!.enabled).toBe(false);
  });

  it('returns an empty registry for corrupted input', () => {
    expect(normalizeRegistry('nonsense')).toEqual({});
    expect(normalizeRegistry(null)).toEqual({});
    expect(normalizeRegistry([])).toEqual({});
  });
});