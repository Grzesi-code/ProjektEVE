import { describe, expect, it } from 'vitest';
import { MODE_INSTRUCTION_KEYS, modeInstructionEntries, resolveChatModes } from '../src/modes';

describe('resolveChatModes', () => {
  it('uses global web search default and disables the other modes', () => {
    expect(resolveChatModes(undefined, true)).toEqual({ webSearch: true, thinking: false, deepResearch: false });
    expect(resolveChatModes(undefined, false)).toEqual({ webSearch: false, thinking: false, deepResearch: false });
  });

  it('respects per-chat overrides', () => {
    expect(resolveChatModes({ webSearch: false, thinking: true }, true)).toEqual({
      webSearch: false,
      thinking: true,
      deepResearch: false,
    });
    expect(resolveChatModes({ webSearch: true, thinking: true, deepResearch: true }, false)).toEqual({
      webSearch: true,
      thinking: true,
      deepResearch: true,
    });
  });

  it('deep research always enables web search', () => {
    expect(resolveChatModes({ webSearch: false, deepResearch: true }, false).webSearch).toBe(true);
  });
});

describe('modeInstructionEntries', () => {
  it('produces an explicit instruction for every mode key', () => {
    const on = modeInstructionEntries({ webSearch: true, thinking: true, deepResearch: true });
    expect(on[MODE_INSTRUCTION_KEYS.webSearch]).toContain('WŁĄCZONE');
    expect(on[MODE_INSTRUCTION_KEYS.thinking]).toContain('głębokiego myślenia');
    expect(on[MODE_INSTRUCTION_KEYS.deepResearch]).toContain('DEEP RESEARCH');

    const off = modeInstructionEntries({ webSearch: false, thinking: false, deepResearch: false });
    expect(off[MODE_INSTRUCTION_KEYS.webSearch]).toContain('WYŁĄCZONE');
    expect(off[MODE_INSTRUCTION_KEYS.thinking]).toBe('');
    expect(off[MODE_INSTRUCTION_KEYS.deepResearch]).toBe('');
  });

  it('keeps web search enabled inside deep research', () => {
    const entries = modeInstructionEntries({ webSearch: false, thinking: false, deepResearch: true });
    expect(entries[MODE_INSTRUCTION_KEYS.webSearch]).toContain('WŁĄCZONE');
    expect(entries[MODE_INSTRUCTION_KEYS.deepResearch]).toContain('websearch');
  });
});
