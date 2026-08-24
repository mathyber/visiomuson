import type { GeneratedEffect, LlmCallOpts, LlmProvider } from './types.js';
import { fetchChatCompletionContent, userContent, type ChatMessage } from '../../llm/openaiChat.js';

/**
 * Factory for any provider whose API is a straight `/v1/chat/completions` clone of OpenAI's —
 * same request/response shape, just a different base URL and model namespace. OpenAI itself and
 * DeepSeek both qualify (see providers/openai.ts and providers/deepseek.ts); Anthropic does not
 * (different endpoint shape entirely — see providers/anthropic.ts), which is why *that* one still
 * needs its own from-scratch implementation instead of going through this factory.
 */
export function createOpenAiCompatibleProvider(baseUrl: string): LlmProvider {
  async function callChatCompletionsJson(messages: ChatMessage[], opts: LlmCallOpts): Promise<GeneratedEffect> {
    // Room for a genuinely elaborate draw() body (many helper branches, precomputed tables, more
    // params) plus the {code, params} JSON wrapper overhead — not just runtime complexity but
    // source-length complexity too.
    const content = await fetchChatCompletionContent(baseUrl, opts.apiKey, opts.model, opts.reasoningEffort, messages, 0.7, { maxCompletionTokens: 4000 });

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error(`Response from ${baseUrl} was not valid JSON`);
    }
    if (typeof parsed !== 'object' || parsed === null || typeof (parsed as { code?: unknown }).code !== 'string') {
      throw new Error(`Response from ${baseUrl} did not contain a "code" string`);
    }
    const { code, params, palette } = parsed as { code: string; params?: unknown; palette?: unknown };
    return { code, rawParams: params, rawPalette: palette };
  }

  return {
    async generateEffectCode(prompt, systemPrompt, imageDataUrl, opts) {
      return callChatCompletionsJson([
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent(prompt, imageDataUrl) },
      ], opts);
    },

    async refineEffectCode({ originalPrompt, previousCode, instruction, systemPrompt, priorInstructions, imageDataUrl, ...opts }) {
      // Feed the previous result back as the model's own prior turn (not folded into a single
      // user message) so it reads as "here's what you made, now adjust it" rather than a fresh
      // ask — multi-turn framing keeps the model anchored to the existing structure instead of
      // rewriting from scratch. previousCode is just the "code" field's value, not the full
      // {code,params} JSON — feeding raw JSON back as the assistant turn would encourage the
      // model to echo/nest JSON inside JSON on the next turn.
      //
      // priorInstructions is deliberately just a list of past instruction strings, not a full
      // replayed multi-turn conversation with an intermediate code snapshot per past fix — that
      // would grow the request (and cost) with every fix made over a long editing session. A
      // short reminder of what was already asked for is enough to stop a new fix from quietly
      // undoing an old one; previousCode already shows the model the current end state either way.
      const priorNote = priorInstructions && priorInstructions.length > 0
        ? `\n\nEarlier fixes already applied to reach this version, in order — keep satisfying these too unless the new request below conflicts with one of them: ${priorInstructions.map((p, i) => `${i + 1}) ${p}`).join(' ')}`
        : '';
      return callChatCompletionsJson([
        { role: 'system', content: systemPrompt },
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
    },
  };
}
