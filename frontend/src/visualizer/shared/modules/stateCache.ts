import type { ModuleInstanceStateCache } from './types.js';

/**
 * Generalizes the identical get-or-create-by-`layerId:typeName`-key logic that used to be
 * hand-written twice: `resolveEffectInstanceForDraw` (`../effects/perLayerStatefulEffects.ts`) and
 * `resolveSpectrumRendererForDraw` (`../spectrum/registry.ts`). Stateless module types share one
 * instance across every layer (`sharedInstance`); stateful ones get a private instance per
 * `layerId:typeName`, cached here and reused across frames so their internal state persists.
 *
 * `instanceKey` is `typeName` today (a layer can only have one instance of one generator type), but
 * the key shape (`${layerId}:${instanceKey}`) already matches what a real per-`ModuleInstance.id`
 * key will look like once multi-instance chains land (migration phases 6+) — callers won't need to
 * change when that happens, only what they pass as `instanceKey`.
 */
export function resolveStatefulModuleInstance<T>(
  cache: ModuleInstanceStateCache<T>,
  layerId: string,
  instanceKey: string,
  isStateful: (instanceKey: string) => boolean,
  sharedInstance: (instanceKey: string) => T,
  createInstance: (instanceKey: string, layerId: string) => T,
): T {
  if (!isStateful(instanceKey)) return sharedInstance(instanceKey);
  const key = `${layerId}:${instanceKey}`;
  let inst = cache.get(key);
  if (!inst) {
    inst = createInstance(instanceKey, layerId);
    cache.set(key, inst);
  }
  return inst;
}

/**
 * Drops cache entries for keys no longer in `allowedKeys` (layer removed/hidden, or type changed).
 * Calls the evicted instance's `dispose()` first, if it has one — most module types own nothing
 * beyond plain JS objects and don't implement it, but a WASM-heap-backed instance (the AI custom
 * effect sandbox) isn't reclaimed by leaving it unreferenced and would otherwise leak.
 */
export function pruneStatefulModuleCache<T>(
  cache: ModuleInstanceStateCache<T>,
  allowedKeys: Iterable<string>,
): void {
  const allowed = allowedKeys instanceof Set ? allowedKeys : new Set(allowedKeys);
  for (const key of [...cache.keys()]) {
    if (!allowed.has(key)) {
      (cache.get(key) as { dispose?: () => void } | undefined)?.dispose?.();
      cache.delete(key);
    }
  }
}
