import type { BaseEffect } from './BaseEffect.js';
import {
  STATEFUL_EFFECT_NAMES,
  createEffectInstance,
  effectInstances,
  getEffectDefaults,
  type EffectName,
} from './registry.js';
import { resolveStatefulModuleInstance, pruneStatefulModuleCache } from '../modules/stateCache.js';
import { resolveGeneratorType } from '../modules/resolveGeneratorType.js';
import { resolveLayerOpacity } from '../renderUtils.js';
import type { LayerProcessorInstance } from '../modules/types.js';

/** True if the layer is drawn via the audio-driven effect path (not spectrum/shape/image/text). */
export function layerDrawsAudioEffect(layer: {
  visible?: boolean;
  processors?: LayerProcessorInstance[];
  modules?: { type: string; enabled: boolean }[];
  text?: string;
}): boolean {
  if (layer.visible === false || resolveLayerOpacity(layer) === 0) return false;
  const lt = resolveGeneratorType(layer);
  if (lt === 'spectrum' || lt === 'shape' || lt === 'image') return false;
  if (lt === 'text' || layer.text !== undefined) return false;
  return true;
}

export function resolveEffectInstanceForDraw(
  cache: Map<string, BaseEffect>,
  layerId: string,
  effectName: EffectName,
): BaseEffect {
  return resolveStatefulModuleInstance(
    cache,
    layerId,
    effectName,
    (name) => STATEFUL_EFFECT_NAMES.has(name as EffectName),
    (name) => effectInstances[name as EffectName] ?? effectInstances.waveform,
    (name, lid) => createEffectInstance(name as EffectName, lid),
  );
}

/**
 * Resolves every stateful-effect layer's instance and awaits its `warmUp()` (if it has one)
 * before the caller starts producing real output frames — see `BaseEffect.warmUp`'s doc comment
 * for why this matters specifically for local export/recording, not live preview. A no-op for
 * every effect except ones that actually implement `warmUp` (currently just `AiCustomEffect`).
 */
export async function warmUpStatefulEffects(
  cache: Map<string, BaseEffect>,
  layers: readonly {
    id: string;
    visible?: boolean;
    processors?: LayerProcessorInstance[];
    modules?: { type: string; enabled: boolean }[];
    text?: string;
    effect?: string;
    effectParams?: Record<string, unknown>;
  }[],
): Promise<void> {
  const tasks: Promise<void>[] = [];
  for (const layer of layers) {
    if (!layerDrawsAudioEffect(layer)) continue;
    const effectName = (layer.effect ?? 'waveform') as EffectName;
    if (!STATEFUL_EFFECT_NAMES.has(effectName)) continue;
    const instance = resolveEffectInstanceForDraw(cache, layer.id, effectName);
    if (!instance.warmUp) continue;
    const params = { ...getEffectDefaults(effectName), ...layer.effectParams };
    tasks.push(instance.warmUp(params));
  }
  await Promise.all(tasks);
}

export function pruneStatefulEffectCache(
  cache: Map<string, BaseEffect>,
  layers: readonly {
    id: string;
    visible?: boolean;
    processors?: LayerProcessorInstance[];
    modules?: { type: string; enabled: boolean }[];
    text?: string;
    effect?: string;
  }[],
): void {
  const allowed = new Set<string>();
  for (const layer of layers) {
    if (!layerDrawsAudioEffect(layer)) continue;
    const eName = (layer.effect ?? 'waveform') as EffectName;
    if (STATEFUL_EFFECT_NAMES.has(eName)) {
      allowed.add(`${layer.id}:${eName}`);
    }
  }
  pruneStatefulModuleCache(cache, allowed);
}
