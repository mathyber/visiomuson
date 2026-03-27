import { SpectrumBars } from './SpectrumBars.js';
import { Waveform } from './Waveform.js';
import { CircularSpectrum } from './CircularSpectrum.js';
import { NeonGridEffect } from './NeonGridEffect.js';
import { HypnoVortex } from './HypnoVortex.js';
import type { BaseEffect } from './BaseEffect.js';
import { ColorSmokeEffect } from './ColorSmokeEffect.js';
import { FireEffect } from './FireEffect.js';
import { TunnelRibbons } from './TunnelRibbons.js';
import { GradientFlipEffect } from './GradientFlipEffect.js';

export type EffectName = 'spectrum' | 'waveform' | 'circular' | 'neongrid' | 'hypnovortex' | 'colorsmoke' | 'fire' | 'tunnelribbons' | 'gradientflip';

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
  gradientflip: new GradientFlipEffect(),
};

/** Creates a fresh, isolated effect instance (for previews that must not share state). */
export function createEffectInstance(name: EffectName): BaseEffect {
  switch (name) {
    case 'spectrum':      return new SpectrumBars();
    case 'waveform':      return new Waveform();
    case 'circular':      return new CircularSpectrum();
    case 'neongrid':      return new NeonGridEffect();
    case 'hypnovortex':   return new HypnoVortex();
    case 'colorsmoke':    return new ColorSmokeEffect();
    case 'fire':          return new FireEffect();
    case 'tunnelribbons': return new TunnelRibbons();
    case 'gradientflip':  return new GradientFlipEffect();
  }
}

