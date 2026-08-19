export interface StorySegmentIn {
  index: number;
  startSec: number;
  endSec: number;
  energyAvg: number;
  energyPeak: number;
  onsetDensity: number;
  noveltyEdge: number;
}

export interface StoryScene {
  segmentIndices: number[];
  mood: string;
  sectionLabel: string;
  narrative: string;
  /** Short id for this scene's visual look — matched by exact string equality against earlier
   * scenes (not a scene index), so the model only needs to repeat a short label rather than count
   * array positions correctly across dozens of scenes. First scene with a given motifId is the one
   * whose effectPrompt actually gets generated; later scenes reusing it just carry the same id. */
  motifId: string;
  effectPrompt: string;
}

/** Swap point for the LLM backend used to generate a story (OpenAI today, others later) — mirrors
 * aiEffects/providers/types.ts's LlmProvider. */
export interface StoryLlmProvider {
  generateStory(input: { trackName: string | null; durationSec: number; segments: StorySegmentIn[] }): Promise<{ scenes: StoryScene[] }>;
}
