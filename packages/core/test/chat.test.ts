import { describe, expect, it } from 'vitest';
import {
  addUserMessage,
  applyAdapterEvent,
  chatStateFromMessages,
  createChatState,
  deriveTitle,
  failPendingUserMessage,
  filterConversations,
  formatRelativeTime,
  mergeConversations,
  parseModelKey,
  previewOf,
  shortModelName,
} from '../src';
import type { AdapterEvent, ConversationSummary, Message } from '../src';

const S = 'ses_1';

function run(events: AdapterEvent[], state = createChatState(S)) {
  return events.reduce(applyAdapterEvent, state);
}

describe('chat reducer', () => {
  it('adds an optimistic user message and marks streaming', () => {
    const s = addUserMessage(createChatState(S), 'Cześć!');
    expect(s.messages).toHaveLength(1);
    expect(s.messages[0]).toMatchObject({ role: 'user', status: 'complete' });
    expect(s.streaming).toBe(true);
    expect(s.pendingUserID).toBe(s.messages[0]!.id);
  });

  it('streams text deltas, reasoning first, then completes on idle', () => {
    let s = addUserMessage(createChatState(S), 'Co słychać?');
    s = run(
      [
        { type: 'message.started', sessionID: S, messageID: 'msg_u', role: 'user' },
        { type: 'message.started', sessionID: S, messageID: 'msg_a', role: 'assistant', model: { providerID: 'openai', modelID: 'gpt-5' } },
        { type: 'text.delta', sessionID: S, messageID: 'msg_a', partID: 'p_text', delta: 'Wszystko ' },
        { type: 'reasoning.delta', sessionID: S, messageID: 'msg_a', partID: 'p_reason', delta: 'Myślę…' },
        { type: 'text.delta', sessionID: S, messageID: 'msg_a', partID: 'p_text', delta: 'dobrze!' },
        { type: 'message.completed', sessionID: S, messageID: 'msg_a', cost: 0.012 },
        { type: 'session.idle', sessionID: S },
      ],
      s,
    );

    expect(s.streaming).toBe(false);
    expect(s.messages).toHaveLength(2);
    expect(s.messages[0]!.id).toBe('msg_u');
    const a = s.messages[1]!;
    expect(a.status).toBe('complete');
    expect(a.cost).toBe(0.012);
    expect(a.model).toEqual({ providerID: 'openai', modelID: 'gpt-5' });
    // reasoning is sorted before text
    expect(a.parts.map((p) => p.type)).toEqual(['reasoning', 'text']);
    expect(a.parts.find((p) => p.type === 'text')).toMatchObject({ text: 'Wszystko dobrze!' });
    expect(a.parts.find((p) => p.type === 'reasoning')).toMatchObject({ text: 'Myślę…' });
  });

  it('ignores events for other sessions', () => {
    const base = createChatState(S);
    const s = run([{ type: 'text.delta', sessionID: 'ses_other', messageID: 'm', partID: 'p', delta: 'x' }], base);
    expect(s).toBe(base);
  });

  it('tracks tool lifecycle and finalizes running tools on idle', () => {
    const s = run([
      { type: 'message.started', sessionID: S, messageID: 'm', role: 'assistant' },
      { type: 'tool.started', sessionID: S, messageID: 'm', partID: 't1', callID: 'c1', name: 'websearch', title: 'Szukam: pogoda' },
      { type: 'tool.updated', sessionID: S, messageID: 'm', partID: 't1', output: 'Słonecznie' },
      { type: 'tool.started', sessionID: S, messageID: 'm', partID: 't2', callID: 'c2', name: 'fetch' },
      { type: 'session.idle', sessionID: S },
    ]);
    const msg = s.messages[0]!;
    const t1 = msg.parts.find((p) => p.id === 't1');
    const t2 = msg.parts.find((p) => p.id === 't2');
    expect(t1).toMatchObject({ type: 'tool', status: 'completed', output: 'Słonecznie', title: 'Szukam: pogoda' });
    expect(t2).toMatchObject({ type: 'tool', status: 'completed' });
  });

  it('records tool errors and session errors', () => {
    const s = run([
      { type: 'message.started', sessionID: S, messageID: 'm', role: 'assistant' },
      { type: 'tool.started', sessionID: S, messageID: 'm', partID: 't', callID: 'c', name: 'websearch' },
      { type: 'tool.error', sessionID: S, messageID: 'm', partID: 't', error: 'limit' },
      { type: 'text.delta', sessionID: S, messageID: 'm', partID: 'x', delta: 'Część' },
      { type: 'session.error', sessionID: S, messageID: 'm', error: 'Brak klucza API' },
    ]);
    expect(s.streaming).toBe(false);
    expect(s.error).toBe('Brak klucza API');
    expect(s.messages[0]).toMatchObject({ status: 'error', error: 'Brak klucza API' });
    expect(s.messages[0]!.parts.find((p) => p.id === 't')).toMatchObject({ status: 'error', error: 'limit' });
  });

  it('does not duplicate text when a provider resends a growing snapshot', () => {
    const s = run([
      { type: 'text.delta', sessionID: S, messageID: 'm', partID: 'p', delta: 'Cze' },
      { type: 'text.delta', sessionID: S, messageID: 'm', partID: 'p', delta: 'Cześć' },
      { type: 'text.delta', sessionID: S, messageID: 'm', partID: 'p', delta: 'Cześć!' },
    ]);
    expect(s.messages[0]!.parts[0]).toMatchObject({ text: 'Cześć!' });
  });

  it('resync replaces messages and recomputes streaming', () => {
    const messages: Message[] = [
      { id: 'u', role: 'user', parts: [{ type: 'text', id: 'p', text: 'hej' }], createdAt: 1, status: 'complete' },
    ];
    const s = run([{ type: 'resync', sessionID: S, messages }], createChatState(S));
    expect(s.messages).toEqual(messages);
    expect(s.streaming).toBe(false);
    expect(chatStateFromMessages(S, messages).messages).toHaveLength(1);
  });

  it('fails pending message with an error', () => {
    const s = failPendingUserMessage(addUserMessage(createChatState(S), 'hej'), 'brak sieci');
    expect(s.streaming).toBe(false);
    expect(s.messages[0]).toMatchObject({ status: 'error', error: 'brak sieci' });
  });
});

describe('conversation helpers', () => {
  const now = new Date('2026-12-30T12:00:00').getTime();
  const convs: ConversationSummary[] = [
    { id: '1', title: 'Przepis na pierogi', createdAt: now - 1000, updatedAt: now - 60_000, favorite: true, preview: 'Ciasto: mąka, woda' },
    { id: '2', title: 'Pogoda w Warszawie', createdAt: now - 2000, updatedAt: now - 2 * 86_400_000, favorite: false },
    { id: '3', title: 'Tłumaczenie maila', createdAt: now - 3000, updatedAt: now - 3_600_000, favorite: false, preview: 'Dear Sir' },
  ];

  it('filters by query and tab', () => {
    expect(filterConversations(convs, 'pierogi', 'all', now).map((c) => c.id)).toEqual(['1']);
    expect(filterConversations(convs, 'mąka', 'all', now).map((c) => c.id)).toEqual(['1']);
    expect(filterConversations(convs, '', 'favorites', now).map((c) => c.id)).toEqual(['1']);
    expect(filterConversations(convs, '', 'today', now).map((c) => c.id)).toEqual(['1', '3']);
  });

  it('merges local favourite / custom title and sorts by updatedAt', () => {
    const merged = mergeConversations(convs, { '2': { favorite: true, customTitle: 'Pogoda' }, '1': { favorite: false } });
    expect(merged.map((c) => c.id)).toEqual(['1', '3', '2']);
    expect(merged.find((c) => c.id === '2')).toMatchObject({ favorite: true, title: 'Pogoda' });
    expect(merged.find((c) => c.id === '1')!.favorite).toBe(false);
  });

  it('derives titles and previews', () => {
    expect(deriveTitle('  Jak   zrobić pierogi na jutro wieczorem?  ', 20)).toMatch(/…$/);
    expect(deriveTitle('')).toBe('Nowa rozmowa');
    expect(previewOf({ id: 'x', role: 'assistant', parts: [{ type: 'text', id: 't', text: '**Hej** `świecie`' }], createdAt: 1, status: 'complete' })).toBe('Hej świecie');
  });

  it('parses model keys and labels', () => {
    expect(parseModelKey('openai/gpt-5')).toEqual({ providerID: 'openai', modelID: 'gpt-5' });
    expect(parseModelKey('openrouter/anthropic/claude')).toEqual({ providerID: 'openrouter', modelID: 'anthropic/claude' });
    expect(parseModelKey('nope')).toBeUndefined();
    expect(shortModelName({ providerID: 'openai', modelID: 'gpt-5' })).toBe('gpt-5');
    expect(shortModelName(undefined)).toBe('Wybierz model');
  });

  it('formats Polish relative time', () => {
    expect(formatRelativeTime(now - 20_000, now)).toBe('teraz');
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe('5 min temu');
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe('3 godz. temu');
    expect(formatRelativeTime(now - 26 * 3_600_000, now)).toBe('wczoraj');
  });
});
