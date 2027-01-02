import { describe, it, expect } from 'vitest';
import packageJson from '../package.json';
import { EVE_FIT_MANIFEST } from '../src/manifest';

describe('EVE Fit plugin version consistency', () => {
  it('package.json version equals manifest version', () => {
    expect(packageJson.version).toBe(EVE_FIT_MANIFEST.version);
  });
});
