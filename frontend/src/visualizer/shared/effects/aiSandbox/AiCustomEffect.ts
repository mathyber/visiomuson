import {
  Scope,
  shouldInterruptAfterDeadline,
  type QuickJSContext,
  type QuickJSHandle,
  type QuickJSRuntime,
} from 'quickjs-emscripten-core';
import { BaseEffect, type EffectParams } from '../BaseEffect.js';
import type { EffectDefinition, ParamSchema } from '../definitions.js';
import type { Ctx2D } from '../../canvas.js';
import type { AudioData } from '../../audioData.js';
import { resolveCrossings } from '../../renderUtils.js';
import { getQuickJSModule, resetQuickJSModule } from './quickjsModule.js';
import { buildHostCtxBridge, type HostCtxBridge } from './hostCtxBridge.js';
import { buildHostAudioBridge, type HostAudioBridge } from './hostAudioBridge.js';
import { installSeededRandom } from './randomSeed.js';
import { AI_SANDBOX_COMPILE_TIMEOUT_MS, AI_SANDBOX_FRAME_TIMEOUT_MS, AI_SANDBOX_MEMORY_LIMIT_BYTES } from './limits.js';

type SandboxState = 'compiling' | 'ready' | 'faulted';

/** 'compile' = the source itself never ran (bad syntax, threw evaluating the top level, "draw()
 * not defined") — the code is fundamentally broken, not worth iterating on. 'runtime' = it DID
 * compile and presumably drew successfully before failing (a timeout from being too complex, an
 * error thrown mid-draw) — the underlying idea works, it just needs adjusting. Read by
 * AiEffectPromptSection.tsx to decide "regenerate from scratch" vs "ask for a targeted fix". */
export type FaultKind = 'compile' | 'runtime';

export interface RuntimeIssue {
  message: string;
  kind: FaultKind;
}

// A single interrupted/erroring draw() call (e.g. a QuickJS interrupt firing under CPU
// contention from other layers drawing in the same synchronous turn — much more likely during
// offline export, which runs many more draw() calls per real second than live preview) is not
// proof the generated effect is broken. Only treat it as permanently dead after this many
// *consecutive* frame failures — a real circuit breaker, not a hair-trigger on the first hiccup.
// 120 frames ≈ 2s at 60fps — generous on purpose: a single failed attempt costs at most
// AI_SANDBOX_FRAME_TIMEOUT_MS, so waiting longer before giving up on a borderline effect is cheap
// insurance against a transient rough patch (system load, a burst of other layers' work) getting
// misread as a permanently broken effect.
const MAX_CONSECUTIVE_FRAME_FAILURES = 120;

/**
 * Runs an LLM-generated `draw()` function inside a QuickJS-WASM interpreter — no `fetch`/DOM/
 * `import`/etc exist as VM globals there, so generated code has no capability beyond the handful
 * of drawing/audio-data functions this class hands it via hostCtxBridge/hostAudioBridge. See
 * CLAUDE.md and the AI-generated custom effects plan for the full design rationale.
 *
 * Source arrives via `params.aiSource` (not the constructor — `createEffectInstance` only calls
 * a zero-arg constructor, so the optional `maxConsecutiveFrameFailures` below defaults for every
 * *real* layer instance) and is recompiled whenever it changes; an unchanged, *repeatedly* failing
 * source stops being retried (see `MAX_CONSECUTIVE_FRAME_FAILURES`), but a single bad frame does
 * not kill the effect for the rest of playback/export.
 */
export class AiCustomEffect extends BaseEffect {
  readonly name = 'AI Custom Effect';

  /**
   * Overridable for a throwaway verification instance (see aiEffectVerify.ts): a real, on-screen
   * layer should tolerate a long run of transient failures (system load, other layers competing
   * for the frame) before giving up — but a verification instance run in isolation, back-to-back,
   * has none of those excuses, so a much lower threshold gets a confident verdict in far fewer
   * frames instead of needing the full 120-frame margin meant for real playback.
   */
  constructor(private readonly maxConsecutiveFrameFailures: number = MAX_CONSECUTIVE_FRAME_FAILURES) {
    super();
  }

  private state: SandboxState = 'compiling';
  private lastSeenSource: string | null = null;
  private faultReason: string | null = null;
  private faultKind: FaultKind | null = null;
  private compileGeneration = 0;
  private consecutiveFrameFailures = 0;
  /** Seconds since the current source became active — exposed to generated code as `data.time`.
   * Accumulated from `AudioData.deltaTime` (video-timeline time), never wall-clock time, so it
   * stays consistent between real-time preview and non-real-time offline export. Reset whenever
   * a new source starts compiling. */
  private elapsedSec = 0;
  /** Seeds the sandbox's `Math.random` (see randomSeed.ts) — set once via `reseedFromLayerKey`,
   * before any compile happens (`createEffectInstance` calls it right after construction). */
  private seedKey = '';
  /** The in-flight (or most recently settled) compile for `lastSeenSource` — always resolves,
   * never rejects (`beginCompile` catches its own failures into `fault()`), so `warmUp()` can
   * safely await it without needing its own try/catch. */
  private compilePromise: Promise<void> | null = null;

  private runtime: QuickJSRuntime | null = null;
  private context: QuickJSContext | null = null;
  private drawFnHandle: QuickJSHandle | null = null;
  private ctxBridge: HostCtxBridge | null = null;
  private audioBridge: HostAudioBridge | null = null;
  /** Decoded `type: 'image'` param values, keyed by param key — survives recompiles (re-pushed
   * into the fresh ctxBridge in beginCompile) so picking a new prompt/fix doesn't force
   * re-decoding an image the user already picked and hasn't changed. */
  private imageCache = new Map<string, { url: string; bitmap: ImageBitmap }>();

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const source = typeof params.aiSource === 'string' ? params.aiSource : undefined;
    if (source && source !== this.lastSeenSource) {
      this.lastSeenSource = source;
      this.compilePromise = this.beginCompile(source);
    }

    // Fire-and-forget: a newly-picked image (no source change, so beginCompile doesn't run) still
    // needs to reach the sandbox. Cheap to call every frame — it only actually does anything once
    // per distinct image value (see syncImages' own url-comparison guard).
    if (this.ctxBridge) void this.syncImages(params);

    if (this.state !== 'ready') return;

    this.elapsedSec += data.deltaTime;
    try {
      this.runFrame(ctx, data, width, height, palette, params);
      this.consecutiveFrameFailures = 0;
    } catch (err) {
      this.consecutiveFrameFailures += 1;
      if (this.consecutiveFrameFailures >= this.maxConsecutiveFrameFailures) {
        console.warn(
          `[AiCustomEffect] draw() failed ${this.maxConsecutiveFrameFailures} frames in a row — disabling until the effect is regenerated. Last error: ${errorMessage(err)}`,
        );
        this.fault(err, 'runtime');
      } else if (this.consecutiveFrameFailures === 1) {
        // Only log the first failure of a streak — a genuinely broken effect would otherwise
        // spam this every frame until the circuit breaker above trips.
        console.warn(`[AiCustomEffect] draw() failed on one frame (will retry next frame): ${errorMessage(err)}`);
      }
      // Below the threshold: skip drawing this frame only, stay 'ready', try again next frame.
      // QuickJS interrupts/errors are safely catchable — the runtime/context stay usable.
    }
  }

  getRuntimeIssue(): { message: string; kind: FaultKind } | null {
    return this.faultReason && this.faultKind ? { message: this.faultReason, kind: this.faultKind } : null;
  }

  reseedFromLayerKey(layerKey: string): void {
    this.seedKey = layerKey;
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
    if (source !== this.lastSeenSource) {
      this.lastSeenSource = source;
      this.compilePromise = this.beginCompile(source);
    }
    await this.compilePromise;
    // Unlike draw()'s fire-and-forget call, this one is awaited: offline export needs every
    // declared image actually decoded and registered before the first frame renders, same
    // reasoning as warmUp existing at all (see the class doc comment above).
    await this.syncImages(params);
  }

  /**
   * Decodes any `type: 'image'` param whose value (a data URL from the file picker — see
   * SchemaParamsPanel.tsx) has changed since last checked, and registers the result with the live
   * ctxBridge so generated code's `ctx.drawImage(params.<key>, ...)` has something to draw.
   * Per-key url comparison means an unchanged image is never re-decoded — cheap to call every
   * frame from draw() as well as once (awaited) from warmUp().
   */
  private async syncImages(params: EffectParams): Promise<void> {
    const schema = params.aiParamSchema;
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
            console.warn(`[AiCustomEffect] failed to decode image param "${key}": ${errorMessage(err)}`);
          }),
      );
    }
    if (tasks.length) await Promise.all(tasks);
  }

  dispose(): void {
    try {
      // `.alive` guards everywhere: dispose() can legitimately run twice for the same generation
      // (e.g. beginCompile's own teardown, then a later fault() on that same now-torn-down state)
      // — re-disposing an already-dead Lifetime throws QuickJSUseAfterFree instead of no-op'ing.
      if (this.drawFnHandle?.alive) this.drawFnHandle.dispose();
      this.audioBridge?.dispose();
      this.ctxBridge?.dispose();
      if (this.context?.alive) this.context.dispose();
      if (this.runtime?.alive) this.runtime.dispose();
    } catch (err) {
      // A native QuickJS assertion (an internal invariant inside JS_FreeRuntime) can abort
      // mid-cleanup. This must never propagate — it would crash whatever is currently drawing —
      // and since an aborted Emscripten module is typically left unusable afterward for every
      // runtime built from it (not just this one), reset the shared module cache so every other
      // AI-effect layer's *next* compile gets a fresh WASM instance instead of inheriting this one.
      console.warn(`[AiCustomEffect] dispose() hit a native error, resetting the shared sandbox module: ${errorMessage(err)}`);
      resetQuickJSModule();
    } finally {
      this.drawFnHandle = null;
      this.audioBridge = null;
      this.ctxBridge = null;
      this.context = null;
      this.runtime = null;
    }
  }

  private runFrame(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams): void {
    const context = this.context!;
    const runtime = this.runtime!;
    const ctxBridge = this.ctxBridge!;
    const audioBridge = this.audioBridge!;

    // Every other effect resolves this the same way (`resolveCrossings(data, params.crossingSources)`)
    // — the layer's "Crossing Sources" picker (shared by all effect types, LayerCommonSections.tsx)
    // is meaningless for this effect unless we honor it too, same as everything else does.
    const crossing = resolveCrossings(data, (params.crossingSources as number[] | undefined) ?? []);

    ctxBridge.setLiveCtx(ctx);
    audioBridge.updateFrame(data, this.elapsedSec, crossing);
    const deadline = Date.now() + AI_SANDBOX_FRAME_TIMEOUT_MS;
    runtime.setInterruptHandler(shouldInterruptAfterDeadline(deadline));

    try {
      Scope.withScope((scope) => {
        const widthHandle = scope.manage(context.newNumber(width));
        const heightHandle = scope.manage(context.newNumber(height));
        const paletteHandle = scope.manage(context.newArray());
        palette.forEach((color, i) => {
          const colorHandle = scope.manage(context.newString(color));
          context.setProp(paletteHandle, i, colorHandle);
        });
        const paramsHandle = scope.manage(buildParamsHandle(context, params, this.imageCache));

        const resultHandle = scope.manage(
          context.unwrapResult(
            context.callFunction(this.drawFnHandle!, context.undefined, [
              ctxBridge.ctxHandle,
              audioBridge.dataHandle,
              widthHandle,
              heightHandle,
              paletteHandle,
              paramsHandle,
            ]),
          ),
        );
        void resultHandle;
      });
    } catch (err) {
      // Whatever QuickJS's own interrupt error looks like, this is a much more actionable message
      // than whatever raw text it produced — and reliably distinguishes "ran out of time" (fixed
      // by simplifying the effect) from a genuine bug in the generated code, without needing to
      // manually count ctx calls in generated source to tell the two apart, as happened here.
      if (Date.now() >= deadline) {
        throw new Error(
          `draw() exceeded its ${AI_SANDBOX_FRAME_TIMEOUT_MS}ms per-frame budget — too many drawing calls for one frame (each ctx method call has real overhead in this sandbox). Simplify: fewer items and/or fewer steps per item.`,
        );
      }
      throw err;
    }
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
      const drawFnHandle = context.unwrapResult(
        context.evalCode(
          `${source}\n;(typeof draw === 'function' ? draw : (() => { throw new Error('draw() not defined'); })())`,
        ),
      );
      const ctxBridge = buildHostCtxBridge(context);
      const audioBridge = buildHostAudioBridge(context, source);
      // Already-decoded images survive a recompile (regenerate/fix doesn't change what image the
      // user picked) — re-register them with the fresh bridge instead of waiting for the next
      // syncImages() call to notice nothing changed and skip re-decoding.
      for (const [key, { bitmap }] of this.imageCache) ctxBridge.setImage(key, bitmap);

      this.runtime = runtime;
      this.context = context;
      this.drawFnHandle = drawFnHandle;
      this.ctxBridge = ctxBridge;
      this.audioBridge = audioBridge;
      this.faultReason = null;
      this.faultKind = null;
      this.consecutiveFrameFailures = 0;
      this.elapsedSec = 0;
      this.state = 'ready';
    } catch (err) {
      if (generation !== this.compileGeneration) return;
      console.warn(`[AiCustomEffect] compile failed: ${errorMessage(err)}`);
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

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** `fetch` + `createImageBitmap` both exist in a Worker as well as the main thread (unlike
 * `Image`/`document`), so this one path works for both VisualizerEngine's live preview and
 * OfflineRenderWorker's export without needing the per-engine split real image-layer loading has
 * (see CLAUDE.md's "image is the one generator whose asset loading/caching genuinely differs per
 * engine" note — that split doesn't apply here since this never needed the main thread's `<img>`
 * decode path in the first place). `url` is always a client-side data: URL for v1 (see
 * SchemaParamsPanel.tsx) — fetch supports those directly, no network request involved. */
async function loadImageBitmap(url: string): Promise<ImageBitmap> {
  const blob = await (await fetch(url)).blob();
  return createImageBitmap(blob);
}

// Matches TextLayerEditor/TextStyleControls' own default — a Google font from the base catalog,
// always loadable, so a fresh aicustom layer that references params.font before the user has
// ever touched the (conditionally shown) font picker still gets something real instead of "".
const DEFAULT_AI_FONT = 'Roboto';

/**
 * Builds the 6th `params` argument for the generated `draw()` call: the keys declared in
 * `params.aiParamSchema` (the effect's own tunable knobs — see AiEffectPromptSection.tsx, which
 * seeds/updates them on the same `layer.effectParams` bag `params` here already is), coerced per
 * their declared type, plus the always-present `font` (see EffectLayerPanel.tsx's font picker,
 * shown only when the source references it — resolved from `params.aiFont` on the outer,
 * non-sandboxed params, same reserved-key convention as aiSource/aiPrompt). Everything else on
 * `params` (aiSource, crossingSources, ...) is internal bookkeeping the generated code has no
 * business seeing — building a full unfiltered dump of `params` would also mean marshalling
 * `aiSource` (the whole source string) into the VM every frame for nothing.
 *
 * `imageCache` supplies each image param's natural pixel size (`<key>Width`/`<key>Height`) — the
 * generated code has no other way to learn this, since the actual picked image doesn't exist yet
 * at generation time. Without it, drawImage's destination width/height is pure guesswork, and the
 * only "safe" guess a model can make is a fixed/square box — which stretches/distorts whatever
 * aspect ratio the user's real image turns out to have.
 */
function buildParamsHandle(context: QuickJSContext, params: EffectParams, imageCache: ReadonlyMap<string, { url: string; bitmap: ImageBitmap }>): QuickJSHandle {
  const obj = context.newObject();

  const font = typeof params.aiFont === 'string' && params.aiFont ? params.aiFont : DEFAULT_AI_FONT;
  const fontHandle = context.newString(font);
  context.setProp(obj, 'font', fontHandle);
  if (fontHandle.alive) fontHandle.dispose();

  const schema = params.aiParamSchema;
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
      // The sandbox never sees the actual image data (or a URL) — only its own param key back as
      // a self-referential handle, e.g. params.logo === "logo". ctx.drawImage(params.logo, ...)
      // passes that string to the host bridge, which resolves it against images it decoded and
      // registered itself (see AiCustomEffect.syncImages/hostCtxBridge.setImage) — there is no
      // value the generated code could construct here that would resolve to anything else.
      handle = context.newString(key);
      const cachedImage = imageCache.get(key);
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
