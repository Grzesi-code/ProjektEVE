import { describe, expect, it } from 'vitest';
import { deriveToolTitle, mapEvent, mapMessages, mapModel, mapSessions } from '../src/mappers';
import { basicAuthHeader, encodeBase64 } from '../src/transport';

describe('transport helpers', () => {
  it('base64-encodes ASCII and UTF-8', () => {
    expect(encodeBase64('opencode:secret')).toBe('b3BlbmNvZGU6c2VjcmV0');
    expect(encodeBase64('zażółć')).toBe(Buffer.from('zażółć', 'utf8').toString('base64'));
    expect(basicAuthHeader('abc')).toBe(`Basic ${Buffer.from('opencode:abc').toString('base64')}`);
    expect(encodeBase64('')).toBe('');
  });
});

describe('session mapping', () => {
  it('maps sessions, skipping sub-agent and archived ones', () => {
    const list = mapSessions([
      { id: 's1', title: 'Przepis', time: { created: 1, updated: 5 }, model: { providerID: 'openai', id: 'gpt-5' } },
      { id: 's2', time: { created: 2, updated: 6 } },
      { id: 'sub', parentID: 's1', time: { created: 3, updated: 7 } },
      { id: 'arch', time: { created: 3, updated: 8, archived: 9 } },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ id: 's1', title: 'Przepis', model: { providerID: 'openai', modelID: 'gpt-5' } });
    expect(list[1]).toMatchObject({ id: 's2', title: 'Nowa rozmowa' });
  });

  it('maps model info with price and free flag', () => {
    const free = mapModel({ id: 'big-pickle', providerID: 'opencode', name: 'Big Pickle', cost: [{ input: 0, output: 0 }], limit: { context: 200000 } }, 'OpenCode');
    expect(free).toMatchObject({ key: 'opencode/big-pickle', free: true, providerName: 'OpenCode', contextLimit: 200000 });
    const paid = mapModel({ id: 'gpt-5', providerID: 'openai', name: 'GPT-5', cost: [{ input: 0.000001, output: 0.00001 }] });
    expect(paid.free).toBe(false);
    expect(paid.inputCost).toBe(0.000001);
  });
});

describe('message mapping', () => {
  it('maps engine history (newest first) to domain messages (oldest first)', () => {
    const messages = mapMessages([
      { id: 'idle1', type: 'idle', time: { created: 300 } },
      {
        id: 'a1',
        type: 'assistant',
        time: { created: 200, completed: 250 },
        model: { providerID: 'opencode', id: 'big-pickle' },
        finish: 'stop',
        cost: 0.001,
        content: [
          { type: 'text', text: 'Odpowiedź' },
          { type: 'reasoning', text: 'Myśl' },
          {
            type: 'tool',
            id: 'call_1',
            name: 'websearch',
            state: { status: 'completed', input: { query: 'pogoda' }, content: [{ type: 'text', text: 'Słonecznie' }] },
          },
        ],
      },
      { id: 'u1', type: 'user', time: { created: 100 }, text: 'Jaka pogoda?' },
    ]);
    expect(messages.map((m) => m.id)).toEqual(['u1', 'a1']);
    const assistant = messages[1]!;
    expect(assistant.status).toBe('complete');
    expect(assistant.model).toEqual({ providerID: 'opencode', modelID: 'big-pickle' });
    expect(assistant.cost).toBe(0.001);
    // reasoning → tool → text
    expect(assistant.parts.map((p) => p.type)).toEqual(['reasoning', 'tool', 'text']);
    expect(assistant.parts[1]).toMatchObject({
      type: 'tool',
      id: 'tool-call_1',
      callID: 'call_1',
      name: 'websearch',
      status: 'completed',
      title: 'Szukam w sieci: pogoda',
      output: 'Słonecznie',
    });
  });

  it('marks assistant error and streaming states', () => {
    const [errMsg, streaming] = mapMessages([
      { id: 'a', type: 'assistant', time: { created: 1 }, content: [], error: { message: 'Brak klucza' } },
      { id: 'b', type: 'assistant', time: { created: 2 }, content: [{ type: 'text', text: 'Cz' }] },
    ]);
    expect(errMsg).toMatchObject({ status: 'error', error: 'Brak klucza' });
    expect(streaming).toMatchObject({ status: 'streaming' });
  });
});

describe('event mapping', () => {
  it('maps text and reasoning deltas', () => {
    expect(mapEvent({ type: 'session.text.delta', data: { sessionID: 's', assistantMessageID: 'm', ordinal: 0, delta: 'Hej' } })).toEqual({
      type: 'text.delta', sessionID: 's', messageID: 'm', partID: 't0', delta: 'Hej',
    });
    expect(mapEvent({ type: 'session.reasoning.delta', data: { sessionID: 's', assistantMessageID: 'm', ordinal: 1, delta: 'Hmm' } })).toEqual({
      type: 'reasoning.delta', sessionID: 's', messageID: 'm', partID: 'r1', delta: 'Hmm',
    });
  });

  it('maps tool lifecycle', () => {
    expect(mapEvent({ type: 'session.tool.input.started', data: { sessionID: 's', assistantMessageID: 'm', id: 'c1', name: 'websearch' } })).toMatchObject({
      type: 'tool.started', partID: 'tool-c1', callID: 'c1', name: 'websearch',
    });
    // Without a name the event is redundant (input.started already created the tool part).
    expect(mapEvent({ type: 'session.tool.called', data: { sessionID: 's', assistantMessageID: 'm', id: 'c1', input: { query: 'kawa' } } })).toBeNull();
    expect(mapEvent({ type: 'session.tool.called', data: { sessionID: 's', assistantMessageID: 'm', id: 'c1', name: 'websearch', input: { query: 'kawa' } } })).toMatchObject({
      type: 'tool.started', partID: 'tool-c1', name: 'websearch', title: 'Szukam w sieci: kawa', input: { query: 'kawa' },
    });
    expect(mapEvent({ type: 'session.tool.success', data: { sessionID: 's', assistantMessageID: 'm', id: 'c1', content: [{ type: 'text', text: 'wynik' }] } })).toMatchObject({
      type: 'tool.completed', partID: 'tool-c1', output: 'wynik',
    });
    expect(mapEvent({ type: 'session.tool.failed', data: { sessionID: 's', assistantMessageID: 'm', id: 'c1', error: { message: 'limit' } } })).toMatchObject({
      type: 'tool.error', partID: 'tool-c1', error: 'limit',
    });
  });

  it('maps terminal events', () => {
    expect(mapEvent({ type: 'session.idle', data: { sessionID: 's' } })).toEqual({ type: 'session.idle', sessionID: 's' });
    expect(mapEvent({ type: 'session.execution.succeeded', data: { sessionID: 's' } })).toEqual({ type: 'session.idle', sessionID: 's' });
    expect(mapEvent({ type: 'session.execution.failed', data: { sessionID: 's', error: { message: 'Brak klucza API' } } })).toEqual({
      type: 'session.error', sessionID: 's', error: 'Brak klucza API',
    });
    expect(mapEvent({ type: 'session.step.failed', data: { sessionID: 's', assistantMessageID: 'm', error: { message: 'x' }, finish: 'content-filter' } })).toEqual({
      type: 'session.error', sessionID: 's', messageID: 'm', error: 'x',
    });
    expect(mapEvent({ type: 'session.step.failed', data: { sessionID: 's', assistantMessageID: 'm', error: { message: 'rate limit' } } })).toBeNull();
    expect(mapEvent({ type: 'session.renamed', data: { sessionID: 's' } })).toEqual({ type: 'sessions.changed', sessionID: 's' });
  });

  it('ignores unrelated events', () => {
    expect(mapEvent({ type: 'session.usage.updated', data: { sessionID: 's' } })).toBeNull();
    expect(mapEvent({ type: 'server.connected', data: {} })).toBeNull();
    expect(mapEvent(null)).toBeNull();
    expect(mapEvent({})).toBeNull();
  });

  it('derives friendly tool titles', () => {
    expect(deriveToolTitle('websearch', { query: 'pogoda' })).toBe('Szukam w sieci: pogoda');
    expect(deriveToolTitle('webfetch', { url: 'https://www.example.com/a/b' })).toBe('Czytam stronę: example.com');
    expect(deriveToolTitle('read', { filePath: '/tmp/notatka.txt' })).toBe('Czytam: notatka.txt');
    expect(deriveToolTitle('webfetch', { url: 'https://example.com/' })).toBe('Czytam stronę: example.com');
    expect(deriveToolTitle('mystery_tool')).toBe('mystery_tool');
  });
});
