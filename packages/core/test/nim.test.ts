import { describe, expect, it } from 'vitest';
import { buildEngineConfig } from '../src/engineConfig';
import { NIM_BASE_URL, NIM_KEY_ENV, NIM_MODELS, NIM_PROVIDER_ID, nimKeyEnv, nimProviderConfig } from '../src/nim';
import { WEB_SEARCH_PROVIDERS } from '../src/websearch';

describe('nimProviderConfig', () => {
  it('is omitted when the provider is disabled (no key yet)', () => {
    expect(nimProviderConfig(false)).toBeUndefined();
  });

  it('declares the OpenAI-compatible endpoint and reads the key from the env', () => {
    const block = nimProviderConfig(true);
    expect(block?.npm).toBe('@ai-sdk/openai-compatible');
    expect(block?.options.baseURL).toBe(NIM_BASE_URL);
    expect(block?.options.apiKey).toBe(`{env:${NIM_KEY_ENV}}`);
  });

  it('lists chat models only (no embeddings, guards or safety models)', () => {
    const block = nimProviderConfig(true);
    const ids = Object.keys(block?.models ?? {});
    expect(ids.length).toBe(NIM_MODELS.length);
    for (const id of ids) {
      expect(id).not.toMatch(/embed|guard|retriever|safety|ising|nvclip|translate|video/);
      expect(block?.models[id]?.name).toBeTruthy();
    }
  });

  it('produces a key env object only when a key is present', () => {
    expect(nimKeyEnv('  ')).toEqual({});
    expect(nimKeyEnv('nvapi-abc')).toEqual({ NVIDIA_API_KEY: 'nvapi-abc' });
  });
});

describe('buildEngineConfig', () => {
  it('always configures web search and skips the NIM block without a key', () => {
    const config = buildEngineConfig({ webSearch: 'tavily', nim: false });
    expect(config.$schema).toBe('https://opencode.ai/config.json');
    expect(config.websearch).toEqual({ provider: 'tavily' });
    expect(config.provider).toBeUndefined();
  });

  it('merges the NIM provider block with the web search provider', () => {
    const config = buildEngineConfig({ webSearch: WEB_SEARCH_PROVIDERS[0]!.id, nim: true });
    expect(config.websearch.provider).toBe(WEB_SEARCH_PROVIDERS[0]!.id);
    expect(Object.keys(config.provider ?? {})).toEqual([NIM_PROVIDER_ID]);
    expect(config.provider?.nvidia?.options.baseURL).toBe(NIM_BASE_URL);
  });

  it('falls back to the default web search provider', () => {
    const config = buildEngineConfig({});
    expect(WEB_SEARCH_PROVIDERS.some((p) => p.id === config.websearch.provider)).toBe(true);
  });
});
