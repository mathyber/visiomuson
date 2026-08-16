export interface GeneratedEffect {
  code: string;
  /** Unvalidated — the model's raw `params` array, sanitized by the caller (sanitizeParamSchema.ts). */
  rawParams: unknown;
}

/** Swap point for the LLM backend used to generate effect code (OpenAI today, others later). */
export interface LlmProvider {
  generateEffectCode(prompt: string): Promise<GeneratedEffect>;
  /** Adjusts `previousCode` per `instruction`, with `originalPrompt` as conversational context
   * for what the effect was supposed to be in the first place. */
  refineEffectCode(params: { originalPrompt: string; previousCode: string; instruction: string }): Promise<GeneratedEffect>;
}
