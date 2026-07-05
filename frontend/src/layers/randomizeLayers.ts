import type { Layer } from '../api/client.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import { getPaletteNames } from '../visualizer/palettes.js';
import {
  getEffectDefaults,
  getEffectNamesForRole,
  getEffectSchema,
  type EffectName,
  type ParamDef,
} from '@shared/effects/registry.js';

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

/** No artificial floor/ceiling here — near-black and near-white are legitimate stops (contrast, depth). */
function randomVividHexColor(hue: number = Math.random() * 360): string {
  const saturation = 0.35 + Math.random() * 0.65;
  const lightness = 0.08 + Math.random() * 0.84;
  return hslToHex(hue, saturation, lightness);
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

/**
 * A palette built from an actual color-harmony scheme (analogous/complementary/triadic/…)
 * instead of arbitrary hues, so the colors read as an intentional combination. Lightness is
 * spread from dark to light across the stops — black and white ends are welcome, they give
 * the gradient contrast instead of everything sitting at the same washed-out mid-tone.
 */
function randomCustomPalette(): string[] {
  const scheme = HARMONY_SCHEMES[Math.floor(Math.random() * HARMONY_SCHEMES.length)];
  const hueOffsets = schemeHueOffsets(scheme);
  const baseHue = Math.random() * 360;
  const size = 5 + Math.floor(Math.random() * 2);
  return Array.from({ length: size }, (_, i) => {
    const hue = (baseHue + hueOffsets[i % hueOffsets.length] + 360) % 360;
    const t = size === 1 ? 0.5 : i / (size - 1);
    const lightness = clamp01(0.1 + t * 0.8 + (Math.random() - 0.5) * 0.08);
    const saturation = clamp01(0.55 + Math.random() * 0.4);
    return hslToHex(hue, saturation, lightness);
  });
}

function randomParamValue(def: ParamDef): number | boolean | string {
  if (def.type === 'number') {
    let value = def.min + Math.random() * (def.max - def.min);
    if (def.step && def.step > 0) {
      value = def.min + Math.round((value - def.min) / def.step) * def.step;
    }
    return round2(Math.min(def.max, Math.max(def.min, value)));
  }
  if (def.type === 'boolean') return Math.random() < 0.5;
  if (def.type === 'color') return randomVividHexColor();
  return def.options[Math.floor(Math.random() * def.options.length)].value;
}

function randomEffectParams(name: EffectName): Record<string, unknown> {
  const schema = getEffectSchema(name);
  if (!schema) return getEffectDefaults(name);
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, randomParamValue(def)]));
}

// adminOnly effects are debug/diagnostic tools (e.g. testeffect, audiofields) — never randomize into them,
// regardless of who clicks the button, since some are known to be heavy/unstable.
const NON_ADMIN_EFFECT_NAMES = getEffectNamesForRole('user');

/** Randomly either a built-in named palette, or a freshly generated color-harmony palette. */
function randomPaletteChoice(): { palette: string; customPalette?: string[] } {
  if (Math.random() < 0.5) {
    const names = getPaletteNames();
    return { palette: names[Math.floor(Math.random() * names.length)] };
  }
  return { palette: 'custom', customPalette: randomCustomPalette() };
}

/**
 * One randomized effect layer: random effect type, palette and params, always at the
 * cheap 'source-over' blend mode (screen/lighter/multiply force extra compositing work).
 * Opacity is only randomized when `varyOpacity` is true — stacking several partially
 * transparent full-canvas effects forces extra compositing and can hang the browser,
 * so at most one layer per random batch gets a reduced opacity.
 */
export function createRandomEffectLayer(varyOpacity: boolean): Layer {
  const effect = NON_ADMIN_EFFECT_NAMES[Math.floor(Math.random() * NON_ADMIN_EFFECT_NAMES.length)];
  return {
    id: crypto.randomUUID(),
    layerType: 'effect',
    effect,
    ...randomPaletteChoice(),
    effectParams: randomEffectParams(effect),
    opacity: varyOpacity ? round2(0.55 + Math.random() * 0.45) : 1,
    blendMode: 'source-over',
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
  };
}

/** A fresh batch of 2-6 randomized effect layers, for a "surprise me" shuffle button. */
export function createRandomLayerSet(): Layer[] {
  const count = MIN_RANDOM_LAYERS + Math.floor(Math.random() * (MAX_RANDOM_LAYERS - MIN_RANDOM_LAYERS + 1));
  const opacityVariedIndex = Math.floor(Math.random() * count);
  return Array.from({ length: count }, (_, i) => createRandomEffectLayer(i === opacityVariedIndex));
}
