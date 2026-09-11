import type { Layer } from '../api/client.js';
import type { LayerProcessorInstance } from '@shared/modules/types.js';
import { makeGeneratorModule } from '@shared/modules/resolveGeneratorType.js';
import { ensureProcessorEnabled, ensurePluginProcessorParams } from '@shared/modules/resolveProcessorChain.js';
import { BUILTIN_PROCESSOR_REGISTRY, builtinProcessorKinds } from '@shared/modules/processors/builtinRegistry.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from '../visualizer/transform.js';
import { getPaletteNames } from '../visualizer/palettes.js';
import {
  getEffectCategory,
  getEffectDefaults,
  getEffectNamesForRole,
  getEffectSchema,
  isFullscreenEffect,
  type EffectName,
  type ParamDef,
} from '@shared/effects/registry.js';
import {
  getSpectrumDefaults,
  getSpectrumSchema,
  getSpectrumStyleCommonDefaults,
  spectrumStylesForPicker,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import {
  getThreeDEffectSchema,
  threeDEffectNames,
  type ThreeDEffectName,
} from '../visualizer/threeDEffects/registry.js';

const MIN_RANDOM_LAYERS = 2;
const MAX_RANDOM_LAYERS = 6;

/** Rounds to at most 2 decimal places, avoiding trailing float noise like 20.650000000002. */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const k = (n: number) => (n + hue / 30) % 12;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const f = (n: number) => lightness - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (n: number) => Math.round(f(n) * 255).toString(16).padStart(2, '0');
  return `#${toHex(0)}${toHex(8)}${toHex(4)}`;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Biased toward vivid — a mid-saturation color at mid-lightness reads as a dull, muddy/"puke"
 * tone far more often than a genuinely nice muted color, so low saturation is the rare outcome
 * here, not the common one. Floor is raised too: below ~0.55 is where that muddiness starts.
 */
function randomSaturation(): number {
  return round2(0.55 + triangularRandom01(0.8) * 0.45); // 0.55-1.0, peaking around 0.9
}

/** No artificial floor/ceiling on lightness — near-black and near-white are legitimate stops (contrast, depth). */
function randomVividHexColor(hue: number = Math.random() * 360): string {
  const lightness = 0.08 + Math.random() * 0.84;
  return hslToHex(hue, randomSaturation(), lightness);
}

type HarmonyScheme = 'monochromatic' | 'analogous' | 'complementary' | 'splitComplementary' | 'triadic' | 'tetradic';
const HARMONY_SCHEMES: HarmonyScheme[] = ['monochromatic', 'analogous', 'complementary', 'splitComplementary', 'triadic', 'tetradic'];

/** Hue offsets (in degrees) for each classic color-harmony scheme, relative to a random base hue. */
function schemeHueOffsets(scheme: HarmonyScheme): number[] {
  switch (scheme) {
    case 'monochromatic': return [0];
    case 'analogous': return [-30, 0, 30];
    case 'complementary': return [0, 180];
    case 'splitComplementary': return [0, 150, 210];
    case 'triadic': return [0, 120, 240];
    case 'tetradic': return [0, 90, 180, 270];
  }
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * A palette built from an actual color-harmony scheme (analogous/complementary/triadic/…)
 * instead of arbitrary hues, so the colors read as an intentional combination. Lightness is
 * spread from dark to light across the stops — black and white ends are welcome, they give
 * the gradient contrast instead of everything sitting at the same washed-out mid-tone. The
 * lightness steps are shuffled before being assigned, so the darkest stop isn't always
 * `customPalette[0]` (which is what was happening, and reads as "the palette is basically black").
 */
export function randomCustomPalette(): string[] {
  const scheme = HARMONY_SCHEMES[Math.floor(Math.random() * HARMONY_SCHEMES.length)];
  const hueOffsets = schemeHueOffsets(scheme);
  const baseHue = Math.random() * 360;
  const size = 5 + Math.floor(Math.random() * 2);
  const lightnessSteps = shuffleInPlace(Array.from({ length: size }, (_, i) => {
    const t = size === 1 ? 0.5 : i / (size - 1);
    return clamp01(0.1 + t * 0.8 + (Math.random() - 0.5) * 0.08);
  }));
  return Array.from({ length: size }, (_, i) => {
    const hue = (baseHue + hueOffsets[i % hueOffsets.length] + 360) % 360;
    return hslToHex(hue, randomSaturation(), lightnessSteps[i]);
  });
}

/** Samples t in [0,1] from a triangular distribution peaking at `mode` — values cluster near it. */
function triangularRandom01(mode: number): number {
  const u = Math.random();
  return u < mode ? Math.sqrt(u * mode) : 1 - Math.sqrt((1 - u) * (1 - mode));
}

/**
 * Biased toward the effect's own default instead of uniform across the full range — an
 * author-picked default is usually the "sane" value, so extreme min/max should stay rare
 * (e.g. a "max count" param maxing out most of the time looked bad in practice).
 *
 * Many of these ranges are lopsided on purpose (e.g. a size param: default 1.9, min 0.55,
 * max 30 — the high end exists for power users, not for "normal" output) and read as
 * multiplicative/logarithmic rather than linear: a value 40% of the way up a linear range like
 * that is already several times the default and looks huge, even though a *linear* triangular
 * distribution centered near the low end still gives it real odds. So when the range spans a
 * large multiple of itself (max/min >= 8, and min is positive), sample in log space instead —
 * that keeps "visually large" outcomes proportionally rare, not just linearly rare.
 */
function sampleBiasedNumber(min: number, max: number, defaultValue: number): number {
  const range = max - min;
  if (range <= 0) return min;
  if (min > 0 && max / min >= 8) {
    const logMin = Math.log(min);
    const logMax = Math.log(max);
    const logDefault = Math.log(Math.min(Math.max(defaultValue, min), max)); // clamp default into range first
    const mode = clamp01((logDefault - logMin) / (logMax - logMin));
    return Math.exp(logMin + triangularRandom01(mode) * (logMax - logMin));
  }
  const mode = clamp01((defaultValue - min) / range);
  return min + triangularRandom01(mode) * range;
}

function randomParamValue(def: ParamDef): number | boolean | string | null {
  if (def.type === 'number') {
    let value = sampleBiasedNumber(def.min, def.max, def.default);
    if (def.step && def.step > 0) {
      value = def.min + Math.round((value - def.min) / def.step) * def.step;
    }
    return round2(Math.min(def.max, Math.max(def.min, value)));
  }
  if (def.type === 'boolean') return Math.random() < 0.5;
  if (def.type === 'color') return randomVividHexColor();
  // Text content has no sensible "random" value (unlike color/number) — leave it as declared.
  if (def.type === 'text') return def.default;
  // No image the user hasn't picked can be conjured up either — leave it unset.
  if (def.type === 'image') return def.default;
  return def.options[Math.floor(Math.random() * def.options.length)].value;
}

function randomEffectParams(name: EffectName): Record<string, unknown> {
  const schema = getEffectSchema(name);
  if (!schema) return getEffectDefaults(name);
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, randomParamValue(def)]));
}

// adminOnly effects are debug/diagnostic tools (e.g. testeffect, audiofields) — never randomize into them,
// regardless of who clicks the button, since some are known to be heavy/unstable. 'trackinfo'
// (Cover & Track Info) effects are designed around a specific cover-art/track-metadata layout,
// not as general-purpose background/accent visuals — dropping into a random mix looks broken
// (e.g. an empty cover placeholder), so they're excluded from the random picker's pool too.
const NON_ADMIN_EFFECT_NAMES = getEffectNamesForRole('user')
  .filter((name) => getEffectCategory(name) !== 'trackinfo');

/** Randomly either a built-in named palette, or a freshly generated color-harmony palette. */
function randomPaletteChoice(): { palette: string; customPalette?: string[] } {
  if (Math.random() < 0.5) {
    const names = getPaletteNames();
    return { palette: names[Math.floor(Math.random() * names.length)] };
  }
  return { palette: 'custom', customPalette: randomCustomPalette() };
}

// Probabilities per layer. Kept low/conservative on purpose.
const TRANSFORM_CHANCE = 0.4;
const ANIMATION_CHANCE = 0.25;
// Offset ("перемещение") only makes sense on a non-fullscreen effect — nudging a full-frame
// background just reveals canvas edge underneath. Kept rare on top of TRANSFORM_CHANCE.
const OFFSET_CHANCE = 0.2;
// When offset fires, moving both X and Y at once looks like a diagonal fling — rarer than moving
// just one axis, which still reads as a clear, deliberate reposition.
const OFFSET_BOTH_AXES_CHANCE = 0.25;
// Scale change is rare on top of TRANSFORM_CHANCE too — most transformed layers should only get
// mirror/offset, not a zoom.
const SCALE_CHANCE = 0.15;
// Crop is a paired, deliberate half/half split (see createCropLayerPair), fullscreen effects only —
// cutting a centered/anchored graphic in half just looks broken. Rare: it eats two layer slots
// and a bad split reads far worse than a bad transform.
const CROP_PAIR_CHANCE = 0.05;
// A built-in "Прочее…" plugin processor (glitch/vhs/vignette/…, see builtinRegistry.ts) is a
// repeatable slot on top of the 7 fixed steps, so it's sampled separately here — never
// 'aiCustom', which needs an already-saved/global item the random button has no business
// picking. Kept rare and capped at one per layer, same reasoning as the rest of this dressing:
// several piled onto one layer reads as noise, not a stylistic choice.
const PLUGIN_PROCESSOR_CHANCE = 0.18;

/** One randomized built-in plugin instance, params biased toward that kind's own defaults via
 * the same `randomParamValue`/`sampleBiasedNumber` machinery used for effect/spectrum params. */
function randomPluginProcessorInstance(): LayerProcessorInstance {
  const kind = builtinProcessorKinds[Math.floor(Math.random() * builtinProcessorKinds.length)];
  const schema = BUILTIN_PROCESSOR_REGISTRY[kind].params;
  const params = Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, randomParamValue(def)]));
  return { id: crypto.randomUUID(), type: 'plugin', kind, enabled: true, params };
}

// Post-fx (blur/brightness) reads as a stylistic filter over a full-frame background, so it's
// fairly common on fullscreen effects. On a small centered/anchored graphic it just looks like
// that one graphic is oddly blurred or dim, with no context for why — kept very rare there.
const POSTFX_CHANCE_FULLSCREEN = 0.35;
const POSTFX_CHANCE_LOCALIZED = 0.05;
// When post-fx fires, blurring and dimming/brightening at once tends to muddy the layer into
// nothing — one or the other is usually enough, both is the rare case.
const POSTFX_BOTH_CHANCE = 0.3;

// Per-effect weight overrides for the random picker (default weight is 1). 'fire' tends to visually
// dominate/clash with whatever else is in the random mix, so it's picked far less often than the rest.
const EFFECT_WEIGHTS: Partial<Record<EffectName, number>> = {
  fire: 0.03,
  tunnelcity: 0.03,
};

function pickEffectName(matchFullscreen?: boolean): EffectName {
  const pool = matchFullscreen === undefined
    ? NON_ADMIN_EFFECT_NAMES
    : NON_ADMIN_EFFECT_NAMES.filter((name) => isFullscreenEffect(name) === matchFullscreen);
  const weights = pool.map((name) => EFFECT_WEIGHTS[name] ?? 1);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let roll = Math.random() * totalWeight;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/** A displacement with a guaranteed minimum magnitude — never a barely-there nudge that reads as accidental. */
function randomStrongOffset(): number {
  const magnitude = 35 + Math.random() * 30; // 35-65 (% of half-width/height)
  return round2(Math.random() < 0.5 ? -magnitude : magnitude);
}

/** A soft blur with a guaranteed minimum radius — anything under ~2px doesn't read as intentional. */
function randomBlurPx(): number {
  return round2(2 + Math.random() * 8); // 2-10px
}

/** A brightness shift guaranteed to be noticeable (min 0.15 away from neutral), never blown out/black. */
function randomBrightness(): number {
  const delta = 0.15 + Math.random() * 0.35; // 0.15-0.5 away from neutral (1)
  return round2(Math.random() < 0.5 ? 1 - delta : 1 + delta);
}

/** Always at least one of blur/brightness; both together only rarely (see POSTFX_BOTH_CHANCE).
 * Blur and color grade are separate plugin kinds now (`BUILTIN_PROCESSOR_REGISTRY`'s `blur`/
 * `colorGrade` entries, split out of the old combined `postFx`) — returns each half's flat params
 * bag separately, undefined when that half wasn't rolled. */
function randomPostFxPatch(): { blur?: Record<string, number>; colorGrade?: Record<string, number> } {
  const both = Math.random() < POSTFX_BOTH_CHANCE;
  const wantsBlur = both || Math.random() < 0.5;
  const wantsBrightness = both || !wantsBlur;
  return {
    blur: wantsBlur ? { blurPx: randomBlurPx() } : undefined,
    colorGrade: wantsBrightness ? { brightness: randomBrightness() } : undefined,
  };
}

/**
 * Mirroring, an occasional zoom (never shrink), and an occasional nudge — safe on any effect,
 * fullscreen or not. Mirror is skipped when `allowMirror` is false: the crop rect is clipped in
 * the already-mirrored coordinate space, so a mirrored half-crop shows the wrong physical half
 * and breaks the tiling a crop pair (see createCropLayerPair) is meant to produce.
 * Offset (nudging position) only applies when `allowOffset` is true — fullscreen effects just show
 * canvas edge underneath when nudged, so it's reserved for non-fullscreen effects, and rare even then.
 * When it does fire it's a strong, deliberate displacement, not a subtle few percent — a small
 * offset reads as "accidentally bumped" rather than an intentional reposition.
 */
function randomTransformPatch(allowMirror: boolean, allowOffset: boolean): Partial<EffectTransform> {
  const patch: Partial<EffectTransform> = {
    mirrorX: allowMirror && Math.random() < 0.3,
    mirrorY: allowMirror && Math.random() < 0.3,
  };
  if (Math.random() < SCALE_CHANCE) {
    const scale = round2(1 + Math.random() * 0.6); // 1.0-1.6, zoom in only
    patch.scale = scale;
    patch.scaleX = scale;
    patch.scaleY = scale;
  }
  if (allowOffset && Math.random() < OFFSET_CHANCE) {
    // Always move one axis (chosen at random); the other joins in only rarely.
    const moveBoth = Math.random() < OFFSET_BOTH_AXES_CHANCE;
    if (moveBoth || Math.random() < 0.5) patch.offsetX = randomStrongOffset();
    if (moveBoth || patch.offsetX === undefined) patch.offsetY = randomStrongOffset();
  }
  return patch;
}

type CropEdge = 'cropLeft' | 'cropRight' | 'cropTop' | 'cropBottom';

/**
 * Two fullscreen effects sharing the frame, split down the middle — one cropped to its right
 * half, the other cropped to its left half (or top/bottom). Cropping a single layer by itself
 * just blanks half the canvas, so a 50% cut only ever happens as this complementary pair, and
 * only between fullscreen backgrounds — cutting a centered/anchored graphic in half just looks broken.
 * `effect` is expected to already be fullscreen (see the caller in createRandomLayerSet).
 */
function createCropLayerPair(effect: EffectName): [Layer, Layer] {
  const companionEffect = pickEffectName(true);
  const [edgeA, edgeB]: [CropEdge, CropEdge] = Math.random() < 0.5
    ? ['cropRight', 'cropLeft']
    : ['cropBottom', 'cropTop'];
  return [
    buildEffectLayer(effect, { [edgeA]: 0.5 }),
    buildEffectLayer(companionEffect, { [edgeB]: 0.5 }),
  ];
}

type AnimationKind = 'spin' | 'swing' | 'sway' | 'panZoom' | 'pulse';
const NON_PULSE_ANIMATION_KINDS: AnimationKind[] = ['spin', 'swing', 'sway', 'panZoom'];

/**
 * At most one animation per layer, at a gentle amplitude/speed — stacking several looks like
 * static noise. Pulsing (a subtle audio-reactive breathing scale) works fine on a fullscreen
 * effect, but spin/swing/sway/pan-zoom move the whole layer around and just reveal canvas edge
 * underneath a full-frame background, so those are restricted to non-fullscreen effects.
 */
function randomAnimationPatch(fullscreen: boolean): Partial<Layer> {
  const kinds: AnimationKind[] = fullscreen ? ['pulse'] : [...NON_PULSE_ANIMATION_KINDS, 'pulse'];
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  switch (kind) {
    case 'pulse':
      return { pulse: true, pulseIntensity: round2(0.15 + Math.random() * 0.35) };
    case 'spin':
      return { spin: true, spinSpeedDegPerSec: round2(8 + Math.random() * 20) };
    case 'swing':
      return {
        swing: true,
        swingAmplitudeDeg: round2(8 + Math.random() * 20),
        swingSpeedHz: round2(0.2 + Math.random() * 0.8),
      };
    case 'sway':
      return {
        sway: true,
        swayAmplitudeX: round2(3 + Math.random() * 10),
        swayAmplitudeY: round2(3 + Math.random() * 10),
        swaySpeedHz: round2(0.2 + Math.random() * 0.8),
        swayPhase: round2(Math.random() * 360),
      };
    case 'panZoom':
      return {
        panZoom: true,
        panZoomZoomTo: round2(1.05 + Math.random() * 0.2),
        panZoomX: round2((Math.random() - 0.5) * 0.6),
        panZoomY: round2((Math.random() - 0.5) * 0.6),
        panZoomSpeed: round2(0.5 + Math.random() * 1),
      };
  }
}

/**
 * Shared transform/animation/post-fx dressing for any randomized visual layer (effect,
 * spectrum, or 3d) — the "is this laid over the whole frame or a smaller graphic" rules
 * (offset/animation-kind/post-fx strength) don't care which of those three produced the pixels.
 *
 * Under the current processor-chain architecture (see CLAUDE.md), `Layer.processors[]` is opt-in
 * and starts empty — setting `layer.transform`/`cropLeft`/`pulse`/`spin`/etc. alone has no visible
 * effect unless the matching step is also enabled in the chain (`ensureProcessorEnabled`, the same
 * helper on-canvas handles use). So every patch below that actually fires also enables its
 * processor type, added in the fixed stack's canonical order (crop, pulse, transform, layerMotion
 * — `LAYER_PROCESSOR_TYPES`) since chain order is the run order. Blur/color-grade are `'plugin'`
 * kinds, not fixed steps (`BUILTIN_PROCESSOR_REGISTRY`'s `blur`/`colorGrade` entries) —
 * enabled/configured in one go via `ensurePluginProcessorParams` instead.
 */
function randomVisualDressing(fullscreen: boolean, cropPatch: Partial<Record<CropEdge, number>> = {}): Partial<Layer> {
  const allowMirror = Object.keys(cropPatch).length === 0;
  const hasCropPatch = Object.keys(cropPatch).length > 0;
  const hasTransform = Math.random() < TRANSFORM_CHANCE;
  const transformPatch = hasTransform ? randomTransformPatch(allowMirror, !fullscreen) : {};
  const hasAnimation = Math.random() < ANIMATION_CHANCE;
  const animationPatch = hasAnimation ? randomAnimationPatch(fullscreen) : {};
  const isPulse = hasAnimation && 'pulse' in animationPatch;
  const postFxChance = fullscreen ? POSTFX_CHANCE_FULLSCREEN : POSTFX_CHANCE_LOCALIZED;
  const hasPostFx = Math.random() < postFxChance;
  const hasPlugin = Math.random() < PLUGIN_PROCESSOR_CHANCE;

  let processors: Layer['processors'];
  if (hasCropPatch) processors = ensureProcessorEnabled(processors, 'crop');
  if (isPulse) processors = ensureProcessorEnabled(processors, 'pulse');
  if (hasTransform) processors = ensureProcessorEnabled(processors, 'transform');
  if (hasAnimation && !isPulse) processors = ensureProcessorEnabled(processors, 'layerMotion');
  if (hasPostFx) {
    const { blur, colorGrade } = randomPostFxPatch();
    if (blur) processors = ensurePluginProcessorParams(processors, 'blur', blur);
    if (colorGrade) processors = ensurePluginProcessorParams(processors, 'colorGrade', colorGrade);
  }
  // Plugin instances are always appended, never merged into an existing one — same
  // "brand-new instance" behavior as the "Прочее…" picker itself (applyLibraryPick).
  if (hasPlugin) processors = [...(processors ?? []), randomPluginProcessorInstance()];

  return {
    transform: { ...DEFAULT_TRANSFORM, ...transformPatch },
    ...cropPatch,
    ...animationPatch,
    ...(processors ? { processors } : {}),
  };
}

/**
 * One randomized effect layer: random palette and params, always at the cheap 'source-over'
 * blend mode (screen/lighter/multiply force extra compositing work), full opacity (varied
 * separately, at most once per batch — see createRandomLayerSet).
 */
function buildEffectLayer(effect: EffectName, cropPatch: Partial<Record<CropEdge, number>> = {}): Layer {
  const fullscreen = isFullscreenEffect(effect);
  return {
    id: crypto.randomUUID(),
    modules: [makeGeneratorModule('effect')],
    effect,
    ...randomPaletteChoice(),
    effectParams: randomEffectParams(effect),
    blendMode: 'source-over',
    visible: true,
    ...randomVisualDressing(fullscreen, cropPatch),
  };
}

// crossingDetector is a diagnostic-only style hidden from the picker (see SPECTRUM_PICKER_HIDDEN) —
// reuse the same picker-facing list here so the random button never surfaces it either.
const RANDOM_SPECTRUM_STYLES: SpectrumStyle[] = spectrumStylesForPicker();

function pickSpectrumStyle(): SpectrumStyle {
  return RANDOM_SPECTRUM_STYLES[Math.floor(Math.random() * RANDOM_SPECTRUM_STYLES.length)];
}

function randomSpectrumParams(style: SpectrumStyle): Record<string, unknown> {
  const schema = getSpectrumSchema(style);
  if (!schema) return getSpectrumDefaults(style);
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, randomParamValue(def)]));
}

/** One randomized spectrum layer — always fullscreen (a spectrum always fills the whole layer box). */
function buildSpectrumLayer(): Layer {
  const spectrumStyle = pickSpectrumStyle();
  return {
    id: crypto.randomUUID(),
    modules: [makeGeneratorModule('spectrum')],
    spectrumStyle,
    spectrumCommon: getSpectrumStyleCommonDefaults(spectrumStyle),
    ...randomPaletteChoice(),
    spectrumParams: randomSpectrumParams(spectrumStyle),
    blendMode: 'source-over',
    visible: true,
    ...randomVisualDressing(true),
  };
}

function pickThreeDEffectName(): ThreeDEffectName {
  return threeDEffectNames[Math.floor(Math.random() * threeDEffectNames.length)];
}

function randomThreeDParams(name: ThreeDEffectName): Record<string, unknown> {
  const schema = getThreeDEffectSchema(name);
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, randomParamValue(def)]));
}

/** One randomized 3d layer — always fullscreen (the WebGL scene always fills the whole layer box). */
function build3DLayer(): Layer {
  const threeDEffect = pickThreeDEffectName();
  return {
    id: crypto.randomUUID(),
    modules: [makeGeneratorModule('3d')],
    threeDEffect,
    threeDParams: randomThreeDParams(threeDEffect),
    ...randomPaletteChoice(),
    blendMode: 'source-over',
    visible: true,
    ...randomVisualDressing(true),
  };
}

/** One randomized effect layer, for standalone use outside a full batch (e.g. tests/tools). */
export function createRandomEffectLayer(): Layer {
  return buildEffectLayer(pickEffectName());
}

// Per-slot chance of a 3d or spectrum layer instead of a regular 2d effect layer. Kept low —
// these should season the mix, not dominate it. 3d is rarer than spectrum: it's still a
// diagnostic-prototype WebGL path (see CLAUDE.md), heavier to render, and less proven visually.
const THREE_D_LAYER_CHANCE = 0.08;
const SPECTRUM_LAYER_CHANCE = 0.12;

function buildRandomVisualLayer(): Layer {
  const roll = Math.random();
  if (roll < THREE_D_LAYER_CHANCE) return build3DLayer();
  if (roll < THREE_D_LAYER_CHANCE + SPECTRUM_LAYER_CHANCE) return buildSpectrumLayer();
  return buildEffectLayer(pickEffectName());
}

/** A fresh batch of 2-6 randomized effect layers, for a "surprise me" shuffle button. */
export function createRandomLayerSet(): Layer[] {
  const targetCount = MIN_RANDOM_LAYERS + Math.floor(Math.random() * (MAX_RANDOM_LAYERS - MIN_RANDOM_LAYERS + 1));
  // Rolled once per batch, not per slot — a per-slot roll compounds across up to 6 slots and
  // ends up firing far more often than CROP_PAIR_CHANCE suggests.
  let cropPairRemaining = Math.random() < CROP_PAIR_CHANCE ? 1 : 0;
  const layers: Layer[] = [];
  while (layers.length < targetCount) {
    if (cropPairRemaining > 0 && layers.length + 2 <= MAX_RANDOM_LAYERS) {
      layers.push(...createCropLayerPair(pickEffectName(true)));
      cropPairRemaining--;
    } else {
      layers.push(buildRandomVisualLayer());
    }
  }
  // Stacking several partially transparent full-canvas effects forces extra compositing and
  // can hang the browser, so at most one layer per batch gets a reduced opacity.
  const varied = layers[Math.floor(Math.random() * layers.length)];
  varied.processors = ensurePluginProcessorParams(varied.processors, 'opacity', { opacity: round2(0.55 + Math.random() * 0.45) });
  return layers;
}
