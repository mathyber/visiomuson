import type { EffectName } from '@shared/effects/registry.js';
import type { SpectrumStyle } from '@shared/spectrum/registry.js';
import type { ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';

/** Identifies any item the visual picker can show — split out from AddVisualLayerModal.tsx so
 * pure helpers here (no React) can be shared with addVisualStarterList.ts/recentEffects.ts
 * without those modules importing the component itself (would create an import cycle, since
 * AddVisualLayerModal.tsx also needs the starter list / recent-effects helpers). */
export type AddVisualKey = `effect:${EffectName}` | `spectrum:${SpectrumStyle}` | `3d:${ThreeDEffectName}` | `saved:${string}` | `global:${string}`;

export function effectVisualKey(name: EffectName): AddVisualKey {
  return `effect:${name}`;
}

export function spectrumVisualKey(style: SpectrumStyle): AddVisualKey {
  return `spectrum:${style}`;
}

export function threeDVisualKey(name: ThreeDEffectName): AddVisualKey {
  return `3d:${name}`;
}

export function savedEffectVisualKey(id: string): AddVisualKey {
  return `saved:${id}`;
}

export function globalEffectVisualKey(id: string): AddVisualKey {
  return `global:${id}`;
}

export function parseKey(item: AddVisualKey): ['effect', EffectName] | ['spectrum', SpectrumStyle] | ['3d', ThreeDEffectName] | ['saved', string] | ['global', string] {
  const sep = item.indexOf(':');
  const kind = item.slice(0, sep) as 'effect' | 'spectrum' | '3d' | 'saved' | 'global';
  const name = item.slice(sep + 1);
  if (kind === 'spectrum') return ['spectrum', name as SpectrumStyle];
  if (kind === '3d') return ['3d', name as ThreeDEffectName];
  if (kind === 'saved') return ['saved', name];
  if (kind === 'global') return ['global', name];
  return ['effect', name as EffectName];
}
