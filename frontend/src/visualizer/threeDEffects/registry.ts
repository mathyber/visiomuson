import type { ParamSchema } from '@shared/effects/definitions.js';
import { orbitGridDefinition } from './OrbitGridScene.js';
import { frequencyTunnelDefinition } from './FrequencyTunnelScene.js';
import { laserMazeGridDefinition } from './LaserMazeGridScene.js';
import { cymaticPlateDefinition } from './CymaticPlateScene.js';
import { laserRaysDefinition } from './LaserRaysScene.js';
import type { ThreeDEffectDefinition } from './BaseThreeDScene.js';

export type { ThreeDEffectDefinition } from './BaseThreeDScene.js';

/**
 * Single source of truth for "3D effect" layers (generator type '3d') — a WebGL/Three.js
 * counterpart to `shared/effects/registry.ts`. Lives in `frontend/` rather than `shared/`
 * because it depends on `three`, which the backend has no reason to load: 3D layers aren't
 * validated or listed via `/api/config` server-side (see CLAUDE.md context).
 *
 * To add a new 3D effect: create `frontend/src/visualizer/threeDEffects/MyScene.ts`
 * (a `BaseThreeDScene` subclass + its `ThreeDEffectDefinition`) and add one entry below —
 * see docs/EFFECTS_GUIDE.md.
 *
 * Still a diagnostic prototype (see CLAUDE.md context) — used to test whether WebGL layers
 * are worth building out further.
 */
function reg<const T extends Record<string, ThreeDEffectDefinition>>(r: T): { [K in keyof T]: ThreeDEffectDefinition } {
  return r;
}

export const THREE_D_REGISTRY = reg({
  orbitgrid: orbitGridDefinition,
  tunnel: frequencyTunnelDefinition,
  lasermaze: laserMazeGridDefinition,
  cymaticplate: cymaticPlateDefinition,
  laserrays: laserRaysDefinition,
});

export type ThreeDEffectName = keyof typeof THREE_D_REGISTRY;
export const threeDEffectNames = Object.keys(THREE_D_REGISTRY) as ThreeDEffectName[];
export const DEFAULT_THREE_D_EFFECT: ThreeDEffectName = 'orbitgrid';

export function getThreeDEffectSchema(name: ThreeDEffectName): ParamSchema {
  return THREE_D_REGISTRY[name].params;
}

export function getThreeDEffectDefaults(name: ThreeDEffectName): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(getThreeDEffectSchema(name)).map(([key, def]) => [key, def.default]),
  );
}
