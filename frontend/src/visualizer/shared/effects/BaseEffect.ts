import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

export type EffectState = Record<string, unknown>;

/** A resolved map of param key → current value, merged from schema defaults + user overrides. */
export type EffectParams = Record<string, unknown>;

export abstract class BaseEffect {
  abstract readonly name: string;
  abstract draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params?: EffectParams): void;

  /**
   * Update internal state for one frame without drawing.
   * Used by local export preroll to advance effect state without requiring a canvas.
   * Default: no-op (stateless effects don't need this).
   */
  tick(_data: AudioData, _width: number, _height: number, _palette: string[], _params?: EffectParams): void {}

  /** Serialize current internal state for transfer between workers. Returns null if stateless. */
  getState(): EffectState | null { return null; }

  /** Restore internal state from a previously serialized snapshot. */
  setState(_state: EffectState): void {}

  /**
   * Bind RNG-driven layout to a stable key (usually `layer.id`) so preview,
   * recording, and local export match for this layer.
   */
  reseedFromLayerKey(_layerKey: string): void {}

  /**
   * Release any resources not reclaimed by normal JS garbage collection (e.g. a WASM-heap-backed
   * sandbox). Called when a per-layer instance is evicted from the stateful effect cache. Default:
   * no-op — most effects own nothing beyond plain JS objects.
   */
  dispose?(): void;

  /**
   * Finish any async first-time setup (e.g. compiling a sandboxed effect) before this instance is
   * asked to draw. Absent = nothing async to wait for (the vast majority of effects). Local export
   * calls this for every layer before its frame loop starts — without it, an effect whose first
   * `draw()` call has to kick off async work would silently render nothing for however many real
   * output frames that work takes, baking a missing effect into the start of the exported video
   * (live preview tolerates this the same way instead, since a transient gap there just resolves
   * itself on-screen and isn't recorded anywhere).
   */
  warmUp?(params?: EffectParams): Promise<void>;

  /**
   * A human-readable description of why this instance currently isn't drawing correctly (or
   * `null` if it's fine), for surfacing in the layer editor UI. `kind` distinguishes a failure
   * that never even started running ('compile') from one that broke after having worked
   * ('runtime') — see `AiCustomEffect`'s `FaultKind` for the concrete case this exists for. Absent
   * = nothing to report (the vast majority of effects can't fail at runtime the way a sandboxed
   * one can).
   */
  getRuntimeIssue?(): { message: string; kind: 'compile' | 'runtime' } | null;
}
