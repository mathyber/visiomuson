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
 * Transform/post-processing module — warp/postFx/motion/pulse/crop (`../renderUtils.ts`'s fixed
 * stack, migration phases 1 and 6). Reads the layer's pixels composited so far from `input` and
 * writes the processed result into `output` (same dimensions); a no-op processor just draws
 * `input` into `output` unchanged. Deliberately a distinct shape from `DrawModule`: a generator
 * has no meaningful "input", a processor always does.
 *
 * Motion/pulse/crop were originally a second shape (`TransformProcessorModule`, mutate-the-live-
 * ctx-transform-in-place, no separate buffer) because that's how they already worked pre-migration
 * — cheaper (no extra buffer) and lossless for vector content (rotating/scaling *before* an effect
 * draws its vector paths avoids a resample). Phase 6 needed every processor reorderable relative to
 * every other one (warp before or after crop, pulse before or after either), which the mutate-in-
 * place shape can't express — whether motion/pulse/crop must run before or after a buffer-owning
 * step like warp depended on knowing what ran earlier in the chain. Unified onto this one shape at
 * the cost of an extra buffer + resample per reordered instance (accepted trade-off, not
 * accidental): simplicity and true reorderability over that last bit of quality/perf for the
 * generic effect/spectrum pulse case.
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

  /** Async resource/compile setup before the caller starts producing real output frames (local
   * export needs this; live preview doesn't call it). Optional — most processors have nothing to
   * warm up; `AiCustomProcessor` overrides it to compile its sandbox. Same optionality pattern as
   * `DrawModule`'s hooks above, generalized here for `resolvePluginProcessorInstance.ts`'s callers. */
  warmUp?(params?: ResolvedModuleParams): Promise<void>;

  /** Releases any owned resources (WASM heap, cached offscreen canvases) — called when a plugin
   * instance is pruned from the cache. Optional; most processors own nothing beyond plain JS
   * objects. */
  dispose?(): void;

  /** Human-readable runtime problem with whatever this instance is currently running, or `null` —
   * only `AiCustomProcessor` reports anything here. */
  getRuntimeIssue?(): { message: string; kind: 'compile' | 'runtime' } | null;
}

export type ModuleKind = 'draw' | 'scene' | 'processor';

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
  | (ModuleDefinitionCommon & { kind: 'scene'; ctor: unknown });

/**
 * The 5 steps of the fixed post-stack, in their classic default order — migration phase 6b
 * (`transform`/`layerMotion` were originally one fused `layerMotion` step, later split).
 * Defined here (not in `api/client.ts`) so `resolveProcessorChain.ts` and the rest of `shared/`
 * can reference it without importing the frontend-only `Layer` type; `client.ts` re-exports it.
 *
 * `opacity` and `postFx` used to live here too but were folded into `'plugin'` kinds
 * (`BUILTIN_PROCESSOR_REGISTRY`'s `opacity`/`blur`/`colorGrade` entries, `processors/builtinRegistry.ts`
 * — `postFx` itself later split into the latter two, independently reorderable/bypassable) — all
 * were already self-contained single/flat-object params with no cross-step coupling (unlike
 * crop/transform/pulse's shared pulse-pivot tracking), so there was nothing singleton-shaped about
 * them worth keeping a dedicated fixed slot for.
 *
 * `'plugin'` is a genuinely different case, not a fixed named step — see
 * `PluginProcessorInstance` below.
 */
export const LAYER_PROCESSOR_TYPES = ['crop', 'pulse', 'warp', 'transform', 'layerMotion'] as const;
export type LayerProcessorType = typeof LAYER_PROCESSOR_TYPES[number];

/** One of the 5 fixed structural steps — singleton (`id` is always just `type` again), configured
 * via flat scalar fields on `Layer`/`ProcessorChainFields` (cropLeft, warp, pulseIntensity, ...),
 * unchanged since the module-chain migration. */
export interface FixedProcessorInstance {
  id: string;
  type: LayerProcessorType;
  enabled: boolean;
}

/**
 * A repeatable "plugin" processor slot — the post-processing counterpart of `LAYER_GENERATOR_TYPES`
 * being fixed while individual generator *implementations* (effect names, 3D scene names) are an
 * open-ended registry. A layer/project can hold any number of these, each a fully independent
 * instance with its own `id` and self-contained `params` (unlike the 5 fixed steps above, which
 * read shared flat `Layer` fields). `kind` is either a real hand-written processor from
 * `processors/builtinRegistry.ts` (e.g. 'glitch', 'vhs', 'vignette', 'opacity', 'blur', 'colorGrade') or the reserved value
 * `'aiCustom'` (an LLM-generated `process()` — see `processors/AiCustomProcessor.ts` — whose
 * "implementation" is `params.source` itself, not a registry `ctor`). Both the per-layer
 * (`Layer.processors[]`) and project-level (`ProjectSettings.processors[]`) chains use the exact
 * same shape now — no more per-scope special-casing (see the removed `GLOBAL_AI_PROCESSOR_KEY`).
 */
export interface PluginProcessorInstance {
  id: string;
  type: 'plugin';
  kind: string;
  enabled: boolean;
  params: Record<string, unknown>;
}

export type LayerProcessorInstance = FixedProcessorInstance | PluginProcessorInstance;

/**
 * Generator type identifiers — mirrors today's `Layer.layerType` enum (including its 'effect'
 * default for `undefined`) as string literals shareable with `ModuleInstance.type`. Migration
 * phase 7 step 1: additive/type-only, paired with `resolveGeneratorType.ts` — see that file for
 * why nothing behaves differently yet.
 */
export const LAYER_GENERATOR_TYPES = ['effect', 'spectrum', 'image', 'text', 'shape', 'subtitles', '3d'] as const;
export type LayerGeneratorType = typeof LAYER_GENERATOR_TYPES[number];
