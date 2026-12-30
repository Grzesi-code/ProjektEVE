import { OpenCode, type OpenCodeClient } from '@opencode/client';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Tiny base64 encoder (no btoa/Buffer dependency — works in Hermes and Node). */
export function encodeBase64(input: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += B64[b0 >> 2];
    out += B64[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    out += b1 === undefined ? '=' : B64[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    out += b2 === undefined ? '=' : B64[b2 & 63];
  }
  return out;
}

export function basicAuthHeader(password: string, username = 'opencode'): string {
  return `Basic ${encodeBase64(`${username}:${password}`)}`;
}

export type TransportOptions = {
  /** e.g. http://127.0.0.1:4097 */
  baseUrl: string;
  /** password printed by `opencode serve` (or empty when auth is disabled) */
  password?: string;
  /** streaming-capable fetch (expo/fetch on device); defaults to globalThis.fetch */
  fetch?: typeof globalThis.fetch;
};

/**
 * The single place where @opencode/client is instantiated.
 * NOTE: only the promise client is used - never the Node-only `/service` entrypoint.
 */
export function createTransport(options: TransportOptions): OpenCodeClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const headers: Record<string, string> = { Accept: 'application/json, text/event-stream' };
  if (options.password) headers.Authorization = basicAuthHeader(options.password);
  return OpenCode.make({
    baseUrl,
    headers,
    fetch: options.fetch ?? globalThis.fetch,
  });
}

/** Human-readable message for errors thrown by the OpenCode client. */
export function describeError(error: unknown): string {
  if (!error) return 'Nieznany błąd';
  if (typeof error === 'string') return error;
  const anyErr = error as { name?: string; message?: string; cause?: { status?: number; message?: string; body?: unknown } };
  const status = anyErr.cause?.status;
  if (status === 401 || status === 403) return 'Silnik odrzucił połączenie (złe hasło). Zrestartuj silnik.';
  if (status === 404) return 'Nie znaleziono (404).';
  if (status && status >= 500) return `Silnik zwrócił błąd ${status}.`;
  const msg = anyErr.cause?.message ?? anyErr.message;
  if (msg && /fetch|network|connect|refused|ECONN|abort/i.test(msg)) {
    return 'Brak połączenia z silnikiem EVE (127.0.0.1).';
  }
  if (msg) return msg.slice(0, 300);
  return 'Nieznany błąd';
}
