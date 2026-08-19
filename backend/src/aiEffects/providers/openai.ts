import { getAiEffectsSettings } from '../settings.js';
import { AI_EFFECT_SYSTEM_PROMPT } from '../systemPrompt.js';
import type { GeneratedEffect, LlmProvider } from './types.js';
import { fetchChatCompletionContent, moderateText, userContent, type ChatMessage } from '../../llm/openaiChat.js';

async function callChatCompletionsJson(messages: ChatMessage[]): Promise<GeneratedEffect> {
  const { openaiApiKey, model, reasoningEffort } = getAiEffectsSettings();
  if (!openaiApiKey) {
    throw new Error('AI effect generation is not configured (no API key set)');
  }
  // Room for a genuinely elaborate draw() body (many helper branches, precomputed tables, more
  // params) plus the {code, params} JSON wrapper overhead — not just runtime complexity but
  // source-length complexity too.
  const content = await fetchChatCompletionContent(openaiApiKey, model, reasoningEffort, messages, 0.7, { maxCompletionTokens: 4000 });

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('OpenAI response was not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { code?: unknown }).code !== 'string') {
    throw new Error('OpenAI response did not contain a "code" string');
  }
  const { code, params, palette } = parsed as { code: string; params?: unknown; palette?: unknown };
  return { code, rawParams: params, rawPalette: palette };
}

class OpenAiProvider implements LlmProvider {
  async generateEffectCode(prompt: string, imageDataUrl?: string): Promise<GeneratedEffect> {
    return callChatCompletionsJson([
      { role: 'system', content: AI_EFFECT_SYSTEM_PROMPT },
      { role: 'user', content: userContent(prompt, imageDataUrl) },
    ]);
  }

  async refineEffectCode({ originalPrompt, previousCode, instruction, priorInstructions, imageDataUrl }: {
    originalPrompt: string;
    previousCode: string;
    instruction: string;
    priorInstructions?: string[];
    imageDataUrl?: string;
  }): Promise<GeneratedEffect> {
    // Feed the previous result back as the model's own prior turn (not folded into a single user
    // message) so it reads as "here's what you made, now adjust it" rather than a fresh ask —
    // multi-turn framing keeps the model anchored to the existing structure instead of rewriting
    // from scratch. previousCode is just the "code" field's value, not the full {code,params} JSON
    // — feeding raw JSON back as the assistant turn would encourage the model to echo/nest JSON
    // inside JSON on the next turn.
    //
    // priorInstructions is deliberately just a list of past instruction strings, not a full
    // replayed multi-turn conversation with an intermediate code snapshot per past fix — that
    // would grow the request (and cost) with every fix made over a long editing session. A short
    // reminder of what was already asked for is enough to stop a new fix from quietly undoing an
    // old one; previousCode already shows the model the current end state either way.
    const priorNote = priorInstructions && priorInstructions.length > 0
      ? `\n\nEarlier fixes already applied to reach this version, in order — keep satisfying these too unless the new request below conflicts with one of them: ${priorInstructions.map((p, i) => `${i + 1}) ${p}`).join(' ')}`
      : '';
    return callChatCompletionsJson([
      { role: 'system', content: AI_EFFECT_SYSTEM_PROMPT },
      { role: 'user', content: originalPrompt },
      { role: 'assistant', content: previousCode },
      {
        role: 'user',
        content: userContent(
          `Fix the effect above: ${instruction}${priorNote}\n\nRespond with the same {code, params} JSON shape as before — the complete corrected function plus its (possibly updated) params array, following all the same rules. Keep everything that already works; change only what the feedback asks for.`,
          imageDataUrl,
        ),
      },
    ]);
  }
}

/** Cheap pre-check on user-authored text (and, when attached, the reference image — the
 * moderation endpoint accepts the same multimodal input shape as chat completions, so an attached
 * image doesn't silently bypass moderation), ahead of spending a generation call. OpenAI-specific
 * — not part of LlmProvider. */
export async function moderateEffectPrompt(prompt: string, imageDataUrl?: string): Promise<{ flagged: boolean }> {
  const { openaiApiKey } = getAiEffectsSettings();
  return moderateText(openaiApiKey, prompt, imageDataUrl);
}

export const openAiProvider = new OpenAiProvider();
