import { describe, expect, it } from 'vitest';
import type { OpenCodeClient } from '@opencode/client';
import { startEventStream } from '../src/event-stream';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

describe('startEventStream', () => {
  it('reports state, reconnects with backoff and notifies onReconnect once per drop', async () => {
    let attempt = 0;
    const fakeClient = {
      event: {
        async *subscribe(options?: { signal?: AbortSignal }) {
          attempt += 1;
          if (attempt === 1) {
            yield { type: 'server.connected', data: {} };
            yield { type: 'session.text.delta', data: { n: 1 } };
            throw new Error('network down');
          }
          yield { type: 'server.connected', data: {} };
          yield { type: 'session.text.delta', data: { n: 2 } };
          // keep the stream open until aborted
          await new Promise<void>((resolve) => options?.signal?.addEventListener('abort', () => resolve(), { once: true }));
        },
      },
    } as unknown as OpenCodeClient;

    const states: string[] = [];
    const events: unknown[] = [];
    let reconnects = 0;

    const stream = startEventStream(
      fakeClient,
      {
        onRawEvent: (e) => events.push(e),
        onState: (s) => states.push(s),
        onReconnect: () => {
          reconnects += 1;
        },
      },
      { initialDelayMs: 5, maxDelayMs: 20 },
    );

    await tick(200);
    stream.stop();
    await tick(20);

    expect(attempt).toBe(2);
    expect(reconnects).toBe(1);
    expect(states[0]).toBe('connecting');
    expect(states).toContain('online');
    expect(states).toContain('reconnecting');
    expect(states[states.length - 1]).toBe('online');
    expect(events).toEqual([
      { type: 'session.text.delta', data: { n: 1 } },
      { type: 'session.text.delta', data: { n: 2 } },
    ]);
  });

  it('stops cleanly when the signal is aborted', async () => {
    let calls = 0;
    const fakeClient = {
      event: {
        async *subscribe(options?: { signal?: AbortSignal }) {
          calls += 1;
          await new Promise<void>((resolve) => options?.signal?.addEventListener('abort', () => resolve(), { once: true }));
          throw new Error('aborted');
        },
      },
    } as unknown as OpenCodeClient;
    const controller = new AbortController();
    const states: string[] = [];
    startEventStream(
      fakeClient,
      { onRawEvent: () => {}, onState: (s) => states.push(s), onReconnect: () => {} },
      { signal: controller.signal, initialDelayMs: 5 },
    );
    await tick(20);
    controller.abort();
    await tick(30);
    expect(calls).toBe(1);
    expect(states).not.toContain('online');
  });
});
