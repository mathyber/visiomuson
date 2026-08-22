import { AiCustomProcessor } from '@shared/modules/processors/AiCustomProcessor.js';
import { scaleAudioData } from '@shared/renderUtils.js';
import type { Ctx2D } from '@shared/canvas.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import {
  VISUAL_PREVIEW_H,
  VISUAL_PREVIEW_SENSITIVITY,
  VISUAL_PREVIEW_STATIC_T,
  VISUAL_PREVIEW_W,
  makeVisualPreviewAudioData,
} from '../../visualizer/previewFakeAudio.js';

const WARMUP_FRAME_COUNT = 24;
const WARMUP_FRAME_STEP_SEC = 1 / 24;
const THUMBNAIL_JPEG_QUALITY = 0.85;
// Same bias captureAiEffectThumbnail.ts uses — kept in sync for visual consistency between the
// two AI-library pickers' thumbnails.
const AI_PROCESSOR_PREVIEW_BIAS = { bassBoost: 1, trebleBoost: 1, speed: 1 };

/**
 * A processor's `process()` transforms an existing `input` image (unlike an effect's `draw()`,
 * which draws from nothing) — there's no real "before" frame to reuse outside a live project, so
 * this synthesizes one fixed sample scene once per capture (a gradient + a couple of shapes)
 * instead of shipping a bundled image asset. Exported for reuse as
 * `AddProcessorLibraryModal.tsx`'s `BuiltinPreviewRenderer` input — a built-in kind's picker card
 * renders live rather than from a captured thumbnail, and needs the same sample "before" image.
 */
export function buildSampleInputCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = VISUAL_PREVIEW_W;
  canvas.height = VISUAL_PREVIEW_H;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, VISUAL_PREVIEW_W, VISUAL_PREVIEW_H);
  gradient.addColorStop(0, '#1e293b');
  gradient.addColorStop(1, '#7c3aed');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VISUAL_PREVIEW_W, VISUAL_PREVIEW_H);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(VISUAL_PREVIEW_W * 0.35, VISUAL_PREVIEW_H * 0.5, Math.min(VISUAL_PREVIEW_W, VISUAL_PREVIEW_H) * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(VISUAL_PREVIEW_W * 0.55, VISUAL_PREVIEW_H * 0.25, VISUAL_PREVIEW_W * 0.3, VISUAL_PREVIEW_H * 0.5);
  return canvas;
}

/**
 * Renders a static JPEG snapshot of a just-generated/saved AI processor, run once at save time
 * (see AiProcessorPromptSection.tsx's confirmSave) — processor-step counterpart of
 * captureAiEffectThumbnail.ts. No palette is passed in (processors have no palette suggestion
 * concept — see ProcessorChainFields's doc comment), so the sandbox sees an empty palette array,
 * same as any layer with no palette of its own.
 */
export async function captureAiProcessorThumbnail(
  code: string,
  paramSchema: ParamSchema,
  font: string | undefined,
): Promise<Blob> {
  const instance = new AiCustomProcessor();
  const params: Record<string, unknown> = {
    source: code,
    paramSchema,
    font,
    palette: [],
    crossingSources: [],
    ...Object.fromEntries(Object.entries(paramSchema).map(([key, def]) => [key, def.default])),
  };
  await instance.warmUp(params);

  const inputCanvas = buildSampleInputCanvas();
  const canvas = document.createElement('canvas');
  canvas.width = VISUAL_PREVIEW_W;
  canvas.height = VISUAL_PREVIEW_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unsupported');

  for (let i = 0; i < WARMUP_FRAME_COUNT; i++) {
    const t = VISUAL_PREVIEW_STATIC_T + i * WARMUP_FRAME_STEP_SEC;
    const rawData = makeVisualPreviewAudioData(t, AI_PROCESSOR_PREVIEW_BIAS);
    const data = scaleAudioData(rawData, VISUAL_PREVIEW_SENSITIVITY);
    ctx.clearRect(0, 0, VISUAL_PREVIEW_W, VISUAL_PREVIEW_H);
    instance.process(inputCanvas, ctx as unknown as Ctx2D, VISUAL_PREVIEW_W, VISUAL_PREVIEW_H, data, t, params);
  }
  instance.dispose();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob_failed'))),
      'image/jpeg',
      THUMBNAIL_JPEG_QUALITY,
    );
  });
}
