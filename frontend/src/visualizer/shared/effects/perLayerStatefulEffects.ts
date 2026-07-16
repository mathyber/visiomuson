import type { BaseEffect } from './BaseEffect.js';
import {
  STATEFUL_EFFECT_NAMES,
  createEffectInstance,
  effectInstances,
  type EffectName,
} from './registry.js';
import { resolveStatefulModuleInstance, pruneStatefulModuleCache } from '../modules/stateCache.js';
import { resolveGeneratorType } from '../modules/resolveGeneratorType.js';

/** True if the layer is drawn via the audio-driven effect path (not spectrum/shape/image/text). */
export function layerDrawsAudioEffect(layer: {
  visible?: boolean;
  opacity?: number;
  modules?: { type: string; enabled: boolean }[];
  text?: string;
}): boolean {
  if (layer.visible === false || layer.opacity === 0) return false;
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

export function pruneStatefulEffectCache(
  cache: Map<string, BaseEffect>,
  layers: readonly {
    id: string;
    visible?: boolean;
    opacity?: number;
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
