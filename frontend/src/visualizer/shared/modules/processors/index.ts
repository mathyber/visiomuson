import { WarpProcessor } from './WarpProcessor.js';
import { LayerMotionProcessor } from './LayerMotionProcessor.js';
import { TransformProcessor } from './TransformProcessor.js';
import { PulseProcessor } from './PulseProcessor.js';
import { CropProcessor } from './CropProcessor.js';

// The 5 fixed steps are stateless (no per-frame/per-layer internal state), so one shared instance
// each is safe to reuse across every layer and every frame — same reasoning as `EFFECT_REGISTRY`'s
// `effectInstances` singleton for non-`stateful` effects (`../../effects/registry.ts`). `postFx`/
// `opacity` used to be here too — now `'plugin'` kinds (`builtinRegistry.ts`), resolved/cached per
// instance through `resolvePluginProcessorInstance` instead of a shared singleton.
export const warpProcessor = new WarpProcessor();
export const layerMotionProcessor = new LayerMotionProcessor();
export const transformProcessor = new TransformProcessor();
export const pulseProcessor = new PulseProcessor();
export const cropProcessor = new CropProcessor();
