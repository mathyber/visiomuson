import type { LayerProcessorInstance, LayerProcessorType } from './types.js';

/**
 * Resolves which processor steps run for a layer or the project scene, and in what order.
 * `processors`'s `enabled: true` entries run, in that array's order — nothing else. An untouched
 * layer or project (`processors` undefined/empty) has an empty chain: no crop, no pulse, no warp,
 * no transform, no motion, no postFx, no opacity, same as a fresh FX chain with no plugins loaded.
 * (`opacity` is layer-only — the project-level chain never offers it, see `LAYER_PROCESSOR_TYPES`'s
 * doc comment.) The user
 * opts in per step via the chain UI's "+" menu; there is no auto-populated default order.
 */
export function resolveProcessorChain(
  processors: LayerProcessorInstance[] | undefined,
): LayerProcessorType[] {
  return (processors ?? []).filter(p => p.enabled).map(p => p.type);
}

/**
 * Ensures a specific processor type is enabled, without disturbing the rest of the chain — for
 * on-canvas interactions (e.g. LayerOverlay's move/scale/rotate/crop handles) that implicitly edit
 * a processor's underlying values (`transform`, `cropLeft` etc.) and need that step actually in the
 * chain for the edit to have a visible effect, since nothing runs by default. No-ops (returns the
 * same reference) if already enabled. `id: type` mirrors the chain UI's own add convention.
 */
export function ensureProcessorEnabled(
  processors: LayerProcessorInstance[] | undefined,
  type: LayerProcessorType,
): LayerProcessorInstance[] | undefined {
  const list = processors ?? [];
  const existing = list.find(p => p.type === type);
  if (existing?.enabled) return processors;
  if (existing) return list.map(p => p.type === type ? { ...p, enabled: true } : p);
  return [...list, { id: type, type, enabled: true }];
}
