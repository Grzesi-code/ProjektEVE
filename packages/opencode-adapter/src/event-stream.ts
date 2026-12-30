import type { OpenCodeClient } from '@opencode/client';

export type ConnectionState = 'connecting' | 'online' | 'reconnecting';

export type EventStreamHandlers = {
  /** raw OpenCode event (envelope with type + data) */
  onRawEvent: (event: unknown) => void;
  onState: (state: ConnectionState) => void;
  /** the SSE stream dropped and reconnected — the caller must resync state */
  onReconnect: () => void | Promise<void>;
};

export type EventStreamOptions = {
  signal?: AbortSignal;
  initialDelayMs?: number;
  maxDelayMs?: number;
  /** injectable for tests */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
};

export type EventStream = { stop: () => void };

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });
}

/**
 * Keeps one SSE subscription alive: reconnects with exponential backoff and
 * reports state changes. OpenCode's `/api/event` stream has no replay, so the
 * caller resyncs via REST after every reconnect.
 */
export function startEventStream(
  client: OpenCodeClient,
  handlers: EventStreamHandlers,
  options: EventStreamOptions = {},
): EventStream {
  const initialDelay = options.initialDelayMs ?? 500;
  const maxDelay = options.maxDelayMs ?? 8_000;
  const sleep = options.sleep ?? defaultSleep;
  const stopController = new AbortController();
  let stopped = false;
  let connectedOnce = false;

  const onExternalAbort = () => {
    stopped = true;
    stopController.abort();
  };
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });
  if (options.signal?.aborted) onExternalAbort();

  const run = async () => {
    let delay = initialDelay;
    while (!stopped) {
      handlers.onState(connectedOnce ? 'reconnecting' : 'connecting');
      const attempt = new AbortController();
      const abortAttempt = () => attempt.abort();
      stopController.signal.addEventListener('abort', abortAttempt, { once: true });
      let sawServerConnected = false;
      try {
        const stream = client.event.subscribe({ signal: attempt.signal });
        for await (const event of stream) {
          if (stopped) break;
          const type = (event as { type?: string } | undefined)?.type;
          if (type === 'server.connected') {
            sawServerConnected = true;
            delay = initialDelay;
            handlers.onState('online');
            if (connectedOnce) {
              // Reconnected: tell the app to resync before further events arrive.
              await handlers.onReconnect();
            }
            connectedOnce = true;
            continue;
          }
          handlers.onRawEvent(event);
        }
      } catch {
        // network error, aborted attempt or stream ended — handled below
      } finally {
        stopController.signal.removeEventListener('abort', abortAttempt);
      }
      if (stopped) break;
      if (sawServerConnected) delay = initialDelay;
      handlers.onState('reconnecting');
      await sleep(delay, stopController.signal);
      delay = Math.min(delay * 2, maxDelay);
    }
  };

  void run();

  return {
    stop() {
      stopped = true;
      stopController.abort();
      options.signal?.removeEventListener('abort', onExternalAbort);
    },
  };
}
