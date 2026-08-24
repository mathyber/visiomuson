import type { ModelProviderId } from '../modelCatalog.js';
import type { LlmProvider } from './types.js';
import { openAiProvider } from './openai.js';
import { anthropicProvider } from './anthropic.js';
import { deepSeekProvider } from './deepseek.js';

export function resolveProvider(providerId: ModelProviderId): LlmProvider {
  if (providerId === 'anthropic') return anthropicProvider;
  if (providerId === 'deepseek') return deepSeekProvider;
  return openAiProvider;
}
