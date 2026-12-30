import { describe, expect, it } from 'vitest';
import {
  buildStorageBreakdown,
  classifyStoragePath,
  formatBytes,
  isModelStoragePath,
  STORAGE_CATEGORY_ORDER,
} from '../src/storage';

describe('storage path classification', () => {
  it('puts chat storage, project data and SQLite databases into history', () => {
    expect(classifyStoragePath('files/engine/home/.local/share/opencode/storage/session/a.json')).toBe('history');
    expect(classifyStoragePath('files/engine/home/.local/share/opencode/project/p1/data.json')).toBe('history');
    expect(classifyStoragePath('files/engine/home/.local/share/opencode/opencode.db')).toBe('history');
    expect(classifyStoragePath('files/engine/home/.local/share/opencode/opencode.db-wal')).toBe('history');
    expect(classifyStoragePath('files/engine/home/.local/share/opencode/snapshot/abc')).toBe('history');
  });

  it('separates keys, memory files, logs, cache and engine files', () => {
    expect(classifyStoragePath('files/engine/home/.local/share/opencode/auth.json')).toBe('keys');
    expect(classifyStoragePath('files/engine/home/.config/opencode/AGENTS.md')).toBe('memory');
    expect(classifyStoragePath('files/engine/home/.config/opencode/MEMORY.md')).toBe('memory');
    expect(classifyStoragePath('files/engine/engine.log')).toBe('logs');
    expect(classifyStoragePath('files/engine/engine.log.1')).toBe('logs');
    expect(classifyStoragePath('files/engine/home/.local/share/opencode/log/2026-12-30.log')).toBe('logs');
    expect(classifyStoragePath('files/engine/home/.cache/opencode/bin/rg')).toBe('cache');
    expect(classifyStoragePath('files/engine/tmp/foo.bin')).toBe('cache');
    expect(classifyStoragePath('files/engine/work/notes.txt')).toBe('engine');
    expect(classifyStoragePath('files/engine/home/.config/opencode/opencode.json')).toBe('engine');
  });

  it('treats models caches as models, both in cache dirs and in the engine cache', () => {
    expect(isModelStoragePath('opencode/models.json')).toBe(true);
    expect(isModelStoragePath('opencode/models/qwen.gguf')).toBe(true);
    expect(isModelStoragePath('opencode/bin/models-helper')).toBe(false);
    expect(classifyStoragePath('cache/opencode/models.json')).toBe('models');
    expect(classifyStoragePath('files/engine/home/.cache/opencode/models.json')).toBe('models');
    expect(classifyStoragePath('cache/opencode/blobs/abc')).toBe('cache');
    expect(classifyStoragePath('code_cache/foo.dex')).toBe('cache');
  });

  it('puts AsyncStorage databases, prefs and other app files into app data', () => {
    expect(classifyStoragePath('databases/RKStorage')).toBe('app');
    expect(classifyStoragePath('shared_prefs/dev.eve.assistant_preferences.xml')).toBe('app');
    expect(classifyStoragePath('no_backup/foo')).toBe('app');
    expect(classifyStoragePath('files/expo/thing')).toBe('app');
  });

  it('normalises Windows separators and duplicate slashes', () => {
    expect(classifyStoragePath('files\\engine\\tmp\\x')).toBe('cache');
    expect(classifyStoragePath('/files//engine/tmp/x')).toBe('cache');
  });
});

describe('storage breakdown', () => {
  it('aggregates sizes per category in the display order, with files sorted by size', () => {
    const breakdown = buildStorageBreakdown({
      files: [
        { path: 'files/engine/engine.log', bytes: 100 },
        { path: 'files/engine/home/.local/share/opencode/storage/a.json', bytes: 300 },
        { path: 'files/engine/home/.local/share/opencode/storage/b.json', bytes: 700 },
        { path: 'databases/RKStorage', bytes: 50 },
        { path: 'files/engine/home/.local/share/opencode/auth.json', bytes: 10 },
      ],
      apkBytes: 1000,
      nativeLibBytes: 200,
    });
    expect(breakdown.categories.map((c) => c.id)).toEqual(STORAGE_CATEGORY_ORDER);
    const history = breakdown.categories.find((c) => c.id === 'history')!;
    expect(history.bytes).toBe(1000);
    expect(history.fileCount).toBe(2);
    expect(history.files.map((f) => f.bytes)).toEqual([700, 300]);
    expect(breakdown.dataBytes).toBe(1160);
    expect(breakdown.totalBytes).toBe(1160 + 1000 + 200);
    expect(breakdown.truncated).toBe(false);
    // categories without files are still present with zeros
    expect(breakdown.categories.find((c) => c.id === 'models')).toMatchObject({ bytes: 0, fileCount: 0, files: [] });
  });

  it('ignores invalid sizes and keeps negative totals at zero', () => {
    const breakdown = buildStorageBreakdown({ files: [{ path: 'cache/x', bytes: -5 }, { path: '', bytes: 100 }] });
    expect(breakdown.dataBytes).toBe(0);
    expect(breakdown.totalBytes).toBe(0);
  });
});

describe('formatBytes', () => {
  it('formats bytes, kilobytes, megabytes and gigabytes with Polish decimals', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-10)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1536)).toBe('1,5 KB');
    expect(formatBytes(112_083_128)).toBe('106,9 MB');
    expect(formatBytes(5 * 1024 * 1024 * 1024)).toBe('5 GB');
  });
});
