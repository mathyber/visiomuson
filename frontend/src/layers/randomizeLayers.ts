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

function randomHexColor(): string {
  const hue = Math.floor(Math.random() * 360);
  const saturation = 0.6 + Math.random() * 0.4;
  const lightness = 0.45 + Math.random() * 0.2;
  const k = (n: number) => (n + hue / 30) % 12;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const f = (n: number) => lightness - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (n: number) => Math.round(f(n) * 255).toString(16).padStart(2, '0');
  return `#${toHex(0)}${toHex(8)}${toHex(4)}`;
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
  if (def.type === 'color') return randomHexColor();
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

/**
 * One randomized effect layer: random effect type, palette and params, always at the
 * cheap 'source-over' blend mode (screen/lighter/multiply force extra compositing work).
 * Opacity is only randomized when `varyOpacity` is true — stacking several partially
 * transparent full-canvas effects forces extra compositing and can hang the browser,
 * so at most one layer per random batch gets a reduced opacity.
 */
export function createRandomEffectLayer(varyOpacity: boolean): Layer {
  const effect = NON_ADMIN_EFFECT_NAMES[Math.floor(Math.random() * NON_ADMIN_EFFECT_NAMES.length)];
  const palettes = getPaletteNames();
  return {
    id: crypto.randomUUID(),
    layerType: 'effect',
    effect,
    palette: palettes[Math.floor(Math.random() * palettes.length)],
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
