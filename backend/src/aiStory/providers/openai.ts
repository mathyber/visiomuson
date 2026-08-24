import { getAiEffectsSettings } from '../../aiEffects/settings.js';
import { config } from '../../config.js';
import { fetchChatCompletionContent, moderateText } from '../../llm/openaiChat.js';
import { AI_STORY_SYSTEM_PROMPT } from '../systemPrompt.js';
import { validateStoryScenes } from '../validateStory.js';
import type { StoryLlmProvider, StorySegmentIn, StoryScene } from '../types.js';

// Scenes are far more verbose than an effect's {code, params} JSON — several free-text fields per
// scene, up to MAX_SEGMENTS (routes.ts) scenes — so this needs a larger budget than aiEffects'
// default 4000. Raised alongside the shift to short, frequently-cut scenes (more scenes per track
// at the same duration than the old pacing).
const MAX_COMPLETION_TOKENS = 12000;

class OpenAiStoryProvider implements StoryLlmProvider {
  async generateStory(input: { trackName: string | null; durationSec: number; segments: StorySegmentIn[] }): Promise<{ scenes: StoryScene[] }> {
    const { openaiApiKey, reasoningEffort } = getAiEffectsSettings();
    if (!openaiApiKey) {
      throw new Error('AI story generation is not configured (no API key set)');
    }

    // No admin-editable model choice for AI Story (a paused/shelved experiment, see CLAUDE.md
    // memory) — just the same bootstrap default aiEffects/modelCatalog.ts's default catalog entry
    // is seeded from, rather than a second admin-facing knob for a feature that isn't active.
    const content = await fetchChatCompletionContent(
      'https://api.openai.com',
      openaiApiKey,
      config.aiEffectModel,
      reasoningEffort,
      [
        { role: 'system', content: AI_STORY_SYSTEM_PROMPT },
        { role: 'user', content: JSON.stringify(input) },
      ],
      0.8,
      { maxCompletionTokens: MAX_COMPLETION_TOKENS },
    );

    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new Error('OpenAI response was not valid JSON');
    }

    const validated = validateStoryScenes(parsed, input.segments.length, 300);
    if (!validated.ok) {
      throw new Error(`OpenAI story response failed validation: ${validated.reason}`);
    }
    return { scenes: validated.scenes };
  }
}

export async function moderateStoryInput(trackName: string | null): Promise<{ flagged: boolean }> {
  const { openaiApiKey } = getAiEffectsSettings();
  // Only the (optional, user-supplied) track name is free text here — the segment stats are just
  // numbers, nothing for moderation to meaningfully check.
  if (!trackName) return { flagged: false };
  return moderateText(openaiApiKey, trackName);
}

export const openAiStoryProvider = new OpenAiStoryProvider();
