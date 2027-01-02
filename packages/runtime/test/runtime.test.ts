import { afterEach, describe, expect, it, vi } from 'vitest';

const nativeState = vi.hoisted(() => ({ module: null as unknown }));

// The JS wrapper only needs `expo-modules-core` on a device; in Node nothing is linked.
vi.mock('expo-modules-core', () => ({
  requireNativeModule: () => {
    if (!nativeState.module) throw new Error('native module unavailable in tests');
    return nativeState.module;
  },
}));

import {
  authHeader,
  getRuntimeInfo,
  notifyNow,
  scheduleReminder,
  startEngine,
  takeWidgetActions,
  toEngineInfo,
  updateCoachWidget,
  updateProgressNotification,
  type EngineSnapshot,
} from '../src';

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

  it('bridges notifications, coach widget and widget actions through JSON', () => {
    const native = {
      notifyNow: vi.fn((..._args: unknown[]) => true),
      scheduleReminder: vi.fn((..._args: unknown[]) => true),
      updateCoachWidget: vi.fn((..._args: unknown[]) => true),
      updateProgressNotification: vi.fn((..._args: unknown[]) => true),
      takeWidgetActions: vi.fn(() =>
        JSON.stringify([{ type: 'coach-meal-done', payload: 'm1', reminderId: 'r1', at: 123 }]),
      ),
    };
    nativeState.module = native;
    expect(notifyNow('coach', 'Trener', 'Zaplanowany posiłek', 'eve://fit')).toBe(true);
    expect(native.notifyNow).toHaveBeenCalledWith('coach', 'Trener', 'Zaplanowany posiłek', 'eve://fit');
    expect(
      scheduleReminder({
        id: 'r1',
        title: 'Woda',
        body: 'Wypij szklankę',
        at: 999,
        category: 'coach',
        actions: [{ action: 'water', label: '+250 ml', kind: 'water' }],
        payload: 'm1',
        snoozeMinutes: 15,
      }),
    ).toBe(true);
    const record = JSON.parse(native.scheduleReminder.mock.calls[0]![0] as string);
    expect(record).toMatchObject({ id: 'r1', category: 'coach', payload: 'm1', snoozeMinutes: 15 });
    expect(record.actions[0]).toEqual({ action: 'water', label: '+250 ml', kind: 'water' });
    expect(updateCoachWidget({ day: '2027-01-04', focus: 'Plan', waterMl: 300, waterGoalMl: 2000, nextMealId: 'm1' })).toBe(true);
    expect(JSON.parse(native.updateCoachWidget.mock.calls[0]![0] as string).nextMealId).toBe('m1');
    expect(updateCoachWidget(null)).toBe(true);
    expect(native.updateCoachWidget).toHaveBeenLastCalledWith('null');
    expect(updateProgressNotification({ title: 'Postęp', body: 'zostało 500 kcal', kcalEaten: 1000, kcalGoal: 1500 })).toBe(true);
    expect(updateProgressNotification(null)).toBe(true);
    expect(native.updateProgressNotification).toHaveBeenLastCalledWith('null');
    expect(takeWidgetActions()).toEqual([
      { type: 'coach-meal-done', amount: undefined, reminderId: 'r1', payload: 'm1', at: 123 },
    ]);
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
