import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEMORY,
  buildExtractionPrompt,
  buildSummaryPrompt,
  fallbackSummary,
  formatTranscript,
  memoryContextText,
  mergeFacts,
  nextExtractionWindow,
  nextSummaryWindow,
  normalizeMemoryState,
  parseExtractedFacts,
  renderAgentsMd,
  renderMemoryMd,
  type MemoryState,
  type Message,
} from '../src';

const msg = (id: string, role: 'user' | 'assistant', text: string, status: Message['status'] = 'complete'): Message => ({
  id,
  role,
  parts: [{ type: 'text', id: 'text', text }],
  createdAt: 1,
  status,
});

function conversation(pairs: number): Message[] {
  const out: Message[] = [];
  for (let i = 0; i < pairs; i++) {
    out.push(msg(`u${i}`, 'user', `Pytanie użytkownika numer ${i} — lubię herbatę i programowanie.`));
    out.push(msg(`a${i}`, 'assistant', `Odpowiedź asystenta numer ${i} — chętnie pomogę.`));
  }
  return out;
}

describe('memory state normalization', () => {
  it('fills defaults for missing/corrupt data', () => {
    const state = normalizeMemoryState({ facts: [{ text: '  Lubię herbatę  ' }, null, { text: '' }], profile: { preferredName: '  Grześ ' } });
    expect(state.facts).toHaveLength(1);
    expect(state.facts[0]).toMatchObject({ text: 'Lubię herbatę' });
    expect(state.profile.preferredName).toBe('Grześ');
    expect(state.profile.aboutUser).toBe('');
    expect(state.settings).toEqual({ enabled: true, autoExtract: true, autoSummary: true });
  });

  it('handles null and disables flags only when explicitly false', () => {
    expect(normalizeMemoryState(null)).toEqual(DEFAULT_MEMORY);
    const state = normalizeMemoryState({ settings: { autoExtract: false, autoSummary: false, enabled: false } });
    expect(state.settings).toEqual({ enabled: false, autoExtract: false, autoSummary: false });
  });
});

describe('AGENTS.md and MEMORY.md rendering', () => {
  const state: MemoryState = {
    profile: { preferredName: 'Grześ', aboutUser: 'Programista z Polski, lubi kawę.', persona: 'Mów do mnie jak kumpel.' },
    facts: [
      { id: 'f1', text: 'Lubi herbatę zieloną', createdAt: 10, pinned: true },
      { id: 'f2', text: 'Pracuje nad EVE', createdAt: 20 },
    ],
    sessions: { s1: { summary: 'Rozmowa o pamięci i wersjonowaniu.', updatedAt: 1000 } },
    settings: { enabled: true, autoExtract: true, autoSummary: true },
  };

  it('writes persona and profile to AGENTS.md', () => {
    const md = renderAgentsMd(state);
    expect(md).toContain('Jesteś **EVE**');
    expect(md).toContain('**Grześ**');
    expect(md).toContain('Programista z Polski');
    expect(md).toContain('Mów do mnie jak kumpel.');
    expect(md).toContain('eve.memory');
    expect(md).toContain('eve.summary');
  });

  it('writes profile, facts and summaries to MEMORY.md', () => {
    const md = renderMemoryMd(state);
    expect(md).toContain('# MEMORY.md');
    expect(md).toContain('- Jak się zwracać: Grześ');
    expect(md).toContain('- [przypięty] Lubi herbatę zieloną');
    expect(md).toContain('- Pracuje nad EVE');
    expect(md).toContain('Rozmowa o pamięci i wersjonowaniu.');
  });

  it('builds a compact injected context and skips it when empty', () => {
    expect(memoryContextText(DEFAULT_MEMORY)).toBe('');
    const ctx = memoryContextText(state);
    expect(ctx).toContain('Jak się zwracać do użytkownika: Grześ');
    expect(ctx).toContain('- Pracuje nad EVE');
    expect(ctx).not.toContain('persona');
  });

  it('truncates oversized memory context', () => {
    const big: MemoryState = {
      ...state,
      facts: Array.from({ length: 200 }, (_, i) => ({ id: `f${i}`, text: `Fakt numer ${i} `.repeat(10), createdAt: i })),
    };
    expect(memoryContextText(big).length).toBeLessThanOrEqual(6000);
  });
});

describe('transcript and prompts', () => {
  it('formats only text from complete messages', () => {
    const messages = [msg('u1', 'user', 'Cześć'), msg('a1', 'assistant', 'Cześć!'), msg('a2', 'assistant', 'pisze…', 'streaming')];
    const t = formatTranscript(messages);
    expect(t).toBe('Użytkownik: Cześć\n\nEVE: Cześć!');
  });

  it('keeps the newest part of a long transcript', () => {
    const long = [msg('u', 'user', 'A'.repeat(5000) + 'KONIEC')];
    const t = formatTranscript(long, 2000);
    expect(t.length).toBeLessThan(2200);
    expect(t.endsWith('KONIEC')).toBe(true);
  });

  it('includes previous summary and transcript in the summary prompt', () => {
    const p = buildSummaryPrompt('Stare streszczenie', 'Użytkownik: nowe');
    expect(p).toContain('Stare streszczenie');
    expect(p).toContain('NOWY FRAGMENT');
    expect(p).toContain('Użytkownik: nowe');
  });

  it('lists known facts in the extraction prompt', () => {
    const p = buildExtractionPrompt(['Lubi herbatę'], 'Użytkownik: Mam na imię Grześ');
    expect(p).toContain('- Lubi herbatę');
    expect(p).toContain('BRAK');
  });
});

describe('fact parsing and merging', () => {
  it('parses bullet and numbered lines, ignores BRAK and preambles', () => {
    const facts = parseExtractedFacts('Oto fakty:\n- Lubi herbatę\n* Lubi herbatę\n2. Ma kota o imieniu Mruczek\nBRAK\n\n');
    expect(facts).toEqual(['Lubi herbatę', 'Ma kota o imieniu Mruczek']);
  });

  it('caps fact length and count', () => {
    const long = 'x'.repeat(400);
    const facts = parseExtractedFacts(Array.from({ length: 20 }, (_, i) => `- fakt ${i} ${long}`).join('\n'), 3);
    expect(facts).toHaveLength(3);
    expect(facts[0]!.length).toBeLessThanOrEqual(240);
  });

  it('merges deduped facts and keeps pinned facts when pruning', () => {
    const existing = [
      { id: 'p', text: 'Lubi herbatę', createdAt: 1, pinned: true },
      { id: 'a', text: 'Stary fakt', createdAt: 2 },
    ];
    const merged = mergeFacts(existing, ['lubi herbatę.', 'Nowy fakt'], 100, 1);
    expect(merged.map((f) => f.text)).toEqual(['Lubi herbatę', 'Nowy fakt']);
    expect(merged[0]!.pinned).toBe(true);
    expect(merged[1]!.createdAt).toBe(100);
  });
});

describe('short-term summary window', () => {
  it('does not summarize short conversations', () => {
    const w = nextSummaryWindow(conversation(2), undefined);
    expect(w.needed).toBe(false);
  });

  it('summarizes once enough messages accumulate and tracks the last covered message', () => {
    const messages = conversation(6); // 12 messages
    const w = nextSummaryWindow(messages, undefined);
    expect(w.needed).toBe(true);
    expect(w.throughMessageID).toBe('a5');
    expect(w.messages).toHaveLength(12);

    const after = nextSummaryWindow(messages, { summary: 'x', throughMessageID: 'a5' });
    expect(after.needed).toBe(false);

    const next = [...messages, msg('u6', 'user', 'Nowe pytanie'), msg('a6', 'assistant', 'Nowa odpowiedź')];
    expect(nextSummaryWindow(next, { summary: 'x', throughMessageID: 'a5' }).needed).toBe(false);
    const longNext = [...next, ...conversation(5).map((m, i) => ({ ...m, id: `x${i}` }))];
    const w2 = nextSummaryWindow(longNext, { summary: 'x', throughMessageID: 'a5' });
    expect(w2.needed).toBe(true);
    expect(w2.messages[0]!.id).toBe('u6');
  });

  it('ignores a streaming assistant message and still looks at the last complete one', () => {
    const messages = [...conversation(5), msg('u9', 'user', 'Pytanie'), msg('a9', 'assistant', 'pisze…', 'streaming')];
    const w = nextSummaryWindow(messages, undefined);
    expect(w.needed).toBe(true);
    expect(w.throughMessageID).toBe('u9');
    expect(w.messages.some((m) => m.id === 'a9')).toBe(false);
  });

  it('falls back to an extractive summary when the model is unavailable', () => {
    const s = fallbackSummary('Poprzednie streszczenie', 'Użytkownik: Lubię herbatę. EVE: Super!');
    expect(s).toContain('Poprzednie streszczenie');
    expect(s).toContain('Lubię herbatę');
  });

  it('does not duplicate content of medium-length transcripts in the fallback summary', () => {
    const transcript = `Użytkownik: ${'A'.repeat(320)} EVE: ${'B'.repeat(300)}`;
    const s = fallbackSummary(undefined, transcript);
    expect(s.match(/A/g)?.length).toBe(320);
    expect(s.match(/B/g)?.length).toBe(300);
  });
});

describe('long-term extraction window', () => {
  it('waits for an assistant reply', () => {
    const messages = [msg('u1', 'user', 'Mam na imię Grześ')];
    expect(nextExtractionWindow(messages, undefined).needed).toBe(false);
    const w = nextExtractionWindow([...messages, msg('a1', 'assistant', 'Miło mi!')], undefined);
    expect(w.needed).toBe(true);
    expect(w.throughMessageID).toBe('a1');
  });

  it('processes only new messages after the extraction checkpoint', () => {
    const messages = conversation(2);
    const w = nextExtractionWindow(messages, { extractedThroughMessageID: 'a0' });
    expect(w.needed).toBe(true);
    expect(w.messages.map((m) => m.id)).toEqual(['u1', 'a1']);
    expect(nextExtractionWindow(messages, { extractedThroughMessageID: 'a1' }).needed).toBe(false);
  });
});
