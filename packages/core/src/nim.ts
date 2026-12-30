/**
 * NVIDIA NIM presets: NVIDIA-hosted models reached through the local OpenCode engine.
 * NIM exposes an OpenAI-compatible API, so the provider is declared in `opencode.json` with
 * `@ai-sdk/openai-compatible` and the key comes from the `NVIDIA_API_KEY` env var that the
 * runtime injects into the engine process. No EVE server, no proxy — the key never leaves the phone.
 */

export const NIM_PROVIDER_ID = 'nvidia';
export const NIM_PROVIDER_NAME = 'NVIDIA NIM';
export const NIM_BASE_URL = 'https://integrate.api.nvidia.com/v1';
/** env var the engine reads the key from (see EveRuntimeModule `writeSearchKeys` allowlist) */
export const NIM_KEY_ENV = 'NVIDIA_API_KEY';
export const NIM_KEY_PLACEHOLDER = 'nvapi-…';
export const NIM_HELP_URL = 'https://build.nvidia.com/settings/api-keys';
export const NIM_DOCS_URL = 'https://docs.build.nvidia.com/';

export type NimModelPreset = {
  id: string;
  name: string;
  /** short Polish hint shown in the model picker */
  note?: string;
  /** accepts images */
  vision?: boolean;
  /** returns a reasoning trace */
  reasoning?: boolean;
};

/**
 * Models worth offering out of the box. The NIM catalogue is much larger and changes over time;
 * these are the general chat / vision / reasoning models (embeddings, guards and safety models
 * are not chat models, so they are deliberately not listed).
 */
export const NIM_MODELS: NimModelPreset[] = [
  { id: 'qwen/qwen4-35b-a3b', name: 'Qwen4 35B A3B', note: 'uniwersalny · szybki' },
  { id: 'nvidia/nemotron-3.5-super-vl-120b-a12b', name: 'Nemotron 3.5 Super VL 120B', note: 'duży · widzi zdjęcia', vision: true },
  { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', name: 'Nemotron 3.5 Lightning 30B', note: 'szybki' },
  { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', name: 'Nemotron 3 Nano Omni 30B', note: 'rozumowanie', reasoning: true },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b', name: 'Nemotron 3 Ultra 550B', note: 'największy', reasoning: true },
  { id: 'moonshotai/kimi-k3.1-pro', name: 'Kimi K3.1 Pro', note: 'długi kontekst' },
  { id: 'z-ai/glm-5.3-flash', name: 'GLM 5.3 Flash', note: 'szybki · many języki' },
  { id: 'minimaxai/minimax-m3.1-flash', name: 'MiniMax M3.1 Flash', note: 'szybki' },
  { id: 'google/gemma-3-12b-it', name: 'Gemma 3 12B IT', note: 'lekki · widzi zdjęcia', vision: true },
  { id: 'stepfun-ai/step-5-preview', name: 'Step 5 Preview', note: 'widzi zdjęcia', vision: true },
  { id: 'thinkingmachines/inkling-2-mini', name: 'Inkling 2 Mini', note: 'eksperymentalny' },
  { id: 'poolside/laguna-xs-2.1', name: 'Laguna XS 2.1', note: 'eksperymentalny' },
];

export function nimModelById(id: string): NimModelPreset | undefined {
  return NIM_MODELS.find((m) => m.id === id);
}

export type NimProviderBlock = {
  npm: string;
  name: string;
  options: { baseURL: string; apiKey: string };
  models: Record<string, { name: string }>;
};

/**
 * The `provider.nvidia` block for `opencode.json`. Returns `undefined` when the provider should be
 * omitted (no key saved yet) so the engine never starts with an empty `apiKey`.
 */
export function nimProviderConfig(enabled: boolean): NimProviderBlock | undefined {
  if (!enabled) return undefined;
  const models: Record<string, { name: string }> = {};
  for (const model of NIM_MODELS) models[model.id] = { name: model.name };
  return {
    npm: '@ai-sdk/openai-compatible',
    name: NIM_PROVIDER_NAME,
    options: { baseURL: NIM_BASE_URL, apiKey: `{env:${NIM_KEY_ENV}}` },
    models,
  };
}

/** `{ NVIDIA_API_KEY: '…' }` for the native key store (empty object when there is no key). */
export function nimKeyEnv(key: string | undefined): Record<string, string> {
  const clean = (key ?? '').trim();
  return clean ? { [NIM_KEY_ENV]: clean } : {};
}
