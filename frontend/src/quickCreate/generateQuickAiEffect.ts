import { api } from '../api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import type { PaletteSpec } from '@shared/effects/registry.js';
import { generateVerifiedAiEffect, reportVerifyOutcome, type GenerateLoopProgress } from '../components/layersSidebar/aiEffectGenerate.js';
import { verifyAiEffectCandidate } from '../components/layersSidebar/aiEffectVerify.js';
import { parseRatio } from '../components/CanvasArea.js';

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

/** Effect code already has to read the real `width`/`height` it's given at runtime and stay
 * responsive to whatever that turns out to be (system prompt's own rule) — this is a separate,
 * additional concern: telling the model in advance what shape it's actually composing FOR, so it
 * doesn't default to a landscape-assuming layout regardless of what the user picked. */
function describeAspectRatio(aspectRatio: string): string | null {
  const parsed = parseRatio(aspectRatio);
  if (!parsed) return null;
  const [w, h] = parsed;
  const orientation = w > h ? 'landscape' : w < h ? 'portrait' : 'square';
  return `The canvas is ${orientation} (aspect ratio ${aspectRatio}) — compose the layout for that shape, not a default landscape assumption.`;
}

/** Exported so QuickCreateTab.tsx can measure the suffix this appends (calling it with wish: '')
 * and reserve that many characters out of the wish textarea's own cap — the backend's prompt
 * length limit applies to this function's full output, not to the user's raw wish text alone. */
export function buildAugmentedPrompt(wish: string, requiredParams: QuickRequiredParam[], aspectRatio?: string): string {
  const extraLines: string[] = [];
  if (aspectRatio) {
    const desc = describeAspectRatio(aspectRatio);
    if (desc) extraLines.push(desc);
  }
  if (requiredParams.length > 0) {
    const paramLines = requiredParams.map((p) => `a \`type: ${p.type}\` param with key "${p.key}" for ${p.purpose}`);
    extraLines.push(`Also add these exact parameters: ${paramLines.join('; ')}.`);
  }
  return extraLines.length === 0 ? wish : `${wish}\n\n${extraLines.join('\n')}`;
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
  aspectRatio?: string,
): Promise<QuickAiEffectResult> {
  const augmentedPrompt = buildAugmentedPrompt(wish, requiredParams, aspectRatio);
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
