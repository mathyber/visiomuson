import type { LayerProcessorInstance, LayerProcessorType } from './types.js';

/**
 * Resolves which processor steps run for a layer, and in what order — migration phase 6b.
 * `layer.processors` (once the user has touched the chain in the UI) fully takes over: only its
 * `enabled: true` entries run, in that array's order, regardless of whether the underlying values
 * are configured (an enabled step with no-op values just draws through unchanged — cheap, correct,
 * simpler than trying to keep two "is this active" concepts in sync). Undefined/empty falls back to
 * the classic fixed order, auto-enabled from whether each step's values are actually configured —
 * today's exact behavior, unchanged for every layer that hasn't been touched. `transform`/
 * `layerMotion` are the split-out manual-transform/motion steps (Transform/Motion split) — both
 * always run by default, same as their fused predecessor always did.
 */
export function resolveProcessorChain(
  processors: LayerProcessorInstance[] | undefined,
  autoActive: { hasCrop: boolean; pulseActive: boolean; warpActive: boolean; postFxActive: boolean },
): LayerProcessorType[] {
  if (processors && processors.length > 0) {
    return processors.filter(p => p.enabled).map(p => p.type);
  }
  const chain: LayerProcessorType[] = [];
  if (autoActive.hasCrop) chain.push('crop');
  if (autoActive.pulseActive) chain.push('pulse');
  if (autoActive.warpActive) chain.push('warp');
  // Transform then Motion (Transform/Motion split) — always run, same as the old fused
  // "layerMotion" step always ran; adjacent by default so the common case (only one of
  // manual-transform/motion actually configured) renders identically to before the split.
  chain.push('transform');
  chain.push('layerMotion');
  if (autoActive.postFxActive) chain.push('postFx');
  return chain;
}

/** The classic default order + auto-enabled state, as a `LayerProcessorInstance[]` — used to seed
 * `Layer.processors` the first time a user touches the chain UI, so there's no visible jump. */
export function defaultProcessorInstances(
  autoActive: { hasCrop: boolean; pulseActive: boolean; warpActive: boolean; postFxActive: boolean },
): LayerProcessorInstance[] {
  const enabledByType: Record<LayerProcessorType, boolean> = {
    crop: autoActive.hasCrop,
    pulse: autoActive.pulseActive,
    warp: autoActive.warpActive,
    transform: true,
    layerMotion: true,
    postFx: autoActive.postFxActive,
  };
  return (['crop', 'pulse', 'warp', 'transform', 'layerMotion', 'postFx'] as const).map(type => ({
    id: type,
    type,
    enabled: enabledByType[type],
  }));
}
