import Constants from 'expo-constants';
import { Directory, File as FsFile, Paths } from 'expo-file-system';
import { installApk } from '@eve/runtime';
import { GITHUB_REPO, LATEST_RELEASE_URL, isUpdateApkName, isNewerVersion } from '@eve/core';

/**
 * In-app updater: one button in Ustawienia → "Sprawdź aktualizacje" fetches the newest GitHub
 * Release, compares it with the running version, downloads the APK into the app cache (with
 * progress) and hands it to the Android system installer. The final "Install" tap is the OS
 * dialog — stock Android never allows silent sideloading.
 *
 * Privacy: the only network calls are api.github.com + the release download URL (objects on
 * GitHub's CDN). No EVE server exists; nothing else is sent anywhere.
 */

export type UpdateRelease = {
  version: string;
  tag: string;
  /** browser download URL of the arm64 APK asset */
  url: string;
  sizeBytes?: number;
  changelog?: string;
  notesUrl: string;
  publishedAt?: string;
};

export type UpdateCheck = {
  current: string;
  release?: UpdateRelease;
  upToDate: boolean;
};

type GitHubAsset = { name?: string; size?: number; browser_download_url?: string };
type GitHubRelease = {
  tag_name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  assets?: GitHubAsset[];
  prerelease?: boolean;
  draft?: boolean;
};

/** Version of the running app (app.json → versionName). */
export function currentAppVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/** Fetches the newest published release and compares it with the running version. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const res = await fetch(LATEST_RELEASE_URL, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'EVE-Assistant' },
  });
  if (!res.ok) {
    throw new Error(
      res.status === 404 ? 'Brak wydania na GitHubie (lub repozytorium jest niedostępne).' : `GitHub odpowiedział HTTP ${res.status}.`,
    );
  }
  const rel = (await res.json()) as GitHubRelease;
  if (rel.draft) throw new Error('Najnowsze wydanie jest szkicem.');
  const tag = (rel.tag_name ?? '').trim();
  const version = tag.replace(/^v/i, '');
  const apk = (rel.assets ?? []).find((a) => a.name && isUpdateApkName(a.name, version)) ?? (rel.assets ?? []).find((a) => a.name?.endsWith('-arm64.apk'));
  if (!apk?.browser_download_url) throw new Error('Wydanie nie ma APK do pobrania.');
  const release: UpdateRelease = {
    version: version || tag,
    tag: tag || version,
    url: apk.browser_download_url,
    sizeBytes: typeof apk.size === 'number' && apk.size > 0 ? apk.size : undefined,
    changelog: rel.body?.trim() || undefined,
    notesUrl: rel.html_url ?? LATEST_RELEASE_URL,
    publishedAt: rel.published_at,
  };
  const current = currentAppVersion();
  return { current, release, upToDate: !isNewerVersion(release.version, current) };
}

/**
 * Downloads the update APK into `<cache>/updates/EVE-<version>-arm64.apk` and resolves with its
 * file URI. `onProgress` receives 0–100 (or -1 when GitHub sent no Content-Length).
 */
export async function downloadUpdate(release: UpdateRelease, onProgress: (pct: number) => void): Promise<string> {
  // downloadFileAsync does not create missing parent directories, so the target folder must exist first.
  new Directory(Paths.cache, 'updates').create({ intermediates: true, idempotent: true });
  const name = `EVE-${release.version}-arm64.apk`;
  const dest = new FsFile(Paths.cache, 'updates', name);
  const file = await FsFile.downloadFileAsync(release.url, dest, {
    idempotent: true,
    onProgress: (p) => onProgress(p.totalBytes > 0 ? Math.round((p.bytesWritten / p.totalBytes) * 100) : -1),
  });
  return file.uri;
}

/** Hands the downloaded APK to the Android installer (user confirms in the system dialog). */
export function installUpdate(fileUri: string): boolean {
  return installApk(fileUri);
}

/** Human size for the UI ("112,5 MB"). */
export function formatUpdateSize(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** Repo slug shown in the UI ("Grzesi-code/ProjektEVE"). */
export const UPDATE_REPO = GITHUB_REPO;