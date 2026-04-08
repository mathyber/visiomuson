import type { Layer } from '../api/client.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';

export type LayerKind = 'effect' | 'image' | 'text';

export function createDefaultEffectLayer(id = 'default'): Layer {
  return {
    id,
    layerType: 'effect',
    effect: 'spectrum',
    palette: 'neon',
    opacity: 1,
    blendMode: 'source-over',
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
  };
}

export function createLayerByType(type: LayerKind): Layer {
  const base = { id: crypto.randomUUID(), opacity: 1, transform: { ...DEFAULT_TRANSFORM }, visible: true };
  if (type === 'image') {
    return {
      ...base,
      layerType: 'image',
      blendMode: 'source-over',
      fit: 'contain',
      pulse: false,
      pulseIntensity: 0.3,
    };
  }
  if (type === 'text') {
    return {
      ...base,
      layerType: 'text',
      blendMode: 'source-over',
      text: 'Text',
      fontFamily: 'Arial',
      fontSize: 64,
      fontWeight: 'normal',
      textColor: '#ffffff',
      textAlign: 'center',
      pulse: false,
      pulseIntensity: 0.3,
    };
  }
  return {
    ...base,
    layerType: 'effect',
    blendMode: 'source-over',
    effect: 'spectrum',
    palette: 'neon',
  };
}
