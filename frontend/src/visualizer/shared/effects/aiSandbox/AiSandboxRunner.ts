import {
  Scope,
  shouldInterruptAfterDeadline,
  type QuickJSContext,
  type QuickJSHandle,
  type QuickJSRuntime,
} from 'quickjs-emscripten-core';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import type { ParamSchema } from '../definitions.js';
import { getQuickJSModule, resetQuickJSModule } from './quickjsModule.js';
import { buildHostCtxBridge, type HostCtxBridge } from './hostCtxBridge.js';
import { buildHostAudioBridge, type HostAudioBridge } from './hostAudioBridge.js';
import { installSeededRandom } from './randomSeed.js';
import { AI_SANDBOX_COMPILE_TIMEOUT_MS, AI_SANDBOX_FRAME_TIMEOUT_MS, AI_SANDBOX_MEMORY_LIMIT_BYTES } from './limits.js';

type SandboxState = 'compiling' | 'ready' | 'faulted';

/** See AiCustomEffect.ts's original doc comment on FaultKind — unchanged meaning here, just moved
 * up a level since both `draw`-style and `process`-style sandboxes report it the same way. */
export type FaultKind = 'compile' | 'runtime';

export interface RuntimeIssue {
  message: string;
  kind: FaultKind;
}

export type EffectParams = Record<string, unknown>;

// Each failing frame can legitimately cost up to AI_SANDBOX_FRAME_TIMEOUT_MS (200ms) before the
// QuickJS interrupt deadline catches it — the interrupt only fires between bytecode instructions,
// so it can't preempt a single expensive host-canvas call (see hostCtxBridge.ts), only bound how
// long a *sequence* of them runs. At the old threshold of 120, a pathological effect could burn
// ~120 * 200ms ≈ 24s of near-total main-thread/worker time before self-disabling — confirmed by
// security audit (measured 201-205ms/frame under sustained worst-case load). 15 keeps the same
// self-disabling safety net but caps that window to ~3s, which is enough real time for a
// legitimately-glitchy-but-working effect to recover (the counter resets on any successful frame)
// without leaving a malicious or badly-generated one free to jank the tab for anywhere near as long.
const MAX_CONSECUTIVE_FRAME_FAILURES = 15;

/**
 * Shared QuickJS-WASM sandbox lifecycle (compile/dispose/fault-tracking/circuit-breaker) behind
 * both `AiCustomEffect` (generator, entry point `draw(ctx, data, width, height, palette, params)`)
 * and `AiCustomProcessor` (processor, entry point `process(ctx, data, width, height, palette,
 * params)`, `params.input` always the layer's own buffer). The two entry points share the exact
 * same call signature and sandbox surface (`hostCtxBridge.ts`/`hostAudioBridge.ts`) — only the
 * function name checked at compile time, and which extra reserved `params` keys are exposed as
 * image handles, differ. Extracted from what used to be `AiCustomEffect`'s own private state so
 * neither subclass duplicates this ~250 lines of subtle lifecycle logic (dispose-safety,
 * generation counters guarding against a stale compile finishing late, the consecutive-failure
 * circuit breaker) — see CLAUDE.md's reuse-over-duplicate guidance.
 *
 * Subclasses call `ensureCompiled(source)` once per frame, then (if `isReady`) build their own
 * frame arguments and call `runEntryFrame(argHandles)`.
 */
export abstract class AiSandboxRunner {
  /** 'draw' for AiCustomEffect, 'process' for AiCustomProcessor — the only entry-point-name
   * difference between the two, checked both at compile time (wrapper eval) and via
   * validateGeneratedCode.ts server-side. */
  protected abstract readonly entryPointName: 'draw' | 'process';
  /** Log-line prefix so console warnings are distinguishable between the two subclasses. */
  protected abstract readonly logPrefix: string;
  /** Extra reserved `params` keys exposed as self-referential image handles beyond whatever the
   * schema declares (`type: 'image'`) — empty for AiCustomEffect, `['input']` for
   * AiCustomProcessor (the layer's own already-rendered buffer, always present, never picked by
   * the user). Same mechanism as a declared `type: 'image'` param (see buildParamsHandle below),
   * just not schema-driven. */
  protected readonly reservedImageKeys: readonly string[] = [];
  /** `params.<schemaKey>` holds the compiled schema description (effect: `aiParamSchema`,
   * processor: `paramSchema` — see each subclass). */
  protected abstract readonly schemaParamKey: string;
  /** `params.<fontKey>` (always present, defaults to DEFAULT_AI_FONT) holds the resolved font
   * family string exposed to generated code as `params.font`. */
  protected abstract readonly fontParamKey: string;

  constructor(protected readonly maxConsecutiveFrameFailures: number = MAX_CONSECUTIVE_FRAME_FAILURES) {}

  private state: SandboxState = 'compiling';
  private lastSeenSource: string | null = null;
  private faultReason: string | null = null;
  private faultKind: FaultKind | null = null;
  private compileGeneration = 0;
  private consecutiveFrameFailures = 0;
  /** Seconds since the current source became active — exposed to generated code as `data.time`.
   * Accumulated from `AudioData.deltaTime`, never wall-clock time. Reset on every new compile. */
  protected elapsedSec = 0;
  private seedKey = '';
  private compilePromise: Promise<void> | null = null;

  private runtime: QuickJSRuntime | null = null;
  private context: QuickJSContext | null = null;
  private entryFnHandle: QuickJSHandle | null = null;
  private ctxBridge: HostCtxBridge | null = null;
  private audioBridge: HostAudioBridge | null = null;
  /** Decoded `type: 'image'` param values, keyed by param key — survives recompiles. */
  private imageCache = new Map<string, { url: string; bitmap: ImageBitmap }>();

  protected get isReady(): boolean {
    return this.state === 'ready';
  }

  getRuntimeIssue(): RuntimeIssue | null {
    return this.faultReason && this.faultKind ? { message: this.faultReason, kind: this.faultKind } : null;
  }

  reseedFromLayerKey(layerKey: string): void {
    this.seedKey = layerKey;
  }

  /** Triggers a (re)compile if `source` changed since the last call — cheap to call every frame. */
  protected ensureCompiled(source: string | undefined): void {
    if (source && source !== this.lastSeenSource) {
      this.lastSeenSource = source;
      this.compilePromise = this.beginCompile(source);
    }
  }

  /** Awaits the in-flight (or most recently settled) compile for `source` — see BaseEffect.warmUp's
   * doc comment for why offline export needs this instead of draw()'s fire-and-forget trigger. */
  protected async awaitCompiled(source: string | undefined): Promise<void> {
    this.ensureCompiled(source);
    await this.compilePromise;
  }

  /**
   * Decodes any `type: 'image'` param whose value (a data URL) has changed since last checked, and
   * registers the result with the live ctxBridge. Per-key url comparison means an unchanged image
   * is never re-decoded. Cheap to call every frame; also awaited once from warmUp-style callers.
   */
  protected async syncImages(params: EffectParams): Promise<void> {
    const schema = params[this.schemaParamKey];
    if (typeof schema !== 'object' || schema === null) return;

    const tasks: Promise<void>[] = [];
    for (const [key, def] of Object.entries(schema as ParamSchema)) {
      if (def.type !== 'image') continue;
      const url = typeof params[key] === 'string' ? (params[key] as string) : '';
      const cached = this.imageCache.get(key);
      if (cached?.url === url) continue;
      if (!url) {
        this.imageCache.delete(key);
        continue;
      }
      tasks.push(
        loadImageBitmap(url)
          .then((bitmap) => {
            this.imageCache.set(key, { url, bitmap });
            this.ctxBridge?.setImage(key, bitmap);
          })
          .catch((err) => {
            console.warn(`[${this.logPrefix}] failed to decode image param "${key}": ${errorMessage(err)}`);
          }),
      );
    }
    if (tasks.length) await Promise.all(tasks);
  }

  /** Registers a non-schema reserved image handle (e.g. the processor's `input` buffer) for this
   * frame — a thin proxy to the live ctxBridge, safe to call every frame. */
  protected setReservedImage(key: string, img: CanvasImageSource): void {
    this.ctxBridge?.setImage(key, img);
  }

  dispose(): void {
    try {
      if (this.entryFnHandle?.alive) this.entryFnHandle.dispose();
      this.audioBridge?.dispose();
      this.ctxBridge?.dispose();
      if (this.context?.alive) this.context.dispose();
      if (this.runtime?.alive) this.runtime.dispose();
    } catch (err) {
      // A native QuickJS assertion can abort mid-cleanup — must never propagate, and the shared
      // Emscripten module is typically left unusable afterward, so reset the module cache too.
      console.warn(`[${this.logPrefix}] dispose() hit a native error, resetting the shared sandbox module: ${errorMessage(err)}`);
      resetQuickJSModule();
    } finally {
      this.entryFnHandle = null;
      this.audioBridge = null;
      this.ctxBridge = null;
      this.context = null;
      this.runtime = null;
    }
  }

  /**
   * Runs one frame of the compiled entry point, wrapped in the shared interrupt-deadline/circuit-
   * breaker logic. `buildArgs(scope)` must return the entry point's argument handles in order —
   * IMPORTANT: only handles freshly created for this call (width/height/palette/params) should be
   * wrapped in `scope.manage(...)` by the callback itself; the persistent `liveCtxHandle`/
   * `liveDataHandle` (reused every frame, disposed only in `dispose()`) must be passed through
   * unmanaged, exactly like the original single-subclass version did — scope-managing them here
   * would dispose them after the very first frame and break every frame after.
   */
  protected runEntryFrame(buildArgs: (scope: Scope) => QuickJSHandle[]): void {
    const context = this.context!;
    const runtime = this.runtime!;
    const deadline = Date.now() + AI_SANDBOX_FRAME_TIMEOUT_MS;
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));

    try {
      Scope.withScope((scope) => {
        const argHandles = buildArgs(scope);
        const resultHandle = scope.manage(
          context.unwrapResult(context.callFunction(this.entryFnHandle!, context.undefined, argHandles)),
        );
        void resultHandle;
      });
      this.consecutiveFrameFailures = 0;
    } catch (err) {
      this.consecutiveFrameFailures += 1;
      const err2 = Date.now() >= deadline
        ? new Error(
          `${this.entryPointName}() exceeded its ${AI_SANDBOX_FRAME_TIMEOUT_MS}ms per-frame budget — too many drawing calls for one frame (each ctx method call has real overhead in this sandbox). Simplify: fewer items and/or fewer steps per item.`,
        )
        : err;
      if (this.consecutiveFrameFailures >= this.maxConsecutiveFrameFailures) {
        console.warn(
          `[${this.logPrefix}] ${this.entryPointName}() failed ${this.maxConsecutiveFrameFailures} frames in a row — disabling until regenerated. Last error: ${errorMessage(err2)}`,
        );
        this.fault(err2, 'runtime');
      } else if (this.consecutiveFrameFailures === 1) {
        console.warn(`[${this.logPrefix}] ${this.entryPointName}() failed on one frame (will retry next frame): ${errorMessage(err2)}`);
      }
      // Below the threshold: skip this frame only, stay 'ready', try again next frame.
    }
  }

  /**
   * Builds the shared `params` handle argument: schema-declared params coerced per type, plus the
   * always-present `params.font` and any `reservedImageKeys` (self-referential string handles the
   * host bridge resolves against images it registered itself via `setReservedImage`/`syncImages`).
   */
  protected buildParamsHandle(context: QuickJSContext, params: EffectParams): QuickJSHandle {
    const obj = context.newObject();

    const font = typeof params[this.fontParamKey] === 'string' && params[this.fontParamKey]
      ? (params[this.fontParamKey] as string)
      : DEFAULT_AI_FONT;
    const fontHandle = context.newString(font);
    context.setProp(obj, 'font', fontHandle);
    if (fontHandle.alive) fontHandle.dispose();

    for (const key of this.reservedImageKeys) {
      const handle = context.newString(key);
      context.setProp(obj, key, handle);
      if (handle.alive) handle.dispose();
    }

    const schema = params[this.schemaParamKey];
    if (typeof schema !== 'object' || schema === null) return obj;

    for (const [key, def] of Object.entries(schema as ParamSchema)) {
      const raw = params[key];
      let handle: QuickJSHandle;
      if (def.type === 'number') {
        const n = typeof raw === 'number' && Number.isFinite(raw) ? raw : def.default;
        handle = context.newNumber(n);
      } else if (def.type === 'boolean') {
        handle = (typeof raw === 'boolean' ? raw : def.default) ? context.true : context.false;
      } else if (def.type === 'color' || def.type === 'text') {
        handle = context.newString(typeof raw === 'string' ? raw : def.default);
      } else if (def.type === 'image') {
        handle = context.newString(key);
        const cachedImage = this.imageCacheGet(key);
        const widthHandle = context.newNumber(cachedImage?.bitmap.width ?? 0);
        context.setProp(obj, `${key}Width`, widthHandle);
        if (widthHandle.alive) widthHandle.dispose();
        const heightHandle = context.newNumber(cachedImage?.bitmap.height ?? 0);
        context.setProp(obj, `${key}Height`, heightHandle);
        if (heightHandle.alive) heightHandle.dispose();
      } else {
        continue; // 'select' — not offered to the model for v1, ignore if present in stale data
      }
      context.setProp(obj, key, handle);
      if (handle.alive) handle.dispose();
    }
    return obj;
  }

  private imageCacheGet(key: string) {
    return this.imageCache.get(key);
  }

  protected get liveCtxHandle(): QuickJSHandle {
    return this.ctxBridge!.ctxHandle;
  }

  protected get liveDataHandle(): QuickJSHandle {
    return this.audioBridge!.dataHandle;
  }

  protected get liveContext(): QuickJSContext {
    return this.context!;
  }

  protected setLiveCtx(ctx: Ctx2D): void {
    this.ctxBridge!.setLiveCtx(ctx);
  }

  protected updateAudioFrame(data: AudioData, crossing: { active: boolean; level: number }): void {
    this.audioBridge!.updateFrame(data, this.elapsedSec, crossing);
  }

  private async beginCompile(source: string): Promise<void> {
    const generation = ++this.compileGeneration;
    this.dispose();
    this.state = 'compiling';

    try {
      const mod = await getQuickJSModule();
      if (generation !== this.compileGeneration) return;

      const runtime = mod.newRuntime();
      runtime.setMemoryLimit(AI_SANDBOX_MEMORY_LIMIT_BYTES);
      runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + AI_SANDBOX_COMPILE_TIMEOUT_MS));

      const context = runtime.newContext();
      installSeededRandom(context, this.seedKey);
      const entryFnHandle = context.unwrapResult(
        context.evalCode(
          `${source}\n;(typeof ${this.entryPointName} === 'function' ? ${this.entryPointName} : (() => { throw new Error('${this.entryPointName}() not defined'); })())`,
        ),
      );
      const ctxBridge = buildHostCtxBridge(context);
      const audioBridge = buildHostAudioBridge(context, source);
      for (const [key, { bitmap }] of this.imageCache) ctxBridge.setImage(key, bitmap);

      this.runtime = runtime;
      this.context = context;
      this.entryFnHandle = entryFnHandle;
      this.ctxBridge = ctxBridge;
      this.audioBridge = audioBridge;
      this.faultReason = null;
      this.faultKind = null;
      this.consecutiveFrameFailures = 0;
      this.elapsedSec = 0;
      this.state = 'ready';
    } catch (err) {
      if (generation !== this.compileGeneration) return;
      console.warn(`[${this.logPrefix}] compile failed: ${errorMessage(err)}`);
      this.fault(err, 'compile');
    }
  }

  private fault(err: unknown, kind: FaultKind): void {
    this.faultReason = errorMessage(err);
    this.faultKind = kind;
    this.dispose();
    this.state = 'faulted';
  }
}

/** Builds a fresh per-frame `palette` array handle — shared by AiCustomEffect (draw) and
 * AiCustomProcessor (process), whose entry points take the same argument shape. Caller is
 * responsible for `scope.manage(...)`-ing the result, same as any other per-frame handle. */
export function buildPaletteHandle(context: QuickJSContext, palette: readonly string[]): QuickJSHandle {
  const paletteHandle = context.newArray();
  palette.forEach((color, i) => {
    const colorHandle = context.newString(color);
    context.setProp(paletteHandle, i, colorHandle);
    if (colorHandle.alive) colorHandle.dispose();
  });
  return paletteHandle;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** `fetch` + `createImageBitmap` both exist in a Worker as well as the main thread — see
 * AiCustomEffect's original doc comment (CLAUDE.md's "image is the one generator whose asset
 * loading/caching genuinely differs per engine" note doesn't apply here). `url` is always a
 * client-side data: URL for v1. */
async function loadImageBitmap(url: string): Promise<ImageBitmap> {
  const blob = await (await fetch(url)).blob();
  return createImageBitmap(blob);
}

// Matches TextLayerEditor/TextStyleControls' own default.
const DEFAULT_AI_FONT = 'Roboto';
