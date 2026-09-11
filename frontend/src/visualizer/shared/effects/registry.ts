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
import { getPalette, type PaletteName } from '../../palettes.js';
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
import { rotatingCubeEffectDefinition } from './RotatingCubeEffect.js';
import { particleCascadeEffectDefinition } from './ParticleCascadeEffect.js';
import { starburstRingEffectDefinition } from './StarburstRingEffect.js';
import { coronaPulseEffectDefinition } from './CoronaPulseEffect.js';
import { edgePulseEffectDefinition } from './EdgePulseEffect.js';
import { flyingCubesEffectDefinition } from './FlyingCubesEffect.js';
import { hexSpectrumEffectDefinition } from './HexSpectrumEffect.js';
import { matrixBarsEffectDefinition } from './MatrixBarsEffect.js';
import { spikeFieldEffectDefinition } from './SpikeFieldEffect.js';
import { hypnoBurstEffectDefinition } from './HypnoBurstEffect.js';
import { frostWebEffectDefinition } from './FrostWebEffect.js';
import { laserBurstEffectDefinition } from './LaserBurstEffect.js';
import { laserSunburstEffectDefinition } from './LaserSunburstEffect.js';
import { beatExplosionEffectDefinition } from './BeatExplosionEffect.js';
import { squareVortexEffectDefinition } from './SquareVortexEffect.js';
import { shardBurstEffectDefinition } from './ShardBurstEffect.js';
import { blazeShardsEffectDefinition } from './BlazeShardsEffect.js';
import { starMeshEffectDefinition } from './StarMeshEffect.js';
import { slashBarsEffectDefinition } from './SlashBarsEffect.js';
import { snowflakesEffectDefinition } from './SnowflakesEffect.js';
import { fracturePlaneEffectDefinition } from './FracturePlaneEffect.js';
import { emberRingsEffectDefinition } from './EmberRingsEffect.js';
import { radialBlastEffectDefinition } from './RadialBlastEffect.js';
import { gridBurstEffectDefinition } from './GridBurstEffect.js';
import { gridShardsEffectDefinition } from './GridShardsEffect.js';
import { ringFractureEffectDefinition } from './RingFractureEffect.js';
import { voltageLinesEffectDefinition } from './VoltageLinesEffect.js';
import { pulseWavesEffectDefinition } from './PulseWavesEffect.js';
import { diagonalShardsEffectDefinition } from './DiagonalShardsEffect.js';
import { chromaWheelEffectDefinition } from './ChromaWheelEffect.js';
import { supernovaEffectDefinition } from './SupernovaEffect.js';
import { emberRibbonsEffectDefinition } from './EmberRibbonsEffect.js';
import { silkWavesEffectDefinition } from './SilkWavesEffect.js';
import { coolCircleEffectDefinition } from './CoolCircleEffect.js';
import { nebulaFilamentsEffectDefinition } from './NebulaFilamentsEffect.js';
import { shimmerRibbonsEffectDefinition } from './ShimmerRibbonsEffect.js';
import { heartFieldEffectDefinition } from './HeartFieldEffect.js';
import { crimsonPulseEffectDefinition } from './CrimsonPulseEffect.js';
import { coverRevealEffectDefinition } from './CoverRevealEffect.js';
import { caseFileCoverEffectDefinition } from './CaseFileCoverEffect.js';
import { minimalCoverEffectDefinition } from './MinimalCoverEffect.js';
import { confettiBurstEffectDefinition } from './ConfettiBurstEffect.js';
import { spikyBarsEffectDefinition } from './SpikyBarsEffect.js';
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
  rotatingcube: rotatingCubeEffectDefinition,
  particlecascade: particleCascadeEffectDefinition,
  starburstring: starburstRingEffectDefinition,
  coronapulse: coronaPulseEffectDefinition,
  edgepulse: edgePulseEffectDefinition,
  flyingcubes: flyingCubesEffectDefinition,
  hexspectrum: hexSpectrumEffectDefinition,
  matrixbars: matrixBarsEffectDefinition,
  spikefield: spikeFieldEffectDefinition,
  hypnoburst: hypnoBurstEffectDefinition,
  frostweb: frostWebEffectDefinition,
  laserburst: laserBurstEffectDefinition,
  lasersunburst: laserSunburstEffectDefinition,
  beatexplosion: beatExplosionEffectDefinition,
  squarevortex: squareVortexEffectDefinition,
  shardburst: shardBurstEffectDefinition,
  blazeshards: blazeShardsEffectDefinition,
  starmesh: starMeshEffectDefinition,
  slashbars: slashBarsEffectDefinition,
  snowflakes: snowflakesEffectDefinition,
  fire: fireEffectDefinition,
  fractureplane: fracturePlaneEffectDefinition,
  emberrings: emberRingsEffectDefinition,
  radialblast: radialBlastEffectDefinition,
  gridburst: gridBurstEffectDefinition,
  gridshards: gridShardsEffectDefinition,
  ringfracture: ringFractureEffectDefinition,
  voltagelines: voltageLinesEffectDefinition,
  pulsewaves: pulseWavesEffectDefinition,
  diagonalshards: diagonalShardsEffectDefinition,
  chromawheel: chromaWheelEffectDefinition,
  supernova: supernovaEffectDefinition,
  emberribbons: emberRibbonsEffectDefinition,
  silkwaves: silkWavesEffectDefinition,
  coolcircle: coolCircleEffectDefinition,
  nebulafilaments: nebulaFilamentsEffectDefinition,
  shimmerribbons: shimmerRibbonsEffectDefinition,
  heartfield: heartFieldEffectDefinition,
  crimsonpulse: crimsonPulseEffectDefinition,
  coverreveal: coverRevealEffectDefinition,
  casefilecover: caseFileCoverEffectDefinition,
  minimalcover: minimalCoverEffectDefinition,
  confettiburst: confettiBurstEffectDefinition,
  spikybars: spikyBarsEffectDefinition,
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
  'particles', 'weather', 'radial', 'field', 'signal', 'perspective', 'light', 'beat', 'overlay', 'trackinfo',
];

export const EFFECT_CATEGORY_LABELS: Record<EffectCategory, L10n> = {
  particles: { en: 'Particles', ru: 'Частицы' },
  weather: { en: 'Weather & Elements', ru: 'Погода и стихии' },
  radial: { en: 'Circular Patterns', ru: 'Круговые узоры' },
  field: { en: 'Field', ru: 'Поле' },
  signal: { en: 'Signal', ru: 'Сигнал' },
  perspective: { en: 'Perspective', ru: 'Перспектива' },
  light: { en: 'Light & Lasers', ru: 'Свет и лазеры' },
  beat: { en: 'Beat Flashes', ru: 'Бит-вспышки' },
  overlay: { en: 'Overlays', ru: 'Оверлеи' },
  trackinfo: { en: 'Cover & Track Info', ru: 'Обложка и текст' },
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

/** True for a built-in effect that reads `params.aiFont` (the same reserved key AI effects use)
 * to draw text — see EffectDefinition.usesFont. Gates showing EffectFontSection for it. */
export function effectUsesFont(name: EffectName): boolean {
  return EFFECT_REGISTRY[name].usesFont === true;
}

export function getEffectSpectrumCommonDefaults(name: EffectName): Required<SpectrumCommonSettings> | undefined {
  if (!effectUsesSpectrum(name)) return undefined;
  return getSpectrumCommonDefaults(EFFECT_REGISTRY[name].spectrumCommonDefaults);
}

export function getEffectSpectrumCommonSchema(name: EffectName): ParamSchema | undefined {
  if (!effectUsesSpectrum(name)) return undefined;
  return SPECTRUM_COMMON_SCHEMA;
}

/** What `EffectDefinition.defaultPalette` (and an AI-generated effect's own equivalent suggestion —
 * see AiEffectPromptSection.tsx/layerFactories.ts) actually stores: either a built-in palette name,
 * or a bespoke set of hex colors. Generic (not EffectName-keyed) so the same resolution logic
 * covers both a hand-written effect's static definition and a saved/global AI effect's per-record
 * suggestion. */
export type PaletteSpec = PaletteName | string[];

/** `palette`/`customPalette` fields a brand-new layer taking on this spec should start with. Falls
 * back to the 'neon' named palette when there's no opinion (`undefined`). An array spec becomes
 * `palette: 'custom'` + that array; `customPalette` is explicitly `undefined` in the named-palette
 * branch so spreading this into a layer patch clears any leftover custom colors from before (see
 * EffectLayerPanel.tsx's onSelectEffect/onSelectSavedEffect/onSelectGlobalEffect). */
export function resolvePaletteSpec(spec: PaletteSpec | undefined): { palette: string; customPalette: string[] | undefined } {
  if (Array.isArray(spec)) return { palette: 'custom', customPalette: [...spec] };
  return { palette: spec ?? 'neon', customPalette: undefined };
}

/** True when `palette`/`customPalette` still exactly match this spec — i.e. the user hasn't
 * touched the palette picker since the layer took on it. Used to decide whether switching
 * effects should also swap the palette (see EffectLayerPanel.tsx). */
export function isOnDefaultPalette(spec: PaletteSpec | undefined, palette: string | undefined, customPalette: string[] | undefined): boolean {
  if (Array.isArray(spec)) {
    return palette === 'custom' && !!customPalette
      && customPalette.length === spec.length
      && customPalette.every((c, i) => c === spec[i]);
  }
  return palette === (spec ?? 'neon') && !customPalette;
}

/** This spec resolved to actual hex colors — for previews (the picker modal) that need to show
 * what the default looks like without touching a layer's own fields. */
export function resolvePaletteColors(spec: PaletteSpec | undefined): string[] {
  return Array.isArray(spec) ? spec : getPalette(spec ?? 'neon');
}

export function getEffectDefaultPalettePatch(name: EffectName): { palette: string; customPalette: string[] | undefined } {
  return resolvePaletteSpec(EFFECT_REGISTRY[name].defaultPalette);
}

export function isOnEffectDefaultPalette(name: EffectName, palette: string | undefined, customPalette: string[] | undefined): boolean {
  return isOnDefaultPalette(EFFECT_REGISTRY[name].defaultPalette, palette, customPalette);
}

/** This effect's default palette resolved to actual hex colors — for previews (the picker modal)
 * that need to show what the default looks like without touching a layer's own fields. */
export function getEffectDefaultPaletteColors(name: EffectName): string[] {
  return resolvePaletteColors(EFFECT_REGISTRY[name].defaultPalette);
}
