/** Swap point for the LLM backend used to generate effect code (OpenAI today, others later). */
export interface LlmProvider {
  generateEffectCode(prompt: string): Promise<string>;
}
