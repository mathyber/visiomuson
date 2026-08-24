import { AiCustomEffect, type FaultKind } from '@shared/effects/aiSandbox/AiCustomEffect.js';
import { AiCustomProcessor } from '@shared/modules/processors/AiCustomProcessor.js';
import type { Ctx2D } from '@shared/canvas.js';
import type { AudioData } from '@shared/audioData.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import { makeVisualPreviewAudioData, DEFAULT_VISUAL_PREVIEW_BIAS } from '../../visualizer/previewFakeAudio.js';
import { getPalette, DEFAULT_PALETTE } from '../../visualizer/palettes.js';

// Real export resolution is whatever the project happens to be configured for, uncapped —
// unlike live preview, which caps its buffer at 1280px (VisualizerEngine.ts). Rather than track
// the project's actual export settings here (which can change after this effect was accepted
// anyway), just always verify at a resolution nothing reasonable would exceed: if a candidate
// holds up at 4K, it holds up at whatever the user's real export is set to, since draw() cost for
// any sane canvas-drawing code only grows with more pixels, never shrinks.
const VERIFY_WIDTH = 3840;
const VERIFY_HEIGHT = 2160;

// Same logic as resolution: whatever a parameter's declared max is, the user can actually drag
// the slider there — so that's the case that has to be verified, not the (usually cheaper)
// default. Verifying only the default is exactly how the real "500 particles" production bug
// slipped through: the default was fine, the max the user could reach was not.
function maxStressValues(schema: ParamSchema): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, def] of Object.entries(schema)) {
    if (def.type === 'number') out[key] = def.max;
    else if (def.type === 'boolean') out[key] = true;
    else out[key] = def.default; // color/select have no "heavier" value to stress
  }
  return out;
}

// The normal synthetic preview audio (makeVisualPreviewAudioData) is deliberately smooth/"nice" —
// good for checking the animation looks right, but it never hits 0 or 1 on anything. A generated
// effect that divides by a spectral value, or sizes a loop from an audio field, can behave fine
// on every plausible "real" audio moment and still blow up on true silence or a full-scale peak —
// exactly the kind of moment offline export will eventually walk through (every frame of the
// whole track) that live preview, which only ever sees whatever the user scrubbed to, might never
// have exercised. Cheap to check, so just always check both extremes.
function makeExtremeAudioData(kind: 'silence' | 'peak'): AudioData {
  const v = kind === 'peak' ? 1 : 0;
  const arr = (n: number) => new Float32Array(n).fill(v);
  return {
    frequencies: arr(128), waveform: arr(256), octaveBands: arr(30), rawOctaveBands: arr(30),
    bass: v, mid: v, treble: v, subBass: v, presence: v, air: v,
    spectralCentroid: v, spectralFlux: v,
    energy: v, energySmoothed: v, deltaTime: 1 / 60,
    onsetStrength: v, kick: v, snare: v, hat: v, transientRate: v,
    pitchHz: kind === 'peak' ? 20000 : 0, pitchClass: kind === 'peak' ? 11 : -1, pitchConfidence: v,
    tonalRatio: v, noiseRatio: v,
    spectralRolloff: v, spectralRolloffHz: kind === 'peak' ? 20000 : 0, spectralFlatness: v,
    spectralSpread: v, spectralSkewness: v, spectralKurtosis: v,
    crestFactor: kind === 'peak' ? 20 : 0, loudnessDb: kind === 'peak' ? 0 : -100,
    dynamicRangeDb: kind === 'peak' ? 40 : 0, energySlope: v, novelty: v,
    crossings: [{ active: kind === 'peak', level: v }],
  };
}

const VERIFY_MAIN_FRAMES = 25;
const VERIFY_EXTREME_FRAMES = 4;
// A throwaway instance run back-to-back under deliberately worst-case load has no excuse for a
// transient failure the way a real on-screen layer competing with other layers/system load does —
// a couple of consecutive bad frames here is already a confident "this doesn't hold up", not
// something to wait out the way real playback's much more generous 120-frame threshold does.
const VERIFY_FAILURE_THRESHOLD = 5;

// The sandbox's internal `data.time` (AiSandboxRunner.elapsedSec) is just a running sum of every
// frame's `data.deltaTime` — never wall-clock time. VERIFY_MAIN_FRAMES + 2*VERIFY_EXTREME_FRAMES
// at deltaTime=1/60 only ever pushes it to ~0.55s, so a candidate gated on e.g.
// `if (data.time > 5) { /* misbehave */ }` sails through every check above and only detonates
// later, during real playback or export. Each entry below is one extra frame whose deltaTime is
// overridden to jump elapsedSec forward by that many seconds in one step, so a handful of frames
// cheaply cover minutes of simulated playback time without actually waiting that long.
//
// IMPORTANT — this pass, and the fault-based `issue` check it feeds, only ever catches a
// *crashing* or *frame-budget-exceeding* payload triggered by a time threshold. It cannot and does
// not catch a payload that just renders something *different* once a threshold passes (a color
// swap, replaced content, etc.) without ever throwing or timing out — there is no oracle here that
// compares rendered output across time, only "did it fault". Confirmed by security audit: a
// candidate whose fillStyle silently flipped past data.time=1 still returns {ok:true} even with
// this pass in place, and a fixed jump ladder can also simply be waited out (a payload gated past
// the last jump) or landed in the gap between two jumps. That whole class of "looks fine during
// review, behaves differently later" is not something a crash-oracle can close — it needs either a
// visual-diff oracle (not implemented) or a human reading the actual source before a /global
// publish (also not implemented — the admin UI currently only shows a live preview). Randomizing
// the jump points at least denies an attacker a fixed, guessable schedule to sit inside the gaps
// of; each verify run picks fresh points from these ranges instead of reusing one static ladder.
const VERIFY_TIME_JUMP_RANGES: readonly [min: number, max: number][] = [
  [1, 3], [4, 8], [10, 20], [25, 40], [50, 80], [100, 220],
];

function pickVerifyTimeJumpSeconds(): number[] {
  return VERIFY_TIME_JUMP_RANGES.map(([min, max]) => min + Math.random() * (max - min));
}

export type VerifyResult = { ok: true } | { ok: false; reason: string; kind: FaultKind };

/**
 * Compiles and runs `code` against the worst case it can plausibly be pushed to — 4K canvas, every
 * declared parameter at its own maximum, and both audio extremes (silence, full-scale peak) on top
 * of a normal animated pass — in an isolated, disposable sandbox instance. Never touches the real
 * per-layer cached effect or `layer.effectParams`, so a candidate can be confirmed to hold up
 * *before* it's ever shown on screen or reaches a real render.
 *
 * The point isn't to guess what the user will actually do — it's that whatever the schema and
 * canvas make *possible*, the user (or a full offline export walking the entire track) can
 * actually reach, so that's what has to be checked, not just the pleasant default case.
 *
 * Yields between frames (real per-frame time can be up to AI_SANDBOX_FRAME_TIMEOUT_MS) so this
 * genuinely runs in the background rather than blocking the main thread/UI for however long the
 * full test takes.
 */
export async function verifyAiEffectCandidate(
  code: string,
  paramSchema: ParamSchema,
  layerId: string,
): Promise<VerifyResult> {
  const canvas = document.createElement('canvas');
  canvas.width = VERIFY_WIDTH;
  canvas.height = VERIFY_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ok: true }; // can't verify in this environment — don't block on that alone

  const effect = new AiCustomEffect(VERIFY_FAILURE_THRESHOLD);
  effect.reseedFromLayerKey(layerId);
  const params = { aiSource: code, aiParamSchema: paramSchema, ...maxStressValues(paramSchema) };
  const palette = getPalette(DEFAULT_PALETTE);

  try {
    await effect.warmUp(params);
    let issue = effect.getRuntimeIssue();

    for (let i = 0; i < VERIFY_MAIN_FRAMES && !issue; i++) {
      const data = makeVisualPreviewAudioData(i / 60, DEFAULT_VISUAL_PREVIEW_BIAS);
      effect.draw(ctx as unknown as Ctx2D, data, VERIFY_WIDTH, VERIFY_HEIGHT, palette, params);
      issue = effect.getRuntimeIssue();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    for (const kind of ['silence', 'peak'] as const) {
      const data = makeExtremeAudioData(kind);
      for (let i = 0; i < VERIFY_EXTREME_FRAMES && !issue; i++) {
        effect.draw(ctx as unknown as Ctx2D, data, VERIFY_WIDTH, VERIFY_HEIGHT, palette, params);
        issue = effect.getRuntimeIssue();
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      if (issue) break;
    }

    for (const jumpSeconds of pickVerifyTimeJumpSeconds()) {
      if (issue) break;
      const data = { ...makeVisualPreviewAudioData(0, DEFAULT_VISUAL_PREVIEW_BIAS), deltaTime: jumpSeconds };
      effect.draw(ctx as unknown as Ctx2D, data, VERIFY_WIDTH, VERIFY_HEIGHT, palette, params);
      issue = effect.getRuntimeIssue();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    return issue ? { ok: false, reason: issue.message, kind: issue.kind } : { ok: true };
  } finally {
    effect.dispose();
  }
}

/** A fixed, non-blank stand-in for `params.input` (the real thing is whatever the layer's own
 * generator/earlier chain steps produced) — good enough to exercise `process()`'s own logic
 * (drawImage of it, compositing on top of it, sizing overlays off its dimensions) without needing
 * a live layer render. Built once per verify call at the same 4K size everything else is stressed
 * at, since generated code is told `params.input`'s pixel size always matches width/height exactly. */
function makeVerifyInputCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = VERIFY_WIDTH;
  canvas.height = VERIFY_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createLinearGradient(0, 0, VERIFY_WIDTH, VERIFY_HEIGHT);
  gradient.addColorStop(0, '#ff2d55');
  gradient.addColorStop(0.5, '#2dd4ff');
  gradient.addColorStop(1, '#111827');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VERIFY_WIDTH, VERIFY_HEIGHT);
  return canvas;
}

/** Same worst-case stress strategy as `verifyAiEffectCandidate`, for the 'aiCustom' processor
 * chain step's `process()` instead of a generator's `draw()` — see that function's doc comment
 * for the full rationale. The one real difference: `process()` always needs a non-null
 * `params.input` to transform, which a real layer render would supply but an isolated verify
 * instance has none of — `makeVerifyInputCanvas()` stands in for it. */
export async function verifyAiProcessorCandidate(
  code: string,
  paramSchema: ParamSchema,
  layerId: string,
): Promise<VerifyResult> {
  const canvas = document.createElement('canvas');
  canvas.width = VERIFY_WIDTH;
  canvas.height = VERIFY_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { ok: true }; // can't verify in this environment — don't block on that alone

  const inputCanvas = makeVerifyInputCanvas();
  const processor = new AiCustomProcessor(VERIFY_FAILURE_THRESHOLD);
  processor.reseedFromLayerKey(layerId);
  const params = { source: code, paramSchema, palette: getPalette(DEFAULT_PALETTE), ...maxStressValues(paramSchema) };

  try {
    await processor.warmUp(params);
    let issue = processor.getRuntimeIssue();

    for (let i = 0; i < VERIFY_MAIN_FRAMES && !issue; i++) {
      const data = makeVisualPreviewAudioData(i / 60, DEFAULT_VISUAL_PREVIEW_BIAS);
      processor.process(inputCanvas, ctx as unknown as Ctx2D, VERIFY_WIDTH, VERIFY_HEIGHT, data, i / 60, params);
      issue = processor.getRuntimeIssue();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    for (const kind of ['silence', 'peak'] as const) {
      const data = makeExtremeAudioData(kind);
      for (let i = 0; i < VERIFY_EXTREME_FRAMES && !issue; i++) {
        processor.process(inputCanvas, ctx as unknown as Ctx2D, VERIFY_WIDTH, VERIFY_HEIGHT, data, i / 60, params);
        issue = processor.getRuntimeIssue();
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
      if (issue) break;
    }

    // See VERIFY_TIME_JUMP_RANGES's doc comment — same sleeper-payload gap applies here, since
    // AiCustomProcessor accumulates elapsedSec from data.deltaTime the same way AiCustomEffect does.
    for (const jumpSeconds of pickVerifyTimeJumpSeconds()) {
      if (issue) break;
      const data = { ...makeVisualPreviewAudioData(0, DEFAULT_VISUAL_PREVIEW_BIAS), deltaTime: jumpSeconds };
      processor.process(inputCanvas, ctx as unknown as Ctx2D, VERIFY_WIDTH, VERIFY_HEIGHT, data, 0, params);
      issue = processor.getRuntimeIssue();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }

    return issue ? { ok: false, reason: issue.message, kind: issue.kind } : { ok: true };
  } finally {
    processor.dispose();
  }
}
