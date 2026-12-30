/**
 * EVE storage/data panel domain logic.
 *
 * The Android runtime walks the app's private storage and returns a flat list of
 * `{ path, bytes }` entries (`files/...`, `cache/...`, `databases/...`, ...). Everything here
 * is pure so it can be unit-tested without a device: classifying paths into the categories
 * shown in the panel, aggregating sizes and humanising bytes.
 */

export type StorageCategoryId = 'history' | 'cache' | 'models' | 'engine' | 'logs' | 'keys' | 'memory' | 'app';

/** Order in which categories appear in the panel (biggest user-facing things first). */
export const STORAGE_CATEGORY_ORDER: StorageCategoryId[] = [
  'history',
  'cache',
  'models',
  'engine',
  'logs',
  'keys',
  'memory',
  'app',
];

export type StorageFileEntry = { path: string; bytes: number };

export type StorageCategorySummary = {
  id: StorageCategoryId;
  bytes: number;
  fileCount: number;
  /** files sorted from biggest to smallest */
  files: StorageFileEntry[];
};

export type StorageBreakdown = {
  /** everything in the app's private data directories (files, cache, databases, prefs) */
  dataBytes: number;
  /** installed APK size (read-only, counts towards the app footprint on the phone) */
  apkBytes: number;
  /** extracted native libraries (libopencode.so, libripgrep.so, RN libs) */
  nativeLibBytes: number;
  /** dataBytes + apkBytes + nativeLibBytes */
  totalBytes: number;
  /** true when the native scan hit its entry cap; totals are then a lower bound */
  truncated: boolean;
  categories: StorageCategorySummary[];
};

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
}

/** Mirrors `EveRuntimeModule.isModelPath`: a path segment starting with "models" (models.json, models/, models-v2…). */
export function isModelStoragePath(relativePath: string): boolean {
  return normalizePath(relativePath)
    .split('/')
    .some((segment) => /^models(\.|$)/i.test(segment));
}

function engineCategory(rel: string): StorageCategoryId {
  const base = rel.split('/').pop() ?? '';
  if (/(^|\/)auth\.json$/i.test(rel)) return 'keys';
  if (rel === 'home/.config/opencode/AGENTS.md' || rel === 'home/.config/opencode/MEMORY.md') return 'memory';
  if (isModelStoragePath(rel) && rel.startsWith('home/.cache/')) return 'models';
  if (rel === 'engine.log' || rel.startsWith('engine.log') || /(^|\/)logs?\//i.test(rel)) return 'logs';
  if (rel.startsWith('home/.cache/') || rel.startsWith('tmp/')) return 'cache';
  const shareRel = rel.startsWith('home/.local/share/opencode/') ? rel.slice('home/.local/share/opencode/'.length) : rel;
  if (/^(storage|project|snapshot|tool-output)(\/|$)/i.test(shareRel)) return 'history';
  if (/\.(db|sqlite)(-wal|-shm|-journal)?$/i.test(base)) return 'history';
  return 'engine';
}

/**
 * Assigns a stored file (path relative to the app data root, e.g. `files/engine/home/...`)
 * to one of the panel categories.
 */
export function classifyStoragePath(path: string): StorageCategoryId {
  const normalized = normalizePath(path);
  if (normalized.startsWith('files/engine/')) {
    return engineCategory(normalized.slice('files/engine/'.length));
  }
  if (normalized.startsWith('cache/')) {
    const rel = normalized.slice('cache/'.length);
    return isModelStoragePath(rel) ? 'models' : 'cache';
  }
  if (normalized.startsWith('code_cache/')) {
    const rel = normalized.slice('code_cache/'.length);
    return isModelStoragePath(rel) ? 'models' : 'cache';
  }
  // databases/ (AsyncStorage: settings, memory JSON, chat metadata), shared_prefs/, no_backup/, other files/
  return 'app';
}

export type StorageBreakdownInput = {
  files: StorageFileEntry[];
  apkBytes?: number;
  nativeLibBytes?: number;
  truncated?: boolean;
};

/** Aggregates raw file sizes into the panel's categories and totals. */
export function buildStorageBreakdown(input: StorageBreakdownInput): StorageBreakdown {
  const buckets = new Map<StorageCategoryId, StorageFileEntry[]>();
  for (const id of STORAGE_CATEGORY_ORDER) buckets.set(id, []);
  let dataBytes = 0;
  for (const file of input.files) {
    const bytes = Number.isFinite(file.bytes) && file.bytes > 0 ? Math.floor(file.bytes) : 0;
    const path = normalizePath(file.path);
    if (!path) continue;
    dataBytes += bytes;
    buckets.get(classifyStoragePath(path))!.push({ path, bytes });
  }
  const categories: StorageCategorySummary[] = STORAGE_CATEGORY_ORDER.map((id) => {
    const entries = buckets.get(id)!.sort((a, b) => b.bytes - a.bytes || a.path.localeCompare(b.path));
    return {
      id,
      bytes: entries.reduce((sum, e) => sum + e.bytes, 0),
      fileCount: entries.length,
      files: entries,
    };
  });
  const apkBytes = Math.max(0, Math.floor(input.apkBytes ?? 0));
  const nativeLibBytes = Math.max(0, Math.floor(input.nativeLibBytes ?? 0));
  return {
    dataBytes,
    apkBytes,
    nativeLibBytes,
    totalBytes: dataBytes + apkBytes + nativeLibBytes,
    truncated: Boolean(input.truncated),
    categories,
  };
}

/** Human-readable size in Polish notation (comma decimal separator), e.g. `106,9 MB`. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
  let value = Math.floor(bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  if (unit === 0) return `${value} B`;
  const rounded = value.toFixed(1).replace('.', ',');
  return `${rounded.endsWith(',0') ? rounded.slice(0, -2) : rounded} ${units[unit]}`;
}
