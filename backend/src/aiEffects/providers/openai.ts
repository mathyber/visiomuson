import { getAiEffectsSettings } from '../settings.js';
import { AI_EFFECT_SYSTEM_PROMPT } from '../systemPrompt.js';
import { AI_STORYLINE_SYSTEM_PROMPT } from '../systemPromptStoryline.js';
import type { GeneratedEffect, LlmProvider, StorylineScene, StorylineSegmentInput } from './types.js';

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

async function fetchChatCompletionContent(messages: ChatMessage[], temperature: number): Promise<string> {
  const { openaiApiKey, model } = getAiEffectsSettings();
  if (!openaiApiKey) {
    throw new Error('AI effect generation is not configured (no API key set)');
  }

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiApiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature,
      // Room for a genuinely elaborate draw() body (many helper branches, precomputed tables,
      // more params) plus the {code, params} JSON wrapper overhead — not just runtime complexity
      // but source-length complexity too.
      max_tokens: 4000,
      // Forces a syntactically valid JSON response — the system prompt describes the JSON shape
      // we actually want, this just prevents the model wrapping/prefacing it with prose or
      // markdown fences, which free-text mode allowed and was a real source of failures.
      response_format: { type: 'json_object' },
      messages,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`OpenAI request failed (${response.status}): ${detail.slice(0, 500)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    throw new Error('OpenAI response did not contain content');
  }
  return content;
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
  async generateEffectCode(prompt: string): Promise<GeneratedEffect> {
    return callChatCompletionsJson([
      { role: 'system', content: AI_EFFECT_SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ]);
  }

  async refineEffectCode({ originalPrompt, previousCode, instruction, priorInstructions }: {
    originalPrompt: string;
    previousCode: string;
    instruction: string;
    priorInstructions?: string[];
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
        content: `Fix the effect above: ${instruction}${priorNote}\n\nRespond with the same {code, params} JSON shape as before — the complete corrected function plus its (possibly updated) params array, following all the same rules. Keep everything that already works; change only what the feedback asks for.`,
      },
    ]);
  }

  async planStoryline({ segments, durationSec, mood }: {
    segments: StorylineSegmentInput[];
    durationSec: number;
    mood?: string;
  }): Promise<StorylineScene[]> {
    const segmentLines = segments
      .map((s, i) => `${i}: ${s.startSec.toFixed(1)}s–${s.endSec.toFixed(1)}s, energy ${s.energy.toFixed(2)}`)
      .join('\n');
    const moodLine = mood ? `\n\nUser-requested overall mood/theme: ${mood}` : '';
    const userMessage = `Track duration: ${durationSec.toFixed(1)}s. Segments (index: start–end, normalized energy):\n${segmentLines}${moodLine}`;

    // Higher temperature than effect-code generation (0.7) — this call is asked to invent a
    // narrative, where more variation between runs is a feature, not a source of broken code.
    const content = await fetchChatCompletionContent(
      [
        { role: 'system', content: AI_STORYLINE_SYSTEM_PROMPT },
        { role: 'user', content: userMessage },
      ],
      0.85,
    );

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error('OpenAI response was not valid JSON');
    }
    const scenes = (parsed as { scenes?: unknown })?.scenes;
    if (!Array.isArray(scenes)) {
      throw new Error('OpenAI response did not contain a "scenes" array');
    }
    return scenes.map((raw, i) => {
      const index = typeof (raw as { index?: unknown })?.index === 'number' ? (raw as { index: number }).index : i;
      const prompt = typeof (raw as { prompt?: unknown })?.prompt === 'string' ? (raw as { prompt: string }).prompt.trim() : '';
      return { index, prompt };
    });
  }
}

/** Cheap pre-check on user-authored text, ahead of spending a generation call. OpenAI-specific — not part of LlmProvider. */
export async function moderateEffectPrompt(prompt: string): Promise<{ flagged: boolean }> {
  const { openaiApiKey } = getAiEffectsSettings();
  if (!openaiApiKey) return { flagged: false };

  const response = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${openaiApiKey}`,
    },
    body: JSON.stringify({ input: prompt }),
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
