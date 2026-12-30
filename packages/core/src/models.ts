import type { ModelInfo, ModelRef, ProviderInfo } from './types';

/** Providers EVE offers in onboarding (all BYOK or local; no EVE account anywhere). */
export type ProviderPreset = {
  id: string;
  name: string;
  /** OpenCode provider id used when saving the key */
  opencodeProvider: string;
  keyLabel: string;
  keyPlaceholder: string;
  helpUrl: string;
  local?: boolean;
};

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    opencodeProvider: 'openai',
    keyLabel: 'Klucz API OpenAI',
    keyPlaceholder: 'sk-…',
    helpUrl: 'https://platform.openai.com/api-keys',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    opencodeProvider: 'anthropic',
    keyLabel: 'Klucz API Anthropic',
    keyPlaceholder: 'sk-ant-…',
    helpUrl: 'https://console.anthropic.com/settings/keys',
  },
  {
    id: 'google',
    name: 'Google',
    opencodeProvider: 'google',
    keyLabel: 'Klucz API Google AI Studio',
    keyPlaceholder: 'AIza…',
    helpUrl: 'https://aistudio.google.com/apikey',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    opencodeProvider: 'openrouter',
    keyLabel: 'Klucz API OpenRouter',
    keyPlaceholder: 'sk-or-…',
    helpUrl: 'https://openrouter.ai/keys',
  },
  {
    id: 'opencode',
    name: 'OpenCode Zen',
    opencodeProvider: 'opencode',
    keyLabel: 'Klucz OpenCode Zen (darmowe modele też)',
    keyPlaceholder: 'sk-…',
    helpUrl: 'https://opencode.ai/docs/zen/',
  },
  {
    id: 'local',
    name: 'Lokalny model',
    opencodeProvider: '',
    keyLabel: '',
    keyPlaceholder: '',
    helpUrl: 'https://opencode.ai/docs/providers/',
    local: true,
  },
];

export function modelKeyOf(ref: ModelRef): string {
  return `${ref.providerID}/${ref.modelID}`;
}

/** Sort models: free first, then configured providers, then alphabetically. */
export function sortModels(models: ModelInfo[], configuredProviders: Set<string> = new Set()): ModelInfo[] {
  return [...models].sort((a, b) => {
    if (a.free !== b.free) return a.free ? -1 : 1;
    const ac = configuredProviders.has(a.providerID) ? 0 : 1;
    const bc = configuredProviders.has(b.providerID) ? 0 : 1;
    if (ac !== bc) return ac - bc;
    return a.name.localeCompare(b.name);
  });
}

export function filterModels(models: ModelInfo[], providerID?: string, query = ''): ModelInfo[] {
  const q = query.trim().toLowerCase();
  return models.filter((m) => {
    if (providerID && m.providerID !== providerID) return false;
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || m.key.toLowerCase().includes(q) || m.providerName.toLowerCase().includes(q);
  });
}

export function formatPrice(model: ModelInfo | undefined): string {
  if (!model) return '';
  if (model.free) return 'DARMOWY';
  if (model.inputCost == null && model.outputCost == null) return '';
  const fmt = (n: number | undefined) => (n == null ? '?' : `$${(n * 1_000_000).toFixed(2)}`);
  return `${fmt(model.inputCost)} / ${fmt(model.outputCost)} za 1M`;
}

export function providerById(providers: ProviderInfo[], id: string): ProviderInfo | undefined {
  return providers.find((p) => p.id === id);
}

export function defaultModel(models: ModelInfo[], preferredKey?: string): ModelInfo | undefined {
  if (preferredKey) {
    const found = models.find((m) => m.key === preferredKey);
    if (found) return found;
  }
  return models.find((m) => m.free) ?? models[0];
}
