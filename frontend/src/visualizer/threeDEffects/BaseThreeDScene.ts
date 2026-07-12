import type * as ThreeNS from 'three';
import type { AudioData } from '@shared/audioData.js';
import type { Bias, L10n, ParamSchema } from '@shared/effects/definitions.js';

/** A resolved map of param key → current value, merged from schema defaults + user overrides. */
export type ThreeDEffectParams = Record<string, unknown>;

/**
 * WebGL/Three.js counterpart to `shared/effects/BaseEffect.ts` — one subclass per 3D effect.
 * Frontend-only (not `shared/`) because it depends on `three`, which has no reason to load
 * on the backend: 3D layers aren't validated or listed server-side (see CLAUDE.md context).
 */
export abstract class BaseThreeDScene {
  abstract readonly name: string;

  /** Add this effect's objects/lights to the scene and configure the camera. Called once when the layer's scene is (re)built. */
  abstract build(scene: ThreeNS.Scene, camera: ThreeNS.PerspectiveCamera, THREE: typeof ThreeNS, params: ThreeDEffectParams): void;

  /**
   * Update the scene for one frame (camera included — effects may animate it, e.g. a subtle drift).
   * `timeSec` is elapsed audio/preview time, not wall-clock, so preview/recording/export stay in sync —
   * motion must be a pure function of it (and of `audioData`), not of real elapsed time between calls.
   */
  abstract update(
    camera: ThreeNS.PerspectiveCamera,
    timeSec: number,
    audioData: AudioData | null,
    palette: string[],
    params: ThreeDEffectParams,
  ): void;

  /** Dispose all geometries/materials this scene created. The renderer/canvas/camera are owned by the caller. */
  abstract dispose(): void;

  /**
   * Whether `build()` must run again for a new `params` object (e.g. object/ring count changed
   * structurally) vs. `update()` can absorb the change on the next frame. Default: never rebuilds.
   */
  needsRebuild(_params: ThreeDEffectParams): boolean {
    return false;
  }
}

export interface ThreeDEffectDefinition {
  ctor: new () => BaseThreeDScene;
  icon: string;
  label: L10n;
  audioBias: Bias;
  params: ParamSchema;
}
