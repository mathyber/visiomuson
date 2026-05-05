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
   * Used by the server pre-simulation pass to advance effect state
   * across chunk boundaries without requiring a canvas.
   * Default: no-op (stateless effects don't need this).
   */
  tick(_data: AudioData, _width: number, _height: number, _palette: string[], _params?: EffectParams): void {}

  /** Serialize current internal state for transfer between workers. Returns null if stateless. */
  getState(): EffectState | null { return null; }

  /** Restore internal state from a previously serialized snapshot. */
  setState(_state: EffectState): void {}

  /**
   * Bind RNG-driven layout to a stable key (usually `layer.id`) so preview,
   * recording, local export, and server render match for this layer.
   */
  reseedFromLayerKey(_layerKey: string): void {}
}
