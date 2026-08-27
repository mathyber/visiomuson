import type { ModelProviderId } from '../modelCatalog.js';
import type { LlmProvider } from './types.js';
import { openAiProvider } from './openai.js';
import { anthropicProvider } from './anthropic.js';
import { deepSeekProvider } from './deepseek.js';
import { grokProvider } from './grok.js';

export function resolveProvider(providerId: ModelProviderId): LlmProvider {
  if (providerId === 'anthropic') return anthropicProvider;
  if (providerId === 'deepseek') return deepSeekProvider;
  if (providerId === 'grok') return grokProvider;
  return openAiProvider;
}
