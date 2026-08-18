export interface GeneratedEffect {
  code: string;
  /** Unvalidated — the model's raw `params` array, sanitized by the caller (sanitizeParamSchema.ts). */
  rawParams: unknown;
  /** Unvalidated — the model's raw top-level `palette` suggestion (a built-in palette name, or an
   * array of hex colors), sanitized by the caller (sanitizePalette.ts). Optional in the model's
   * response — undefined when it didn't suggest one. */
  rawPalette: unknown;
}

export interface StorylineSegmentInput {
  startSec: number;
  endSec: number;
  /** 0..1, loudness/intensity relative to the rest of the track — lets the plan pace scenes by energy. */
  energy: number;
}

export interface StorylineScene {
  /** Matches the input segment's position (0-based). */
  index: number;
  /** Fed directly into generateEffectCode as that scene's prompt. */
  prompt: string;
}

/** Swap point for the LLM backend used to generate effect code (OpenAI today, others later). */
export interface LlmProvider {
  generateEffectCode(prompt: string): Promise<GeneratedEffect>;
  /** Adjusts `previousCode` per `instruction`, with `originalPrompt` as conversational context
   * for what the effect was supposed to be in the first place. `priorInstructions` (earlier fix
   * requests already reflected in `previousCode`, oldest first) lets the model avoid quietly
   * undoing an earlier ask when satisfying a new, unrelated one — `previousCode` alone shows
   * *what* changed, not *why*, so a later fix has no way to know a prior constraint should still
   * hold unless it's told. */
  refineEffectCode(params: { originalPrompt: string; previousCode: string; instruction: string; priorInstructions?: string[] }): Promise<GeneratedEffect>;
  /** Experimental: turns a whole-track segmentation (see frontend analysis/highlightDetection.ts's
   * segmentFullTrack) into one scene prompt per segment — the planning half of the AI-storyline
   * pipeline, ahead of feeding each scene through generateEffectCode individually. */
  planStoryline(params: { segments: StorylineSegmentInput[]; durationSec: number; mood?: string }): Promise<StorylineScene[]>;
}
