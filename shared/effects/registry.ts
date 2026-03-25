import { SpectrumBars } from './SpectrumBars.js';
import { Waveform } from './Waveform.js';
import { CircularSpectrum } from './CircularSpectrum.js';
import { NeonGridEffect } from './NeonGridEffect.js';
import { HypnoVortex } from './HypnoVortex.js';
import type { BaseEffect } from './BaseEffect.js';

export type EffectName = 'spectrum' | 'waveform' | 'circular' | 'neongrid' | 'hypnovortex';

// Single instances per runtime (main thread / worker / server process).
export const effectInstances: Record<EffectName, BaseEffect> = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
  neongrid: new NeonGridEffect(),
  hypnovortex: new HypnoVortex(),
};

export const effectNames: readonly EffectName[] = [
  'spectrum',
  'waveform',
  'circular',
  'neongrid',
  'hypnovortex',
];

