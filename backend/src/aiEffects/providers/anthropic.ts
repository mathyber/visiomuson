import type { GeneratedEffect, LlmCallOpts, LlmProvider } from './types.js';
import { fetchAnthropicMessageContent, userContent, type AnthropicMessage } from '../../llm/anthropicChat.js';

async function callMessagesJson(systemPrompt: string, messages: AnthropicMessage[], opts: LlmCallOpts): Promise<GeneratedEffect> {
  const content = await fetchAnthropicMessageContent(opts.apiKey, opts.model, systemPrompt, messages);

  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('Anthropic response was not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { code?: unknown }).code !== 'string') {
    throw new Error('Anthropic response did not contain a "code" string');
  }
  const { code, params, palette } = parsed as { code: string; params?: unknown; palette?: unknown };
  return { code, rawParams: params, rawPalette: palette };
}

class AnthropicProvider implements LlmProvider {
  async generateEffectCode(prompt: string, systemPrompt: string, imageDataUrl: string | undefined, opts: LlmCallOpts): Promise<GeneratedEffect> {
    return callMessagesJson(systemPrompt, [
      { role: 'user', content: userContent(prompt, imageDataUrl) },
    ], opts);
  }

  async refineEffectCode({ originalPrompt, previousCode, instruction, systemPrompt, priorInstructions, imageDataUrl, ...opts }: {
    originalPrompt: string;
    previousCode: string;
    instruction: string;
    systemPrompt: string;
    priorInstructions?: string[];
    imageDataUrl?: string;
  } & LlmCallOpts): Promise<GeneratedEffect> {
    // Same multi-turn framing as providers/openai.ts's refineEffectCode — see that file's doc
    // comment for why (previousCode as a real prior assistant turn, priorInstructions as a short
    // reminder rather than a full replayed conversation).
    const priorNote = priorInstructions && priorInstructions.length > 0
      ? `\n\nEarlier fixes already applied to reach this version, in order — keep satisfying these too unless the new request below conflicts with one of them: ${priorInstructions.map((p, i) => `${i + 1}) ${p}`).join(' ')}`
      : '';
    return callMessagesJson(systemPrompt, [
      { role: 'user', content: originalPrompt },
      { role: 'assistant', content: previousCode },
      {
        role: 'user',
        content: userContent(
          `Fix the effect above: ${instruction}${priorNote}\n\nRespond with the same {code, params} JSON shape as before — the complete corrected function plus its (possibly updated) params array, following all the same rules. Keep everything that already works; change only what the feedback asks for.`,
          imageDataUrl,
        ),
      },
    ], opts);
  }
}

export const anthropicProvider = new AnthropicProvider();
