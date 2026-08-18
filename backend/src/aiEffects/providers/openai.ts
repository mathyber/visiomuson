import { getAiEffectsSettings } from '../settings.js';
import { AI_EFFECT_SYSTEM_PROMPT } from '../systemPrompt.js';
import type { GeneratedEffect, LlmProvider } from './types.js';

type ChatContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string | ChatContentPart[] };

/** Builds the content for a user turn that may carry a reference image — plain string when there's
 * no image (unchanged behavior), a content-part array (OpenAI's multimodal message shape) when
 * there is. */
function userContent(text: string, imageDataUrl?: string): string | ChatContentPart[] {
  if (!imageDataUrl) return text;
  return [
    { type: 'text', text },
    { type: 'image_url', image_url: { url: imageDataUrl } },
  ];
}

async function postChatCompletion(
  apiKey: string,
  body: Record<string, unknown>,
): Promise<
  | { ok: true; content: string }
  | { ok: false; status: number; detail: string }
  | { ok: false; status: 'empty'; finishReason: string | undefined }
> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    return { ok: false, status: response.status, detail };
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    return { ok: false, status: 'empty', finishReason: data.choices?.[0]?.finish_reason };
  }
  return { ok: true, content };
}

async function fetchChatCompletionContent(messages: ChatMessage[], temperature: number): Promise<string> {
  const { openaiApiKey, model, reasoningEffort } = getAiEffectsSettings();
  if (!openaiApiKey) {
    throw new Error('AI effect generation is not configured (no API key set)');
  }

  const body: Record<string, unknown> = {
    model,
    temperature,
    // Omitted entirely unless set — only reasoning-capable models accept this param at all, and
    // an admin picks a value (e.g. 'low'/'minimal') per the model currently configured above.
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
    // Room for a genuinely elaborate draw() body (many helper branches, precomputed tables,
    // more params) plus the {code, params} JSON wrapper overhead — not just runtime complexity
    // but source-length complexity too. Newer models reject the older `max_tokens` name and
    // require `max_completion_tokens` instead.
    max_completion_tokens: 4000,
    // Forces a syntactically valid JSON response — the system prompt describes the JSON shape
    // we actually want, this just prevents the model wrapping/prefacing it with prose or
    // markdown fences, which free-text mode allowed and was a real source of failures.
    response_format: { type: 'json_object' },
    messages,
  };

  let result = await postChatCompletion(openaiApiKey, body);
  if (!result.ok && result.status === 400 && /"param"\s*:\s*"temperature"/.test(result.detail)) {
    // Some newer models only accept the default temperature (1) and 400 on any override — retry
    // once without it rather than hardcoding a list of which models this applies to.
    delete body.temperature;
    result = await postChatCompletion(openaiApiKey, body);
  }

  if (!result.ok && result.status === 'empty' && result.finishReason === 'length') {
    // Reasoning models spend hidden "thinking" tokens out of the same max_completion_tokens
    // budget before writing the visible answer — a long reasoning pass can exhaust the budget
    // with nothing left for the actual JSON. Retry once with a much larger budget rather than
    // permanently inflating the default for every model/request.
    body.max_completion_tokens = 16000;
    result = await postChatCompletion(openaiApiKey, body);
  }

  if (!result.ok) {
    const detail = result.status === 'empty'
      ? `no content (finish_reason: ${result.finishReason ?? 'unknown'})`
      : `${result.status}: ${result.detail.slice(0, 500)}`;
    throw new Error(`OpenAI request failed (${detail})`);
  }
  return result.content;
}

async function callChatCompletionsJson(messages: ChatMessage[]): Promise<GeneratedEffect> {
  const content = await fetchChatCompletionContent(messages, 0.7);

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
  if (!openaiApiKey) return { flagged: false };

  const response = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiApiKey}`,
    },
    body: JSON.stringify({ input: imageDataUrl ? userContent(prompt, imageDataUrl) : prompt }),
  });
  if (!response.ok) {
    // Moderation is a defense-in-depth extra, not the gate itself — fail open rather than
    // blocking legitimate generations if OpenAI's moderation endpoint has an outage.
    return { flagged: false };
  }
  const data = (await response.json()) as { results?: Array<{ flagged?: boolean }> };
  return { flagged: data.results?.[0]?.flagged === true };
}

export const openAiProvider = new OpenAiProvider();
