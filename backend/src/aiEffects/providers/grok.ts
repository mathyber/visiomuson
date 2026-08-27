import { createOpenAiCompatibleProvider } from './openAiCompatible.js';

// xAI's Grok API is an OpenAI-compatible /v1/chat/completions clone (same request/response shape,
// different base URL and model namespace) — confirmed against docs.x.ai, so no bespoke provider
// implementation is needed here, just the base URL. Admin enters whichever model id (e.g.
// `grok-4`, `grok-4-fast`) into the model catalog's free-text `model` field
// (aiEffects/modelCatalog.ts), same as any other provider.
export const grokProvider = createOpenAiCompatibleProvider('https://api.x.ai');
