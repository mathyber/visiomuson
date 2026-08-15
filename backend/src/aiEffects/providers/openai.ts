import { getAiEffectsSettings } from '../settings.js';
import { AI_EFFECT_SYSTEM_PROMPT } from '../systemPrompt.js';
import type { LlmProvider } from './types.js';

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

async function callChatCompletions(messages: ChatMessage[]): Promise<string> {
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
      temperature: 0.7,
      max_tokens: 1200,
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
    throw new Error('OpenAI response did not contain generated code');
  }
  return content;
}

class OpenAiProvider implements LlmProvider {
  async generateEffectCode(prompt: string): Promise<string> {
    return callChatCompletions([
      { role: 'system', content: AI_EFFECT_SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ]);
  }

  async refineEffectCode({ originalPrompt, previousCode, instruction }: {
    originalPrompt: string;
    previousCode: string;
    instruction: string;
  }): Promise<string> {
    // Feed the previous result back as the model's own prior turn (not folded into a single user
    // message) so it reads as "here's what you made, now adjust it" rather than a fresh ask —
    // multi-turn framing keeps the model anchored to the existing structure instead of rewriting
    // from scratch.
    return callChatCompletions([
      { role: 'system', content: AI_EFFECT_SYSTEM_PROMPT },
      { role: 'user', content: originalPrompt },
      { role: 'assistant', content: previousCode },
      {
        role: 'user',
        content: `Fix the effect above: ${instruction}\n\nRespond with the complete corrected function — same rules as before (ONLY the function definition, no markdown, same API surface). Keep everything that already works; change only what the feedback asks for.`,
      },
    ]);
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
