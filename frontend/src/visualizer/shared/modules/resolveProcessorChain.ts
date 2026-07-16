import type { LayerProcessorInstance, LayerProcessorType } from './types.js';

/**
 * Resolves which processor steps run for a layer or the project scene, and in what order.
 * `processors`'s `enabled: true` entries run, in that array's order — nothing else. An untouched
 * layer or project (`processors` undefined/empty) has an empty chain: no crop, no pulse, no warp,
 * no transform, no motion, no postFx, same as a fresh FX chain with no plugins loaded. The user
 * opts in per step via the chain UI's "+" menu; there is no auto-populated default order.
 */
export function resolveProcessorChain(
  processors: LayerProcessorInstance[] | undefined,
): LayerProcessorType[] {
  return (processors ?? []).filter(p => p.enabled).map(p => p.type);
}
