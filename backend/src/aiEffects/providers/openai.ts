import { getAiEffectsSettings } from '../settings.js';
import { moderateText } from '../../llm/openaiChat.js';
import { createOpenAiCompatibleProvider } from './openAiCompatible.js';

/** Cheap pre-check on user-authored text (and, when attached, the reference image — the
 * moderation endpoint accepts the same multimodal input shape as chat completions, so an attached
 * image doesn't silently bypass moderation), ahead of spending a generation call. OpenAI-specific
 * — not part of LlmProvider, and used regardless of which provider actually generates (Anthropic
 * and DeepSeek have no moderation endpoint of their own). */
export async function moderateEffectPrompt(prompt: string, imageDataUrl?: string): Promise<{ flagged: boolean }> {
  const { openaiApiKey } = getAiEffectsSettings();
  return moderateText(openaiApiKey, prompt, imageDataUrl);
}

export const openAiProvider = createOpenAiCompatibleProvider('https://api.openai.com');
