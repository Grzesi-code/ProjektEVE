import { describe, expect, it } from 'vitest';
import { compareVersions, isCoreVersionCompatible, validateManifest, type PluginManifest } from '../src/manifest';

const VALID: PluginManifest = {
  id: 'dev.eve.plugin.fit',
  name: 'EVE Fit',
  version: '0.1.0',
  minCoreVersion: '0.7.0',
  description: 'Dziennik posiłków, plany treningowe i czat fitness.',
  permissions: ['storage', 'notifications', 'camera', 'network', 'ai', 'chat', 'widget'],
  capabilities: ['tab', 'chat'],
  tab: { label: 'Fit' },
};

describe('validateManifest', () => {
  it('accepts a complete valid manifest', () => {
    const result = validateManifest(VALID);
    expect(result.ok).toBe(true);
  });

  it('rejects non-objects and bad ids', () => {
    expect(validateManifest(null).ok).toBe(false);
    expect(validateManifest('x').ok).toBe(false);
    expect(validateManifest({ ...VALID, id: 'fit' }).ok).toBe(false);
    expect(validateManifest({ ...VALID, id: 'dev.eve.plugin.UPPER' }).ok).toBe(false);
  });

  it('rejects bad versions', () => {
    expect(validateManifest({ ...VALID, version: '1.0' }).ok).toBe(false);
    expect(validateManifest({ ...VALID, minCoreVersion: 'v0.7.0' }).ok).toBe(false);
  });

  it('rejects unknown permissions and capabilities', () => {
    expect(validateManifest({ ...VALID, permissions: ['root'] }).ok).toBe(false);
    expect(validateManifest({ ...VALID, capabilities: ['widgets'] }).ok).toBe(false);
  });

  it('requires a tab label when the tab capability is declared', () => {
    expect(validateManifest({ ...VALID, tab: undefined }).ok).toBe(false);
    expect(validateManifest({ ...VALID, tab: { label: '  ' } }).ok).toBe(false);
    expect(validateManifest({ ...VALID, capabilities: ['chat'], tab: undefined }).ok).toBe(true);
  });

  it('rejects a tab declaration without the tab capability', () => {
    expect(validateManifest({ ...VALID, capabilities: ['chat'] }).ok).toBe(false);
  });

  it('rejects an empty name or description', () => {
    expect(validateManifest({ ...VALID, name: ' ' }).ok).toBe(false);
    expect(validateManifest({ ...VALID, description: '' }).ok).toBe(false);
  });
});

describe('compareVersions / isCoreVersionCompatible', () => {
  it('orders versions numerically per segment', () => {
    expect(compareVersions('0.7.0', '0.7.0')).toBe(0);
    expect(compareVersions('0.7.1', '0.7.0')).toBe(1);
    expect(compareVersions('0.10.0', '0.9.0')).toBe(1);
    expect(compareVersions('1.0.0', '0.99.99')).toBe(1);
    expect(compareVersions('0.6.9', '0.7.0')).toBe(-1);
  });

  it('ignores prerelease suffixes', () => {
    expect(compareVersions('0.7.0-beta.1', '0.7.0')).toBe(0);
  });

  it('checks the core minimum inclusively', () => {
    expect(isCoreVersionCompatible('0.7.0', VALID)).toBe(true);
    expect(isCoreVersionCompatible('0.8.0', VALID)).toBe(true);
    expect(isCoreVersionCompatible('0.6.9', VALID)).toBe(false);
  });
});