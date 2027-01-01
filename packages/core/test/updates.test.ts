import { describe, expect, it } from 'vitest';
import { GITHUB_REPO, LATEST_RELEASE_URL, isUpdateApkName, isNewerVersion, parseVersion } from '../src/updates';

describe('parseVersion', () => {
  it('strips the v prefix and prerelease suffixes', () => {
    expect(parseVersion('v0.6.7')).toEqual([0, 6, 7]);
    expect(parseVersion('0.6.7-beta.1')).toEqual([0, 6, 7]);
    expect(parseVersion('1.2')).toEqual([1, 2]);
  });

  it('tolates junk', () => {
    expect(parseVersion('abc')).toEqual([0]);
    expect(parseVersion('')).toEqual([]);
  });
});

describe('isNewerVersion', () => {
  it('compares numerically, not lexically', () => {
    expect(isNewerVersion('0.6.7', '0.6.6')).toBe(true);
    expect(isNewerVersion('0.6.10', '0.6.9')).toBe(true); // lexical would say false
    expect(isNewerVersion('0.10.0', '0.9.9')).toBe(true);
    expect(isNewerVersion('1.0.0', '0.99.99')).toBe(true);
  });

  it('equal or older is not newer', () => {
    expect(isNewerVersion('0.6.6', '0.6.6')).toBe(false);
    expect(isNewerVersion('0.6.5', '0.6.6')).toBe(false);
    expect(isNewerVersion('v0.6.6', '0.6.6')).toBe(false);
  });

  it('treats missing parts as zero', () => {
    expect(isNewerVersion('1', '0.9.9')).toBe(true);
    expect(isNewerVersion('0.6', '0.6.1')).toBe(false);
  });
});

describe('update assets', () => {
  it('points at the project repository', () => {
    expect(GITHUB_REPO).toBe('Grzesi-code/ProjektEVE');
    expect(LATEST_RELEASE_URL).toContain('Grzesi-code/ProjektEVE');
    expect(LATEST_RELEASE_URL.endsWith('/releases/latest')).toBe(true);
  });

  it('matches the published APK naming', () => {
    // Exact match with version (preferred)
    expect(isUpdateApkName('EVE-0.6.7-arm64.apk', '0.6.7')).toBe(true);
    // Non-APK files rejected
    expect(isUpdateApkName('EVE-0.6.7-brand.zip', '0.6.7')).toBe(false);
    // Different version rejected (exact match required for preferred pattern)
    expect(isUpdateApkName('EVE-0.6.8-arm64.apk', '0.6.7')).toBe(false);
    // Fallback: any arm64 APK accepted
    expect(isUpdateApkName('app-release-arm64.apk', '0.6.7')).toBe(true);
    expect(isUpdateApkName('myapp-arm64.apk', '0.6.7')).toBe(true);
    // Last resort: any .apk accepted
    expect(isUpdateApkName('app-release.apk', '0.6.7')).toBe(true);
    expect(isUpdateApkName('EVE-0.6.7.apk', '0.6.7')).toBe(true);
    // Non-APK rejected
    expect(isUpdateApkName('EVE-0.6.7.aab', '0.6.7')).toBe(false);
  });
});