import { ProcessorModule, type LayerProcessorInstance } from '../types.js';
import { resolveStatefulModuleInstance, pruneStatefulModuleCache } from '../stateCache.js';
import { AiCustomProcessor } from './AiCustomProcessor.js';
import { BUILTIN_PROCESSOR_REGISTRY, isBuiltinProcessorKind } from './builtinRegistry.js';

export type PluginProcessorCache = Map<string, ProcessorModule>;

/** Reserved scope id for the project-level chain's plugin instances — both per-layer and
 * project-level chains now share one cache/one resolver, keyed by `${scopeId}:${instance.id}`; a
 * layer uses its own real id as scopeId, the project scope uses this constant instead (replacing
 * yesterday's bespoke `GLOBAL_AI_PROCESSOR_KEY`/separate-cache mechanism). */
export const PROJECT_PLUGIN_SCOPE = '__project__';

/** A no-op fallback for an unrecognized `kind` (e.g. a built-in later removed from the registry,
 * or corrupted data) — passes `input` through unchanged rather than throwing and aborting the
 * whole render, same defensive posture as every other processor's own "nothing to do" fast path. */
class PassthroughProcessor extends ProcessorModule {
  readonly name = 'passthrough';
  process(input: CanvasImageSource, output: import('../../canvas.js').Ctx2D, width: number, height: number): void {
    output.drawImage(input, 0, 0, width, height);
  }
}

function createPluginProcessor(kind: string): ProcessorModule {
  if (kind === 'aiCustom') return new AiCustomProcessor();
  if (isBuiltinProcessorKind(kind)) return new BUILTIN_PROCESSOR_REGISTRY[kind].ctor();
  return new PassthroughProcessor();
}

/**
 * Resolves (creating + caching if needed) the actual `ProcessorModule` instance for one
 * `PluginProcessorInstance` — the plugin-slot counterpart of `perLayerStatefulEffects.ts`'s
 * `resolveEffectInstanceForDraw`, built on the exact same generic `stateCache.ts` mechanism (no
 * changes needed there). Every plugin instance always gets its own dedicated cached instance (the
 * `isStateful` callback always returns true) — simplest safe default: avoids ever having to
 * correctly classify a future built-in as stateful-or-not, at the cost of a few bytes for the
 * genuinely stateless ones (VHS, Vignette) that would have been fine sharing one singleton.
 */
export function resolvePluginProcessorInstance(
  cache: PluginProcessorCache,
  scopeId: string,
  kind: string,
  instanceId: string,
): ProcessorModule {
  return resolveStatefulModuleInstance(
    cache,
    scopeId,
    instanceId,
    () => true,
    () => createPluginProcessor(kind),
    () => createPluginProcessor(kind),
  );
}

/**
 * Which palette a plugin instance's `process()` actually receives as `params.palette` — the
 * layer/project fallback chain's `fallbackPalette` normally, or the instance's own
 * `params.customPalette` when `params.useCustomPalette` is on (see `ProcessorPaletteSection.tsx`'s
 * doc comment for the full picture: that component writes those two reserved keys, this function is
 * the other end that reads them). Centralized here instead of duplicated across both engines' ×
 * (per-layer, project-level, single-layer-thumbnail) call sites.
 */
export function resolvePluginPalette(instanceParams: Record<string, unknown>, fallbackPalette: string[]): string[] {
  const customPalette = instanceParams.customPalette;
  if (instanceParams.useCustomPalette === true && Array.isArray(customPalette) && customPalette.length > 0) {
    return customPalette as string[];
  }
  return fallbackPalette;
}

/** Drops cached instances for plugin steps no longer enabled anywhere (layer removed/hidden,
 * project step disabled, or the step itself removed from `processors[]`) — mirrors
 * `pruneStatefulEffectCache`'s shape, just spanning both the per-layer loop and the project-level
 * chain in one pass since they now share this one cache. */
export function prunePluginProcessorCache(
  cache: PluginProcessorCache,
  layers: readonly { id: string; processors?: readonly LayerProcessorInstance[] }[],
  projectProcessors: readonly LayerProcessorInstance[] | undefined,
): void {
  const allowed = new Set<string>();
  for (const layer of layers) {
    for (const inst of layer.processors ?? []) {
      if (inst.type === 'plugin' && inst.enabled) allowed.add(`${layer.id}:${inst.id}`);
    }
  }
  for (const inst of projectProcessors ?? []) {
    if (inst.type === 'plugin' && inst.enabled) allowed.add(`${PROJECT_PLUGIN_SCOPE}:${inst.id}`);
  }
  pruneStatefulModuleCache(cache, allowed);
}

/** Awaits every enabled plugin instance's `warmUp()` (if it has one) before the caller starts
 * producing real output frames — local-export-only, same rationale as `warmUpStatefulEffects`. */
export async function warmUpPluginProcessors(
  cache: PluginProcessorCache,
  layers: readonly { id: string; processors?: readonly LayerProcessorInstance[] }[],
  projectProcessors: readonly LayerProcessorInstance[] | undefined,
): Promise<void> {
  const tasks: Promise<void>[] = [];
  const warm = (scopeId: string, inst: LayerProcessorInstance) => {
    if (inst.type !== 'plugin' || !inst.enabled) return;
    const instance = resolvePluginProcessorInstance(cache, scopeId, inst.kind, inst.id);
    if (!instance.warmUp) return;
    tasks.push(instance.warmUp(inst.params));
  };
  for (const layer of layers) for (const inst of layer.processors ?? []) warm(layer.id, inst);
  for (const inst of projectProcessors ?? []) warm(PROJECT_PLUGIN_SCOPE, inst);
  await Promise.all(tasks);
}
