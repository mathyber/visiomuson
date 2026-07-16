import { WarpProcessor } from './WarpProcessor.js';
import { PostFxProcessor } from './PostFxProcessor.js';
import { LayerMotionProcessor } from './LayerMotionProcessor.js';
import { TransformProcessor } from './TransformProcessor.js';
import { PulseProcessor } from './PulseProcessor.js';
import { CropProcessor } from './CropProcessor.js';
import { OpacityProcessor } from './OpacityProcessor.js';

// All seven are stateless (no per-frame/per-layer internal state), so one shared instance each
// is safe to reuse across every layer and every frame — same reasoning as `EFFECT_REGISTRY`'s
// `effectInstances` singleton for non-`stateful` effects (`../../effects/registry.ts`).
export const warpProcessor = new WarpProcessor();
export const postFxProcessor = new PostFxProcessor();
export const layerMotionProcessor = new LayerMotionProcessor();
export const transformProcessor = new TransformProcessor();
export const pulseProcessor = new PulseProcessor();
export const cropProcessor = new CropProcessor();
export const opacityProcessor = new OpacityProcessor();
