import { LAYER_GENERATOR_TYPES, type LayerGeneratorType, type ModuleInstance } from './types.js';

interface LayerWithGeneratorModule {
  modules?: { type: string; enabled: boolean }[];
}

/** Builds a fresh `modules[0]` for a layer of the given generator type — `id: type` mirrors
 * `defaultProcessorInstances()`'s convention (one instance per type in v1, so the type name alone
 * is a stable, sufficient id). `params` stays empty; see `Layer.modules`'s doc comment for why. */
export function makeGeneratorModule(type: LayerGeneratorType): ModuleInstance {
  return { id: type, type, enabled: true, params: {} };
}

/**
 * Which generator produces this layer's pixels — `modules[0].type`, defaulting to 'effect' if
 * missing/unrecognized (mirrors the old `layer.layerType` enum's undefined-means-'effect' default,
 * migration phase 7 step 2 removed that field in favor of this). The single dispatch point every
 * generator-branching call site should go through instead of reading `layer.modules?.[0]?.type`
 * directly, so a malformed/future-version `type` string can't silently fall into the wrong branch.
 */
export function resolveGeneratorType(layer: LayerWithGeneratorModule): LayerGeneratorType {
  const t = layer.modules?.[0]?.type;
  if (t && (LAYER_GENERATOR_TYPES as readonly string[]).includes(t)) {
    return t as LayerGeneratorType;
  }
  return 'effect';
}
