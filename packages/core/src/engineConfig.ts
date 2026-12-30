import { nimProviderConfig, type NimProviderBlock } from './nim';
import { webSearchProvider, type WebSearchProviderID } from './websearch';

/** Shape of the engine's `opencode.json` that EVE writes on boot and whenever settings change. */
export type EngineConfig = {
  $schema: string;
  websearch: { provider: WebSearchProviderID };
  provider?: Record<string, NimProviderBlock>;
};

export type EngineConfigInput = {
  /** web search provider the engine should register (always set: without it there is no websearch tool) */
  webSearch?: WebSearchProviderID;
  /** include the NVIDIA NIM provider block (only meaningful when a key is stored) */
  nim?: boolean;
};

/**
 * Builds the whole engine config in one place. Web search is always configured; the NIM provider
 * block is added only when a key exists, so an empty `apiKey` never reaches the engine.
 */
export function buildEngineConfig(input: EngineConfigInput): EngineConfig {
  const config: EngineConfig = {
    $schema: 'https://opencode.ai/config.json',
    websearch: { provider: webSearchProvider(input.webSearch).id },
  };
  const nim = nimProviderConfig(input.nim === true);
  if (nim) config.provider = { nvidia: nim };
  return config;
}
