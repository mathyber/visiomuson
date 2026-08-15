import { waveformEffectDefinition } from './Waveform.js';
import { neonGridEffectDefinition } from './NeonGridEffect.js';
import { hypnoVortexEffectDefinition } from './HypnoVortex.js';
import type { BaseEffect } from './BaseEffect.js';
export type { EffectParams } from './BaseEffect.js';
import { colorSmokeEffectDefinition } from './ColorSmokeEffect.js';
import { fireEffectDefinition } from './FireEffect.js';
import { tunnelRibbonsEffectDefinition } from './TunnelRibbons.js';
import { testEffectDefinition } from './TestEffect.js';
import { audioFieldsDemoEffectDefinition } from './AudioFieldsDemoEffect.js';
import { renderDiagnosticsEffectDefinition } from './RenderDiagnostics.js';
import { auroraBloomEffectDefinition } from './AuroraBloom.js';
import { neonOrbitalEffectDefinition } from './NeonOrbitalEffect.js';
import { heartPulseDefinition } from './HeartPulseEffect.js';
import { pulseHaloEffectDefinition } from './PulseHaloEffect.js';
import type { EffectDefinition, EffectCategory, L10n, ParamSchema } from './definitions.js';
import { crossingGradientMirrorEffectDefinition } from './CrossingGradientMirrorEffect.js';
import { getSpectrumCommonDefaults, SPECTRUM_COMMON_SCHEMA, type SpectrumCommonSettings } from '../spectrum/common.js';
import { paletteBlinkEffectDefinition } from './PaletteBlinkEffect.js';
import { randomShapesEffectDefinition } from './RandomShapesEffect.js';
import { snowEffectDefinition } from './SnowEffect.js';
import { laserFanEffectDefinition } from './LaserFanEffect.js';
import { laserBeamsEffectDefinition } from './LaserBeamsEffect.js';
import { prismCurtainEffectDefinition } from './PrismCurtainEffect.js';
import { mandalaEffectDefinition } from './MandalaEffect.js';
import { lightningEffectDefinition } from './LightningEffect.js';
import { cloudsEffectDefinition } from './CloudsEffect.js';
import { rainEffectDefinition } from './RainEffect.js';
import { shockwaveEffectDefinition } from './ShockwaveEffect.js';
import { glitchEffectDefinition } from './GlitchEffect.js';
import { starfieldEffectDefinition } from './StarfieldEffect.js';
import { flyingRibbonsEffectDefinition } from './FlyingRibbonsEffect.js';
import { fireworksEffectDefinition } from './FireworksEffect.js';
import { kaleidoscopeEffectDefinition } from './KaleidoscopeEffect.js';
import { wireframe3DEffectDefinition } from './Wireframe3DEffect.js';
import { circuitTracesEffectDefinition } from './CircuitTracesEffect.js';
import { vinylTurntableEffectDefinition } from './VinylTurntableEffect.js';
import { bubblesEffectDefinition } from './BubblesEffect.js';
import { firefliesEffectDefinition } from './FirefliesEffect.js';
import { liquidBlobEffectDefinition } from './LiquidBlobEffect.js';
import { dropZoneEffectDefinition } from './DropZoneEffect.js';
import { tonalCometEffectDefinition } from './TonalCometEffect.js';
import { gridTunnelEffectDefinition } from './GridTunnelEffect.js';
import { tunnelCityEffectDefinition } from './TunnelCityEffect.js';
import { filmGrainEffectDefinition } from './FilmGrainEffect.js';
import { dustScratchesEffectDefinition } from './DustScratchesEffect.js';
import { aiCustomEffectDefinition } from './aiSandbox/AiCustomEffect.js';
export type { Bias, EffectCategory, EffectDefinition, L10n, ParamDef, ParamSchema } from './definitions.js';

/**
 * Single source of truth for all effects.
 *
 * To add a new effect:
 *   1. Create the class and export its definition from `shared/effects/MyEffect.ts`
 *   2. Import that definition here and add one registry entry
 *
 * Everything else is derived automatically:
 *   - EffectName union type
 *   - effectInstances / createEffectInstance
 *   - /api/config effects list (index.ts)
 *   - STATEFUL_EFFECT_NAMES for local export preroll
 *   - UI effect picker with icons, labels, audio biasing (Sidebar/EffectPickerModal)
 */
function reg<const T extends Record<string, EffectDefinition>>(r: T): { [K in keyof T]: EffectDefinition } {
  return r;
}

export const EFFECT_REGISTRY = reg({
  waveform: waveformEffectDefinition,
  neongrid: neonGridEffectDefinition,
  hypnovortex: hypnoVortexEffectDefinition,
  colorsmoke: colorSmokeEffectDefinition,
  fire: fireEffectDefinition,
  tunnelribbons: tunnelRibbonsEffectDefinition,
  testeffect: testEffectDefinition,
  audiofields: audioFieldsDemoEffectDefinition,
  renderdiagnostics: renderDiagnosticsEffectDefinition,
  aurorabloom: auroraBloomEffectDefinition,
  neonorbital: neonOrbitalEffectDefinition,
  heartpulse: heartPulseDefinition,
  pulsehalo: pulseHaloEffectDefinition,
  beatgradientmirror: crossingGradientMirrorEffectDefinition,
  paletteblink: paletteBlinkEffectDefinition,
  snow: snowEffectDefinition,
  randomshapes: randomShapesEffectDefinition,
  laserfan: laserFanEffectDefinition,
  laserbeams: laserBeamsEffectDefinition,
  prismcurtain: prismCurtainEffectDefinition,
  mandala: mandalaEffectDefinition,
  lightning: lightningEffectDefinition,
  clouds: cloudsEffectDefinition,
  rain: rainEffectDefinition,
  shockwave: shockwaveEffectDefinition,
  glitch: glitchEffectDefinition,
  starfield: starfieldEffectDefinition,
  flyingribbons: flyingRibbonsEffectDefinition,
  fireworks: fireworksEffectDefinition,
  kaleidoscope: kaleidoscopeEffectDefinition,
  wireframe3d: wireframe3DEffectDefinition,
  circuittraces: circuitTracesEffectDefinition,
  vinylturntable: vinylTurntableEffectDefinition,
  bubbles: bubblesEffectDefinition,
  fireflies: firefliesEffectDefinition,
  liquidblob: liquidBlobEffectDefinition,
  dropzone: dropZoneEffectDefinition,
  tonalcomet: tonalCometEffectDefinition,
  gridtunnel: gridTunnelEffectDefinition,
  tunnelcity: tunnelCityEffectDefinition,
  filmgrain: filmGrainEffectDefinition,
  dustscratches: dustScratchesEffectDefinition,
  aicustom: aiCustomEffectDefinition,
});

export type EffectName = keyof typeof EFFECT_REGISTRY;

/** Ordered list of all effect names; order determines display order in the UI. */
export const effectNames = Object.keys(EFFECT_REGISTRY) as EffectName[];

/** Ordered list of effects visible for the provided UI role. */
export function getEffectNamesForRole(role: 'user' | 'admin' | null | undefined): EffectName[] {
  if (role === 'admin') return [...effectNames];
  return effectNames.filter((name) => !EFFECT_REGISTRY[name].adminOnly);
}

/** Display order for category sections in the effect picker. */
export const EFFECT_CATEGORY_ORDER: EffectCategory[] = [
  'spectrum', 'geometry', 'particles', 'light', 'beat', 'perspective', 'overlay',
];

export const EFFECT_CATEGORY_LABELS: Record<EffectCategory, L10n> = {
  spectrum: { en: 'Spectrum & Waveform', ru: 'Спектр и форма волны' },
  geometry: { en: 'Geometry & Patterns', ru: 'Геометрия и паттерны' },
  particles: { en: 'Particles & Weather', ru: 'Частицы и погода' },
  light: { en: 'Light & Lasers', ru: 'Свет и лазеры' },
  beat: { en: 'Beat Flashes', ru: 'Бит-вспышки' },
  perspective: { en: 'Perspective', ru: 'Перспектива' },
  overlay: { en: 'Overlays', ru: 'Оверлеи' },
};

export function getEffectCategory(name: EffectName): EffectCategory | undefined {
  return EFFECT_REGISTRY[name].category;
}

/** True when the effect draws edge-to-edge across the whole canvas, vs. a centered/anchored graphic. */
export function isFullscreenEffect(name: EffectName): boolean {
  return EFFECT_REGISTRY[name].fullscreen === true;
}

/** Effects with internal state that need local export preroll. */
export const STATEFUL_EFFECT_NAMES: ReadonlySet<EffectName> = new Set(
  effectNames.filter((name) => EFFECT_REGISTRY[name].stateful),
);

/**
 * One shared instance per effect type (stateless draws).
 * Stateful effects must use `createEffectInstance` per layer — see `perLayerStatefulEffects.ts`.
 */
export const effectInstances: Record<EffectName, BaseEffect> = Object.fromEntries(
  effectNames.map((name) => [name, new EFFECT_REGISTRY[name].ctor()]),
) as Record<EffectName, BaseEffect>;

/** Creates a fresh, isolated effect instance (previews and per-layer stateful draws). */
export function createEffectInstance(name: EffectName, stableLayerKey?: string): BaseEffect {
  const inst = new EFFECT_REGISTRY[name].ctor();
  if (stableLayerKey) {
    inst.reseedFromLayerKey(stableLayerKey);
  }
  return inst;
}

/**
 * Returns the default param values for an effect, derived from its ParamSchema.
 * Call this in render contexts and merge with layer.effectParams to get the final params.
 *
 * @example
 *   const params = { ...getEffectDefaults(effectName), ...layer.effectParams };
 *   effect.draw(ctx, data, w, h, palette, params);
 */
export function getEffectDefaults(name: EffectName): Record<string, unknown> {
  const schema = EFFECT_REGISTRY[name].params;
  if (!schema) return {};
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, def.default]));
}

/** Returns the ParamSchema for an effect, or undefined if it has no custom params. */
export function getEffectSchema(name: EffectName): ParamSchema | undefined {
  return EFFECT_REGISTRY[name].params;
}

export function effectUsesSpectrum(name: EffectName): boolean {
  return EFFECT_REGISTRY[name].usesSpectrum === true;
}

export function getEffectSpectrumCommonDefaults(name: EffectName): Required<SpectrumCommonSettings> | undefined {
  if (!effectUsesSpectrum(name)) return undefined;
  return getSpectrumCommonDefaults(EFFECT_REGISTRY[name].spectrumCommonDefaults);
}

export function getEffectSpectrumCommonSchema(name: EffectName): ParamSchema | undefined {
  if (!effectUsesSpectrum(name)) return undefined;
  return SPECTRUM_COMMON_SCHEMA;
}
