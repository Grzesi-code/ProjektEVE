import { describe, expect, it } from 'vitest';
import type { AdapterEvent } from '@eve/core';
import { createOpenCodeAdapter } from '../src';

/**
 * Live integration test against a running `opencode serve` (spike A on device).
 * Skipped unless EVE_IT_URL / EVE_IT_PASSWORD are set, e.g.:
 *   EVE_IT_URL=http://127.0.0.1:14097 EVE_IT_PASSWORD=... pnpm --filter @eve/opencode-adapter test
 */
const baseUrl = process.env.EVE_IT_URL;
const password = process.env.EVE_IT_PASSWORD ?? '';
const live = baseUrl ? describe : describe.skip;

live('OpenCode adapter (live engine)', () => {
  it('runs a full conversation turn with streaming and resync', async () => {
    const adapter = createOpenCodeAdapter({ baseUrl: baseUrl!, password });
    const events: AdapterEvent[] = [];
    let idleResolve: (() => void) | undefined;
    let resyncResolve: (() => void) | undefined;
    const idle = new Promise<void>((r) => (idleResolve = r));
    const resynced = new Promise<void>((r) => (resyncResolve = r));

    const info = await adapter.info();
    expect(info.version).toMatch(/^\d+\.\d+\.\d+/);

    adapter.subscribe((e) => {
      events.push(e);
      if (e.type === 'session.idle') idleResolve?.();
      if (e.type === 'resync') resyncResolve?.();
    });
    adapter.start();

    const { models } = await adapter.listModels();
    expect(models.length).toBeGreaterThan(0);
    const free = models.find((m) => m.free) ?? models[0]!;

    const session = await adapter.createSession('EVE test');
    adapter.watchSession(session.id);
    await new Promise((r) => setTimeout(r, 300)); // let SSE connect

    const sent = await adapter.sendPrompt({
      sessionID: session.id,
      text: 'Odpowiedz jednym słowem: pik.',
      model: { providerID: free.providerID, modelID: free.key.slice(free.providerID.length + 1) },
    });
    expect(sent.messageID).toMatch(/^msg_/);

    await Promise.race([
      idle,
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout waiting for session.idle')), 60_000)),
    ]);
    await Promise.race([
      resynced,
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout waiting for resync')), 15_000)),
    ]);

    const types = new Set(events.map((e) => e.type));
    expect(types.has('text.delta') || types.has('message.started')).toBe(true);
    expect(types.has('resync')).toBe(true);

    const messages = await adapter.getMessages(session.id);
    expect(messages.length).toBeGreaterThanOrEqual(2);
    expect(messages[0]).toMatchObject({ role: 'user' });
    const last = messages[messages.length - 1]!;
    expect(last.role).toBe('assistant');
    expect(last.parts.some((p) => p.type === 'text' && p.text.length > 0)).toBe(true);

    await adapter.renameSession(session.id, 'EVE test renamed');
    const sessions = await adapter.listSessions();
    expect(sessions.find((s) => s.id === session.id)?.title).toBe('EVE test renamed');

    // credentials round-trip with a dummy key (never touches a real provider)
    const cred = await adapter.saveKey('openai', 'sk-test-dummy-key', 'test');
    const creds = await adapter.listCredentials();
    expect(creds.some((c) => c.id === cred.id && c.integrationID === 'openai')).toBe(true);
    await adapter.removeCredential(cred.id);
    expect((await adapter.listCredentials()).some((c) => c.id === cred.id)).toBe(false);

    await adapter.deleteSession(session.id);
    expect((await adapter.listSessions()).some((s) => s.id === session.id)).toBe(false);

    adapter.stop();
  }, 120_000);
});
