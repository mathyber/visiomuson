import { LAYER_GENERATOR_TYPES, type LayerGeneratorType } from './types.js';

interface LayerWithGeneratorModule {
  layerType?: LayerGeneratorType;
  modules?: { type: string; enabled: boolean }[];
}

/**
 * Which generator produces this layer's pixels — migration phase 7 step 1. Prefers `modules[0].type`
 * once phase 7's cleanup pass starts writing it; until then (nothing does yet — `Layer.modules` is
 * additive-only, same as `Layer.processors` was before migration phase 6b's UI landed) this always
 * falls through to `layerType` (defaulting to 'effect'), so wiring both render engines to call this
 * instead of branching on `layer.layerType` directly is a zero-behavior-change refactor: it just
 * gives them one dispatch point that won't need touching again when `modules[0]` becomes real.
 */
export function resolveGeneratorType(layer: LayerWithGeneratorModule): LayerGeneratorType {
  const fromModules = layer.modules?.[0]?.type;
  if (fromModules && (LAYER_GENERATOR_TYPES as readonly string[]).includes(fromModules)) {
    return fromModules as LayerGeneratorType;
  }
  return layer.layerType ?? 'effect';
}
