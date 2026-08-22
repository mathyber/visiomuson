import { ProcessorModule, type ResolvedModuleParams } from '../types.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import { resolveCrossings } from '../../renderUtils.js';
import { AiSandboxRunner, buildPaletteHandle } from '../../effects/aiSandbox/AiSandboxRunner.js';

/**
 * Runs an LLM-generated `process()` function inside the same QuickJS sandbox as `AiCustomEffect`
 * (see `AiSandboxRunner` for the shared compile/dispose/fault-tracking lifecycle) — the reserved
 * `kind: 'aiCustom'` under the repeatable `'plugin'` processor slot (see `PluginProcessorInstance`
 * in `../types.js`), alongside real hand-written kinds from `builtinRegistry.ts`. Unlike a
 * generator, this always receives the layer's own already-rendered buffer as `input`; the
 * generated code is expected to composite on top of/distort it (see `AI_PROCESSOR_SYSTEM_PROMPT`),
 * not draw an unrelated scene.
 *
 * Stateful (unlike the 7 fixed processor types in `processors/index.ts`, which are stateless
 * singletons) — one compiled sandbox instance per plugin instance, resolved via
 * `resolvePluginProcessor.ts`'s `resolvePluginProcessorInstance`, built on the same generic
 * `stateCache.ts` mechanism `AiCustomEffect` gets from `perLayerStatefulEffects.ts`.
 */
export class AiCustomProcessor extends AiSandboxRunner implements ProcessorModule {
  readonly name = 'aiCustom';
  protected readonly entryPointName = 'process' as const;
  protected readonly logPrefix = 'AiCustomProcessor';
  protected readonly schemaParamKey = 'paramSchema';
  protected readonly fontParamKey = 'font';
  protected readonly reservedImageKeys = ['input'] as const;

  process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    timeSec: number,
    params: ResolvedModuleParams = {},
  ): void {
    const source = typeof params.source === 'string' ? params.source : undefined;
    this.ensureCompiled(source);
    void this.syncImages(params);
    this.setReservedImage('input', input);

    if (!this.isReady) {
      // Not compiled yet (or faulted) — pass the buffer through unchanged, same "a no-op
      // processor just draws input into output unchanged" contract every processor honors
      // (ProcessorModule's own doc comment) rather than leaving `output` blank.
      output.drawImage(input, 0, 0, width, height);
      return;
    }

    if (data) this.elapsedSec += data.deltaTime;
    this.runFrame(output, data, width, height, timeSec, params);
  }

  /** Compiles `params.source` and waits for it to finish — same rationale as
   * `AiCustomEffect.warmUp`: local export needs every AI-generated step ready before the first
   * real output frame, not fire-and-forget. */
  async warmUp(params: ResolvedModuleParams = {}): Promise<void> {
    const source = typeof params.source === 'string' ? params.source : undefined;
    if (!source) return;
    await this.awaitCompiled(source);
    await this.syncImages(params);
  }

  private runFrame(output: Ctx2D, data: AudioData | null, width: number, height: number, _timeSec: number, params: ResolvedModuleParams): void {
    // Same "Crossing Sources" resolution every draw-side effect honors — a processor step
    // reacting to "the beat" should mean the same thing here as it does everywhere else.
    const crossing = data ? resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []) : { active: false, level: 0 };
    this.setLiveCtx(output);
    // `data` can legitimately be null for a processor call (ProcessorModule's own signature) —
    // when it is, the sandbox simply keeps whatever audio snapshot it last saw (or none yet)
    // rather than being fed synthetic zeros; a real per-layer render always has real data.
    if (data) this.updateAudioFrame(data, crossing);

    const context = this.liveContext;
    const palette = Array.isArray(params.palette) ? (params.palette as string[]) : [];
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
