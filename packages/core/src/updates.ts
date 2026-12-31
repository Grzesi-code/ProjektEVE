/**
 * In-app update support (pure domain logic): version comparison + the GitHub release location.
 * The network side (fetching the release, downloading the APK, opening the installer) lives in
 * `apps/mobile/src/updater.ts`; this module only holds the parts that are testable here.
 */

/** GitHub repository whose Releases feed the in-app updater. */
export const GITHUB_REPO = 'Grzesi-code/ProjektEVE';

/** API endpoint with the newest published release. */
export const LATEST_RELEASE_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

/** "v0.6.7" / "0.6.7" / "0.6.7-beta" → [0, 6, 7] (prerelease/build suffixes ignored). */
export function parseVersion(raw: string): number[] {
  const cleaned = raw.trim().replace(/^v/i, '');
  const core = cleaned.split(/[-+]/)[0] ?? '';
  const parts = core
    .split('.')
    .filter((p) => p.length > 0)
    .map((p) => Number.parseInt(p, 10));
  return parts.map((n) => (Number.isFinite(n) && n >= 0 ? n : 0));
}

/** True when `a` is strictly newer than `b` (numeric SemVer comparison, missing parts = 0). */
export function isNewerVersion(a: string, b: string): boolean {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

/** Asset name pattern of the published APKs: `EVE-<version>-arm64.apk`. */
export function isUpdateApkName(name: string, version: string): boolean {
  return name === `EVE-${version}-arm64.apk`;
}