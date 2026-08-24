export interface GeneratedEffect {
  code: string;
  /** Unvalidated — the model's raw `params` array, sanitized by the caller (sanitizeParamSchema.ts). */
  rawParams: unknown;
  /** Unvalidated — the model's raw top-level `palette` suggestion (a built-in palette name, or an
   * array of hex colors), sanitized by the caller (sanitizePalette.ts). Optional in the model's
   * response — undefined when it didn't suggest one. */
  rawPalette: unknown;
}

/** Which key/model/reasoning-effort a given generateEffectCode/refineEffectCode call should use —
 * passed explicitly rather than read from settings internally, since a single provider instance
 * now serves whichever catalog entry (aiEffects/modelCatalog.ts) the admin picked, not one fixed
 * model. `reasoningEffort` is OpenAI-specific (null for every other provider). */
export interface LlmCallOpts {
  apiKey: string;
  model: string;
  reasoningEffort: string | null;
}

/** Swap point for the LLM backend used to generate effect code (OpenAI, Anthropic — see
 * providers/registry.ts's resolveProvider). */
export interface LlmProvider {
  /** `systemPrompt` selects the generation target (AI_EFFECT_SYSTEM_PROMPT vs
   * AI_PROCESSOR_SYSTEM_PROMPT — see routes.ts's `target` handling) — the rest of the pipeline
   * (moderation, validation, sanitization) is identical for both, only the prompt text differs.
   * `imageDataUrl` (a `data:image/...;base64,...` string), when given, is a reference image the
   * model should treat as visual inspiration for the effect — see systemPrompt.ts. */
  generateEffectCode(prompt: string, systemPrompt: string, imageDataUrl: string | undefined, opts: LlmCallOpts): Promise<GeneratedEffect>;
  /** Adjusts `previousCode` per `instruction`, with `originalPrompt` as conversational context
   * for what the effect was supposed to be in the first place. `priorInstructions` (earlier fix
   * requests already reflected in `previousCode`, oldest first) lets the model avoid quietly
   * undoing an earlier ask when satisfying a new, unrelated one — `previousCode` alone shows
   * *what* changed, not *why*, so a later fix has no way to know a prior constraint should still
   * hold unless it's told. `imageDataUrl` is a reference image for this fix request specifically. */
  refineEffectCode(params: { originalPrompt: string; previousCode: string; instruction: string; systemPrompt: string; priorInstructions?: string[]; imageDataUrl?: string } & LlmCallOpts): Promise<GeneratedEffect>;
}
