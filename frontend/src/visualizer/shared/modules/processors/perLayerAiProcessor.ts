import { AiCustomProcessor } from './AiCustomProcessor.js';

/** Minimal shape both render engines' `Layer` types satisfy — kept local (not importing the real
 * `Layer` from frontend/src/api/client.ts) since `shared/` stays framework/app-boundary-agnostic,
 * same reasoning as `perLayerStatefulEffects.ts`'s own layer parameter shapes. */
interface AiProcessorLayer {
  id: string;
  processors?: { type: string; enabled: boolean }[];
}

function layerHasAiProcessor(layer: AiProcessorLayer): boolean {
  return layer.processors?.some((p) => p.type === 'aiCustom' && p.enabled) ?? false;
}

/**
 * Per-layer cached `AiCustomProcessor` instance — unlike the other 7 processor types (stateless
 * singletons, `processors/index.ts`), this one owns a compiled QuickJS sandbox that must persist
 * across frames, exactly like `AiCustomEffect` needs `perLayerStatefulEffects.ts`'s cache. A
 * dedicated single-type cache (rather than routing through `stateCache.ts`'s generic
 * `resolveStatefulModuleInstance`) since there's currently only ever one stateful processor type —
 * see that file's own doc comment for the generic version this would grow into if a second one
 * ever needs the same treatment.
 */
export function resolveAiCustomProcessor(cache: Map<string, AiCustomProcessor>, layerId: string): AiCustomProcessor {
  let instance = cache.get(layerId);
  if (!instance) {
    instance = new AiCustomProcessor();
    instance.reseedFromLayerKey(layerId);
    cache.set(layerId, instance);
  }
  return instance;
}

/** Drops cached instances for layers that no longer have an enabled 'aiCustom' step — disposes
 * the evicted sandbox first (WASM-heap-backed, not reclaimed by GC alone). */
export function pruneAiCustomProcessorCache(cache: Map<string, AiCustomProcessor>, layers: readonly AiProcessorLayer[]): void {
  const allowed = new Set(layers.filter(layerHasAiProcessor).map((l) => l.id));
  for (const [layerId, instance] of cache) {
    if (!allowed.has(layerId)) {
      instance.dispose();
      cache.delete(layerId);
    }
  }
}

interface AiProcessorParamsLayer extends AiProcessorLayer {
  aiProcessorSource?: string;
  aiProcessorParamSchema?: unknown;
  aiProcessorFont?: string;
  aiProcessorParams?: Record<string, unknown>;
}

/** Awaits every enabled AI-processor layer's compile before the caller starts producing real
 * output frames — same rationale as `warmUpStatefulEffects`: local export needs this, live
 * preview doesn't call it at all (a transient gap there just resolves itself on-screen). */
export async function warmUpAiCustomProcessors(cache: Map<string, AiCustomProcessor>, layers: readonly AiProcessorParamsLayer[]): Promise<void> {
  const tasks: Promise<void>[] = [];
  for (const layer of layers) {
    if (!layerHasAiProcessor(layer)) continue;
    const instance = resolveAiCustomProcessor(cache, layer.id);
    const params = {
      source: layer.aiProcessorSource,
      paramSchema: layer.aiProcessorParamSchema,
      font: layer.aiProcessorFont,
      ...(layer.aiProcessorParams ?? {}),
    };
    tasks.push(instance.warmUp(params));
  }
  await Promise.all(tasks);
}

/**
 * Reserved cache key for the project-level 'aiCustom' step's single scene-wide instance. Kept in
 * its own caller-owned `Map` rather than reusing the per-layer `statefulProcessorCache` above:
 * `pruneAiCustomProcessorCache`'s `allowed` set is built only from real layer ids, so a shared map
 * would have this entry evicted (and its sandbox disposed/recompiled) on every single frame as
 * "belonging to no layer".
 */
export const GLOBAL_AI_PROCESSOR_KEY = 'project';

/** `pruneAiCustomProcessorCache`'s project-scope counterpart — disposes the cached instance once
 * the project-level chain no longer has an enabled 'aiCustom' step. */
export function pruneGlobalAiCustomProcessor(cache: Map<string, AiCustomProcessor>, active: boolean): void {
  if (active) return;
  const instance = cache.get(GLOBAL_AI_PROCESSOR_KEY);
  if (instance) {
    instance.dispose();
    cache.delete(GLOBAL_AI_PROCESSOR_KEY);
  }
}

interface GlobalAiProcessorParams {
  aiProcessorSource?: string;
  aiProcessorParamSchema?: unknown;
  aiProcessorFont?: string;
  aiProcessorParams?: Record<string, unknown>;
}

/** `warmUpAiCustomProcessors`'s project-scope counterpart (local export only, same as that one). */
export async function warmUpGlobalAiCustomProcessor(cache: Map<string, AiCustomProcessor>, processing: GlobalAiProcessorParams, active: boolean): Promise<void> {
  if (!active) return;
  const instance = resolveAiCustomProcessor(cache, GLOBAL_AI_PROCESSOR_KEY);
  await instance.warmUp({
    source: processing.aiProcessorSource,
    paramSchema: processing.aiProcessorParamSchema,
    font: processing.aiProcessorFont,
    ...(processing.aiProcessorParams ?? {}),
  });
}
