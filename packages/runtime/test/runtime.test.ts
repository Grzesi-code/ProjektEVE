import { afterEach, describe, expect, it, vi } from 'vitest';

const nativeState = vi.hoisted(() => ({ module: null as unknown }));

// The JS wrapper only needs `expo-modules-core` on a device; in Node nothing is linked.
vi.mock('expo-modules-core', () => ({
  requireNativeModule: () => {
    if (!nativeState.module) throw new Error('native module unavailable in tests');
    return nativeState.module;
  },
}));

import { authHeader, getRuntimeInfo, startEngine, toEngineInfo, type EngineSnapshot } from '../src';

afterEach(() => {
  nativeState.module = null;
  vi.unstubAllGlobals();
});

describe('runtime helpers', () => {
  it('builds the basic auth header expected by opencode serve', () => {
    expect(authHeader('abc')).toBe(`Basic ${Buffer.from('opencode:abc', 'utf8').toString('base64')}`);
    expect(authHeader('')).toBe(`Basic ${Buffer.from('opencode:', 'utf8').toString('base64')}`);
  });

  it('maps a snapshot to the core EngineInfo shape', () => {
    const snap: EngineSnapshot = {
      status: 'running',
      baseUrl: 'http://127.0.0.1:4097',
      port: 4097,
      password: 'secret',
      version: '2.7.0',
      pid: 1234,
      startedAt: 111,
      logPath: '/data/engine.log',
    };
    expect(toEngineInfo(snap)).toEqual({
      status: 'running',
      baseUrl: 'http://127.0.0.1:4097',
      port: 4097,
      version: '2.7.0',
      pid: 1234,
      error: undefined,
    });
    // The password must never leak into the public EngineInfo shape.
    expect(JSON.stringify(toEngineInfo(snap))).not.toContain('secret');
  });

  it('degrades gracefully when the native module is missing', () => {
    const info = getRuntimeInfo();
    expect(info.status).toBe('stopped');
    expect(info.port).toBe(4097);
    expect(info.password).toBe('');
    expect(info.baseUrl).toBe('http://127.0.0.1:4097');
  });

  it('waits for an engine that is already starting instead of killing it', async () => {
    const native = {
      getEngineInfo: () => ({
        status: 'running',
        pid: 42,
        port: 4097,
        password: 'pw',
        startedAt: 1,
        error: null,
        logPath: '',
      }),
      startEngine: vi.fn(),
      stopEngine: vi.fn(),
    };
    nativeState.module = native;
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        if (calls < 3) throw new Error('connection refused');
        return { ok: true, json: async () => ({ version: '2.7.0', pid: 42 }) };
      }),
    );

    const snap = await startEngine({ timeoutMs: 3000 });
    expect(snap.status).toBe('running');
    expect(snap.version).toBe('2.7.0');
    expect(native.stopEngine).not.toHaveBeenCalled();
    expect(native.startEngine).not.toHaveBeenCalled();
  });
});
