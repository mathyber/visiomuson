import { api } from '../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import type { PaletteSpec } from '@shared/effects/registry.js';
import { generateVerifiedAiEffect, reportVerifyOutcome, type GenerateLoopProgress } from '../components/layersSidebar/aiEffectGenerate.js';
import { verifyAiEffectCandidate } from '../components/layersSidebar/aiEffectVerify.js';

/** A field the Quick Create form collected up front (cover image / artist name / track name) that
 * the generated effect must expose as its own param, under a fixed key, so the caller can
 * deterministically set its value afterward without guessing what the model named things. */
export interface QuickRequiredParam {
  key: string;
  type: 'image' | 'text';
  /** Plain-English description of what this param is for — used both in the generation prompt and
   * in the corrective instruction below. */
  purpose: string;
}

export interface QuickAiEffectResult {
  code: string;
  paramSchema: ParamSchema;
  palette?: PaletteSpec;
  creditsRemaining: number | null;
}

function buildAugmentedPrompt(wish: string, requiredParams: QuickRequiredParam[]): string {
  if (requiredParams.length === 0) return wish;
  const lines = requiredParams.map((p) => `a \`type: ${p.type}\` param with key "${p.key}" for ${p.purpose}`);
  return `${wish}\n\nAlso add these exact parameters: ${lines.join('; ')}.`;
}

function missingRequiredParams(schema: ParamSchema, requiredParams: QuickRequiredParam[]): QuickRequiredParam[] {
  return requiredParams.filter((p) => schema[p.key]?.type !== p.type);
}

/**
 * Quick Create's generation step: wraps the ordinary generate→verify→fix loop
 * (`generateVerifiedAiEffect`, unchanged) with one extra concern — making sure the result actually
 * declares the params the form's structured fields (cover image, artist/track name) need to land
 * on. The model is told the exact keys to use up front; if it forgets one anyway, this issues
 * exactly one corrective `/refine` call and accepts whatever comes back either way (best-effort,
 * v1 scope — see CLAUDE.md-adjacent pages/app/QuickCreateTab.tsx for how the result is used
 * afterward).
 */
export async function generateQuickAiEffect(
  wish: string,
  seedKey: string,
  requiredParams: QuickRequiredParam[],
  onProgress?: (p: GenerateLoopProgress) => void,
  styleImageDataUrl?: string,
  modelId?: string,
): Promise<QuickAiEffectResult> {
  const augmentedPrompt = buildAugmentedPrompt(wish, requiredParams);
  const result = await generateVerifiedAiEffect(augmentedPrompt, seedKey, onProgress, styleImageDataUrl, 'effect', modelId);

  const missing = missingRequiredParams(result.paramSchema, requiredParams);
  if (missing.length === 0) return result;

  try {
    const instruction = `Add ${missing.map((p) => `a parameter with key "${p.key}", type ${p.type}, for ${p.purpose}`).join('; ')} — keep everything else (visuals, other parameters) unchanged.`;
    const refined = await api.aiEffects.refine(
      { originalPrompt: augmentedPrompt, previousCode: result.code, instruction, imageDataUrl: styleImageDataUrl, modelId },
      crypto.randomUUID(),
      1,
      'effect',
    );
    const verified = await verifyAiEffectCandidate(refined.code, refined.paramSchema, seedKey);
    reportVerifyOutcome(refined.id, verified);
    if (verified.ok) {
      return { code: refined.code, paramSchema: refined.paramSchema, palette: refined.palette ?? result.palette, creditsRemaining: refined.creditsRemaining };
    }
  } catch {
    // Best-effort corrective pass — fall through and return the original (still-usable) result.
  }
  return result;
}
