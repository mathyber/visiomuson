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

/** A resolved map of param key → current value, merged from schema defaults + instance overrides. */
export type ResolvedModuleParams = Record<string, unknown>;

/**
 * Per-frame draw module — effects, spectrum styles, and (eventually) image/text/shape/subtitles
 * generators. Mirrors `BaseEffect` (`../effects/BaseEffect.ts`) exactly; effects/spectrum keep
 * implementing `BaseEffect` directly rather than this type, since they predate it and the shapes
 * are identical — `DrawModule` exists for the new generator kinds that don't have a base class yet.
 */
export abstract class DrawModule {
  abstract readonly name: string;
  abstract draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params?: ResolvedModuleParams): void;

  /** Update internal state for one frame without drawing (export preroll). Default: no-op. */
  tick(_data: AudioData, _width: number, _height: number, _palette: string[], _params?: ResolvedModuleParams): void {}

  getState(): Record<string, unknown> | null { return null; }
  setState(_state: Record<string, unknown>): void {}

  /** Bind RNG-driven layout to a stable key (`layerId:moduleInstanceId`) so preview/recording/export match. */
  reseedFromInstanceKey(_key: string): void {}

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
  abstract process(
    input: Ctx2D,
    output: Ctx2D,
    width: number,
    height: number,
    data: AudioData | null,
    timeSec: number,
    params?: ResolvedModuleParams,
  ): void;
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
