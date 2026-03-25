import { SpectrumBars } from './SpectrumBars.js';
import { Waveform } from './Waveform.js';
import { CircularSpectrum } from './CircularSpectrum.js';
import { NeonGridEffect } from './NeonGridEffect.js';
import { HypnoVortex } from './HypnoVortex.js';
import type { BaseEffect } from './BaseEffect.js';
import { ColorSmokeEffect } from './ColorSmokeEffect.js';
import { FireEffect } from './FireEffect.js';
import { TunnelRibbons } from './TunnelRibbons.js';

export type EffectName = 'spectrum' | 'waveform' | 'circular' | 'neongrid' | 'hypnovortex' | 'colorsmoke' | 'fire' | 'tunnelribbons';

// Single instances per runtime (main thread / worker / server process).
export const effectInstances: Record<EffectName, BaseEffect> = {
  spectrum: new SpectrumBars(),
  waveform: new Waveform(),
  circular: new CircularSpectrum(),
  neongrid: new NeonGridEffect(),
  hypnovortex: new HypnoVortex(),
  colorsmoke: new ColorSmokeEffect(),
  fire: new FireEffect(),
  tunnelribbons: new TunnelRibbons(),
};

