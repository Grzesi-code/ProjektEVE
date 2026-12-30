/** Web search provider presets for the locally running OpenCode engine. Pure data + helpers. */

export type WebSearchProviderID = 'exa' | 'firecrawl' | 'parallel' | 'perplexity' | 'tavily' | 'tinyfish';

export type WebSearchProviderPreset = {
  id: WebSearchProviderID;
  name: string;
  /** env var the OpenCode engine reads the optional API key from */
  env: string;
  /** whether the provider requires a key (others work keyless with limits) */
  requiresKey: boolean;
  helpUrl: string;
  note: string;
};

export const WEB_SEARCH_PROVIDERS: WebSearchProviderPreset[] = [
  { id: 'exa', name: 'Exa', env: 'EXA_API_KEY', requiresKey: false, helpUrl: 'https://exa.ai', note: 'domyślny · działa bez klucza' },
  { id: 'firecrawl', name: 'Firecrawl', env: 'FIRECRAWL_API_KEY', requiresKey: false, helpUrl: 'https://www.firecrawl.dev', note: 'działa bez klucza, klucz podnosi limity' },
  { id: 'tavily', name: 'Tavily', env: 'TAVILY_API_KEY', requiresKey: false, helpUrl: 'https://tavily.com', note: 'klucz zalecany' },
  { id: 'parallel', name: 'Parallel', env: 'PARALLEL_API_KEY', requiresKey: false, helpUrl: 'https://parallel.ai', note: 'klucz zalecany' },
  { id: 'perplexity', name: 'Perplexity', env: 'PERPLEXITY_API_KEY', requiresKey: true, helpUrl: 'https://www.perplexity.ai/settings/api', note: 'wymaga klucza' },
  { id: 'tinyfish', name: 'TinyFish', env: 'TINYFISH_API_KEY', requiresKey: false, helpUrl: 'https://tinyfish.ai', note: 'klucz zalecany' },
];

export const DEFAULT_WEB_SEARCH_PROVIDER: WebSearchProviderID = 'exa';

export function isWebSearchProviderID(value: unknown): value is WebSearchProviderID {
  return typeof value === 'string' && WEB_SEARCH_PROVIDERS.some((p) => p.id === value);
}

export function webSearchProvider(id: WebSearchProviderID | undefined): WebSearchProviderPreset {
  return WEB_SEARCH_PROVIDERS.find((p) => p.id === id) ?? WEB_SEARCH_PROVIDERS[0]!;
}

/**
 * Configuration written to the engine's `opencode.json`. Without `websearch` set, OpenCode
 * registers no search provider at all; naming one enables the `websearch` tool.
 */
export function webSearchEngineConfig(id: WebSearchProviderID | undefined): { $schema: string; websearch: { provider: WebSearchProviderID } } {
  return {
    $schema: 'https://opencode.ai/config.json',
    websearch: { provider: webSearchProvider(id).id },
  };
}

/** Search keys object for the native key store: `{ EXA_API_KEY: '…' }` (empty when no key). */
export function webSearchKeyEnv(id: WebSearchProviderID | undefined, key: string | undefined): Record<string, string> {
  const preset = webSearchProvider(id);
  const clean = (key ?? '').trim();
  return clean ? { [preset.env]: clean } : {};
}
