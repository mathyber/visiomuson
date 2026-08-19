import type { StoryScene } from './types.js';

const MAX_MOOD_LENGTH = 60;
const MAX_SECTION_LABEL_LENGTH = 40;
const MAX_NARRATIVE_LENGTH = 300;
const MAX_MOTIF_ID_LENGTH = 40;

export type ValidateStoryResult =
  | { ok: true; scenes: StoryScene[] }
  | { ok: false; reason: string };

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * Validates and normalizes the LLM's raw {scenes: [...]} response against segmentCount input
 * segments — rejects rather than repairs (same posture as aiEffects/validateGeneratedCode.ts),
 * since a malformed story can't be safely patched into something the timeline-assembly step on
 * the frontend could trust.
 */
export function validateStoryScenes(raw: unknown, segmentCount: number, maxEffectPromptLength: number): ValidateStoryResult {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { scenes?: unknown }).scenes)) {
    return { ok: false, reason: 'response did not contain a "scenes" array' };
  }
  const rawScenes = (raw as { scenes: unknown[] }).scenes;
  if (rawScenes.length === 0) {
    return { ok: false, reason: 'scenes array was empty' };
  }

  const scenes: StoryScene[] = [];
  let expectedNextIndex = 0;

  for (let i = 0; i < rawScenes.length; i++) {
    const s = rawScenes[i];
    if (typeof s !== 'object' || s === null) {
      return { ok: false, reason: `scene ${i} was not an object` };
    }
    const entry = s as Record<string, unknown>;

    const segmentIndices = entry.segmentIndices;
    if (!Array.isArray(segmentIndices) || segmentIndices.length === 0 || !segmentIndices.every((n) => Number.isInteger(n))) {
      return { ok: false, reason: `scene ${i} had an invalid segmentIndices array` };
    }
    for (let j = 0; j < segmentIndices.length; j++) {
      if (segmentIndices[j] !== expectedNextIndex) {
        return { ok: false, reason: `scene ${i} did not continue the segment sequence at index ${expectedNextIndex}` };
      }
      expectedNextIndex++;
    }

    if (!isNonEmptyString(entry.mood) || !isNonEmptyString(entry.sectionLabel) || !isNonEmptyString(entry.narrative) || !isNonEmptyString(entry.effectPrompt) || !isNonEmptyString(entry.motifId)) {
      return { ok: false, reason: `scene ${i} was missing a required text field` };
    }

    scenes.push({
      segmentIndices: segmentIndices as number[],
      mood: (entry.mood as string).trim().slice(0, MAX_MOOD_LENGTH),
      sectionLabel: (entry.sectionLabel as string).trim().slice(0, MAX_SECTION_LABEL_LENGTH),
      narrative: (entry.narrative as string).trim().slice(0, MAX_NARRATIVE_LENGTH),
      motifId: (entry.motifId as string).trim().slice(0, MAX_MOTIF_ID_LENGTH),
      effectPrompt: (entry.effectPrompt as string).trim().slice(0, maxEffectPromptLength),
    });
  }

  if (expectedNextIndex !== segmentCount) {
    return { ok: false, reason: `scenes covered ${expectedNextIndex} of ${segmentCount} segments` };
  }

  return { ok: true, scenes };
}
