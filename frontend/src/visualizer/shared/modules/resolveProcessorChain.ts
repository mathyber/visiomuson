import type { LayerProcessorInstance, LayerProcessorType } from './types.js';

/**
 * Resolves which processor steps run for a layer or the project scene, and in what order.
 * `processors`'s `enabled: true` entries run, in that array's order — nothing else. An untouched
 * layer or project (`processors` undefined/empty) has an empty chain: no crop, no pulse, no warp,
 * no transform, no motion, no plugins (opacity/postFx/glitch/vhs/aiCustom/...), same as a fresh
 * FX chain with nothing loaded. The user opts in per step via the chain UI's "+" menu; there is no
 * auto-populated default order.
 *
 * Returns full instances now (not just bare types) — unlike the 5 fixed steps, a `'plugin'` entry
 * carries its own `kind`/`params` the caller needs to actually run it, which a bare
 * `LayerProcessorType[]` can't express.
 */
export function resolveProcessorChain(
  processors: LayerProcessorInstance[] | undefined,
): LayerProcessorInstance[] {
  return (processors ?? []).filter(p => p.enabled);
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

/**
 * Same "ensure enabled, patch its values, don't disturb the rest" shape as `ensureProcessorEnabled`
 * above, for a `'plugin'` kind that has no fixed slot of its own (e.g. `opacity`/`postFx`, folded
 * out of the fixed steps — see `LAYER_PROCESSOR_TYPES`'s doc comment). Only meaningful for kinds a
 * layer/project is expected to hold at most one of by convention (nothing enforces that, unlike the
 * fixed steps' real singleton `id === type`) — merges into the *first* matching-`kind` instance
 * found, rather than always appending a fresh one the way the "Прочее…" picker does for a
 * deliberate new instance.
 */
export function ensurePluginProcessorParams(
  processors: LayerProcessorInstance[] | undefined,
  kind: string,
  paramsPatch: Record<string, unknown>,
): LayerProcessorInstance[] {
  const list = processors ?? [];
  const existing = list.find(p => p.type === 'plugin' && p.kind === kind);
  if (existing && existing.type === 'plugin') {
    return list.map(p => p === existing
      ? { ...existing, enabled: true, params: { ...existing.params, ...paramsPatch } }
      : p);
  }
  return [...list, { id: crypto.randomUUID(), type: 'plugin', kind, enabled: true, params: paramsPatch }];
}
