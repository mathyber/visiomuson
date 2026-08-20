import { createEffectInstance } from '@shared/effects/registry.js';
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
// Matches the bias AddVisualLayerModal.tsx's previewData gives saved/global AI effect cards —
// keep in sync so a freshly-captured thumbnail looks like what the live card used to show before
// AI-sourced cards switched to a static thumbnail (see CLAUDE.md's picker-scaling notes).
const AI_EFFECT_PREVIEW_BIAS = { bassBoost: 1, trebleBoost: 1, speed: 1 };

/**
 * Renders a static JPEG snapshot of a just-generated/saved AI effect, run once at save time (see
 * AiEffectPromptSection.tsx's confirmSave) rather than per-card in the live picker grid — that's
 * the whole point of the switch to static thumbnails. Reuses the same 24-frame sparse warmup
 * PickerCard already runs for particle/CA-based effects (fire, randomshapes, ...) before they
 * look right, since an AI-generated effect could be any of those — a single cold-start frame
 * would often capture a near-blank canvas.
 */
export async function captureAiEffectThumbnail(
  code: string,
  paramSchema: ParamSchema,
  palette: string[],
): Promise<Blob> {
  const inner = createEffectInstance('aicustom');
  const params: Record<string, unknown> = {
    aiSource: code,
    aiParamSchema: paramSchema,
    ...Object.fromEntries(Object.entries(paramSchema).map(([key, def]) => [key, def.default])),
  };
  await inner.warmUp?.(params);

  const canvas = document.createElement('canvas');
  canvas.width = VISUAL_PREVIEW_W;
  canvas.height = VISUAL_PREVIEW_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas_unsupported');

  for (let i = 0; i < WARMUP_FRAME_COUNT; i++) {
    const t = VISUAL_PREVIEW_STATIC_T + i * WARMUP_FRAME_STEP_SEC;
    const rawData = makeVisualPreviewAudioData(t, AI_EFFECT_PREVIEW_BIAS);
    const data = scaleAudioData(rawData, VISUAL_PREVIEW_SENSITIVITY);
    ctx.clearRect(0, 0, VISUAL_PREVIEW_W, VISUAL_PREVIEW_H);
    inner.draw(ctx as unknown as Ctx2D, data, VISUAL_PREVIEW_W, VISUAL_PREVIEW_H, palette, params);
  }
  inner.dispose?.();

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('toBlob_failed'))),
      'image/jpeg',
      THUMBNAIL_JPEG_QUALITY,
    );
  });
}
