import { createOpenAiCompatibleProvider } from './openAiCompatible.js';

// DeepSeek's API is an OpenAI-compatible /v1/chat/completions clone (same request/response
// shape, different base URL and model namespace) — confirmed against api-docs.deepseek.com, so
// no bespoke provider implementation is needed here, just the base URL. Current model ids as of
// 2026-08 are `deepseek-v4-flash` and `deepseek-v4-pro` (the older `deepseek-chat`/
// `deepseek-reasoner` names were retired 2026-07-24) — admin enters whichever one into the model
// catalog's free-text `model` field (aiEffects/modelCatalog.ts), same as any other provider.
export const deepSeekProvider = createOpenAiCompatibleProvider('https://api.deepseek.com');
