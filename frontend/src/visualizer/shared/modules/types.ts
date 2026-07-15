import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { ParamSchema, L10n } from '../effects/definitions.js';

/**
 * One instance of a module placed on a layer's chain. `params` is validated against
 * its `ModuleDefinition.params` schema. Not wired into `Layer` yet — see migration plan
 * phases 3+ (generators) and 6+ (processors) before this is actually read anywhere.
 */
export interface ModuleInstance {
  id: string;
  type: string;
  enabled: boolean;
  /** 0..1 wet/dry contribution of this instance vs. its input. Omitted = fully wet (1). Only meaningful for 'processor'-kind modules — a generator has no "input" to blend against. */
  mix?: number;
  params: Record<string, unknown>;
}

export type ModuleSlot = 'generator' | 'processor';

/**
 * Per-`layerId:moduleInstanceId` persistent state, e.g. a stateful `BaseEffect`/`BaseSpectrumRenderer`
 * instance. Generalizes three parallel, near-identical Map caches that existed independently before
 * this migration (`../effects/perLayerStatefulEffects.ts`, an equivalent in `../spectrum/registry.ts`,
 * and 3D's `needsRebuild`-driven state) — see `./stateCache.ts` for the shared resolve/prune logic.
 */
export type ModuleInstanceStateCache<T> = Map<string, T>;

/** A resolved map of param key → current value, merged from schema defaults + instance overrides. */
export type ResolvedModuleParams = Record<string, unknown>;

/**
 * Per-frame draw module — effects, spectrum styles, and (eventually) image/text/shape/subtitles
 * generators. An interface, not an abstract class, and deliberately requires only `draw`:
 * discovered while building the federated registry (migration phase 2) that `BaseSpectrumRenderer`
 * (`../spectrum/BaseSpectrumRenderer.ts`) only ever declares `name`+`draw`, no tick/state/reseed at
 * all — an abstract class with concrete no-op defaults for those (the original design) would have
 * forced a lossy cast to federate it. Making the rest optional lets both `BaseEffect`
 * (`../effects/BaseEffect.ts`, has all of them) and `BaseSpectrumRenderer` (has only `draw`)
 * satisfy this structurally, with no wrapper and no cast. Effects/spectrum keep implementing their
 * own base classes directly — `DrawModule` is the common shape callers can go through generically,
 * not a class they extend.
 */
export interface DrawModule {
  readonly name: string;
  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params?: ResolvedModuleParams): void;

  /** Update internal state for one frame without drawing (export preroll). Absent = nothing to advance. */
  tick?(data: AudioData, width: number, height: number, palette: string[], params?: ResolvedModuleParams): void;

  getState?(): Record<string, unknown> | null;
  setState?(state: Record<string, unknown>): void;

  /** Bind RNG-driven layout to a stable key (`layerId:moduleInstanceId`) so preview/recording/export match. */
  reseedFromLayerKey?(layerKey: string): void;

  /**
   * Async resource setup (image bitmaps, GIF frame decode, subtitle cue import). Most modules
   * don't need this — only set when the module's `ModuleDefinition.resourceLifecycle` is true.
   */
  loadResources?(params: ResolvedModuleParams): Promise<void> | void;
  disposeResources?(): void;
}

/**
 * Transform/post-processing module — the future home of today's warp/postFx/motion/pulse/crop
 * fixed stack (`../renderUtils.ts`). Reads the layer's pixels composited so far from `input` and
 * writes the processed result into `output` (same dimensions); a no-op processor just draws
 * `input` into `output` unchanged. Deliberately a distinct shape from `DrawModule`: a generator
 * has no meaningful "input", a processor always does.
 */
export abstract class ProcessorModule {
  abstract readonly name: string;
  /** `input` is a fully-rendered offscreen buffer (`CanvasImageSource`, matching `drawWarpedCanvas`'s own `image` param shape), not a context — a processor of this kind owns/renders into its own canvas upstream and only composites it here. */
  abstract process(
    input: CanvasImageSource,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void;
}

/**
 * Discovered while extracting the fixed post-stack (migration phase 1): not every processor
 * reads/writes a separate pixel buffer like `ProcessorModule` above — warp and postFx do (they
 * already own dedicated offscreen canvases today), but motion/pulse/crop instead mutate the
 * *active drawing context's transform/clip state* before the generator draws into it, with no
 * separate input/output canvas of their own. Forcing those into `ProcessorModule`'s shape would
 * mean rendering the generator into an extra intermediate canvas that doesn't exist today, purely
 * to satisfy the interface — a real behavior/perf change. `TransformProcessorModule` is that
 * second, distinct shape.
 */
export abstract class TransformProcessorModule {
  abstract readonly name: string;
  abstract apply(
    ctx: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void;
}

export type ModuleKind = 'draw' | 'scene' | 'processor' | 'transform';

interface ModuleDefinitionCommon {
  icon: string;
  label: L10n;
  slot: ModuleSlot;
  params: ParamSchema;
  /**
   * Named preset variants of a shared implementation (generalizes the spectrum registry's
   * existing `baseStyle`/`paramsDefaults`/`hiddenParams` indirection, `../spectrum/registry.ts`).
   */
  variants?: Record<string, { label: L10n; paramsDefaults?: Record<string, unknown>; hiddenParams?: string[] }>;
  /**
   * Marks that this module needs a hand-written settings widget beyond what a schema can express
   * (image file picker, subtitle cue timeline) — resolved to an actual component in a frontend-only
   * registry layer, not here: this file stays free of React/UI deps so it's still portable in the
   * same sense as the rest of `shared/` (see CLAUDE.md's `shared/` portability note).
   */
  customEditor?: true;
  resourceLifecycle?: true;
}

/** `kind: 'scene'` modules implement `BaseThreeDScene` (`../../threeDEffects/BaseThreeDScene.ts`).
 * Its `ctor` is intentionally typed as `unknown` here rather than imported: `threeDEffects/`
 * depends on `three`, which `shared/` deliberately never loads (see CLAUDE.md, 3D effects section) —
 * the federated module registry (migration phase 2) does the real typed wiring on the frontend side. */
export type ModuleDefinition =
  | (ModuleDefinitionCommon & { kind: 'draw'; ctor: new () => DrawModule })
  | (ModuleDefinitionCommon & { kind: 'processor'; ctor: new () => ProcessorModule })
  | (ModuleDefinitionCommon & { kind: 'transform'; ctor: new () => TransformProcessorModule })
  | (ModuleDefinitionCommon & { kind: 'scene'; ctor: unknown });
