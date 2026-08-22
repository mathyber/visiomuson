import { BaseEffect, type EffectParams } from '../BaseEffect.js';
import type { EffectDefinition } from '../definitions.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import { resolveCrossings } from '../../renderUtils.js';
import { AiSandboxRunner, buildPaletteHandle, type FaultKind, type RuntimeIssue } from './AiSandboxRunner.js';

export type { FaultKind, RuntimeIssue };

/**
 * Runs an LLM-generated `draw()` function inside a QuickJS-WASM interpreter — no `fetch`/DOM/
 * `import`/etc exist as VM globals there, so generated code has no capability beyond the handful
 * of drawing/audio-data functions this class hands it via hostCtxBridge/hostAudioBridge. See
 * CLAUDE.md and the AI-generated custom effects plan for the full design rationale.
 *
 * Sandbox lifecycle (compile/dispose/fault-tracking/circuit-breaker) lives in `AiSandboxRunner`,
 * shared with `AiCustomProcessor` — this class only supplies the `draw`-specific entry point
 * signature and reserved param keys (`aiSource`/`aiParamSchema`/`aiFont`).
 *
 * Source arrives via `params.aiSource` (not the constructor — `createEffectInstance` only calls
 * a zero-arg constructor, so the optional `maxConsecutiveFrameFailures` defaults for every *real*
 * layer instance) and is recompiled whenever it changes; an unchanged, *repeatedly* failing source
 * stops being retried (see `AiSandboxRunner`'s circuit breaker), but a single bad frame does not
 * kill the effect for the rest of playback/export.
 */
export class AiCustomEffect extends AiSandboxRunner implements BaseEffect {
  readonly name = 'AI Custom Effect';
  protected readonly entryPointName = 'draw' as const;
  protected readonly logPrefix = 'AiCustomEffect';
  protected readonly schemaParamKey = 'aiParamSchema';
  protected readonly fontParamKey = 'aiFont';

  // BaseEffect's own concrete no-op defaults for these — restated here since `implements
  // BaseEffect` (needed so `extends AiSandboxRunner` stays the one real base class) only checks
  // the shape, it doesn't inherit BaseEffect's method bodies the way `extends BaseEffect` did.
  tick(): void {}
  getState(): null { return null; }
  setState(): void {}

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const source = typeof params.aiSource === 'string' ? params.aiSource : undefined;
    this.ensureCompiled(source);

    // Fire-and-forget: a newly-picked image (no source change) still needs to reach the sandbox.
    // Cheap to call every frame — it only actually does anything once per distinct image value.
    void this.syncImages(params);

    if (!this.isReady) return;

    this.elapsedSec += data.deltaTime;
    // runFrame's own runEntryFrame call already handles/logs QuickJS errors and drives the
    // circuit breaker internally — nothing left to catch out here.
    this.runFrame(ctx, data, width, height, palette, params);
  }

  /**
   * Compiles `params.aiSource` and waits for it to finish (success or failure) instead of the
   * fire-and-forget trigger `draw()` uses — see `BaseEffect.warmUp`'s doc comment for why local
   * export needs this. No-op if there's nothing to compile or the current source is already
   * ready/being compiled.
   */
  async warmUp(params: EffectParams = {}): Promise<void> {
    const source = typeof params.aiSource === 'string' ? params.aiSource : undefined;
    if (!source) return;
    await this.awaitCompiled(source);
    await this.syncImages(params);
  }

  private runFrame(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams): void {
    // Every other effect resolves this the same way (`resolveCrossings(data, params.crossingSources)`)
    // — the layer's "Crossing Sources" picker (shared by all effect types) is meaningless for this
    // effect unless we honor it too, same as everything else does.
    const crossing = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);
    this.setLiveCtx(ctx);
    this.updateAudioFrame(data, crossing);

    const context = this.liveContext;
    this.runEntryFrame((scope) => [
      this.liveCtxHandle,
      this.liveDataHandle,
      scope.manage(context.newNumber(width)),
      scope.manage(context.newNumber(height)),
      scope.manage(buildPaletteHandle(context, palette)),
      scope.manage(this.buildParamsHandle(context, params)),
    ]);
  }
}

export const aiCustomEffectDefinition = {
  ctor: AiCustomEffect,
  icon: '✨',
  label: { en: 'AI Custom Effect', ru: 'ИИ-эффект' },
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  stateful: true,
  // The generic spectrum-common pipeline (floorCut/power/amplitude shaping of octaveBands, plus
  // its settings panel — EffectSpectrumCommonSection) already runs unconditionally in both render
  // engines; without usesSpectrum it's just never given real settings, so it silently no-ops.
  // Every other spectrum-consuming effect assumes shaped bands, not raw ones — same here.
  usesSpectrum: true,
  spectrumCommonDefaults: { floorCut: 0.4, power: 1.8, amplitude: 1.0 },
} satisfies EffectDefinition;
