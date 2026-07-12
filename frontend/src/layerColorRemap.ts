import type { Layer } from './api/client.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import { getEffectSchema, type EffectName } from '@shared/effects/registry.js';
import {
  DEFAULT_SPECTRUM_STYLE,
  getSpectrumSchema,
  type SpectrumStyle,
} from '@shared/spectrum/registry.js';
import {
  DEFAULT_THREE_D_EFFECT,
  getThreeDEffectSchema,
  type ThreeDEffectName,
} from './visualizer/threeDEffects/registry.js';
import { DEFAULT_PALETTE, getPalette } from './visualizer/palettes.js';

/** Normalize #RGB / #RRGGBB to lowercase #rrggbb, or null if not a hex color. */
export function normalizeHexColor(input: string): string | null {
  const t = input.trim();
  const short = /^#([0-9a-f]{3})$/i.exec(t);
  if (short) {
    const a = short[1]!;
    return `#${a[0]}${a[0]}${a[1]}${a[1]}${a[2]}${a[2]}`.toLowerCase();
  }
  const full = /^#([0-9a-f]{6})$/i.exec(t);
  if (full) return `#${full[1]!.toLowerCase()}`;
  return null;
}

export function resolveLayerPaletteColors(layer: Layer): string[] {
  if (layer.layerType !== 'effect' && layer.layerType !== 'spectrum' && layer.layerType !== '3d') return [];
  if (layer.palette === 'custom' && layer.customPalette && layer.customPalette.length > 0) {
    return layer.customPalette.map(String);
  }
  const name = layer.palette === 'custom' ? DEFAULT_PALETTE : (layer.palette ?? DEFAULT_PALETTE);
  return getPalette(name);
}

function collectFromSchemaParams(
  params: Record<string, unknown> | undefined,
  schema: ParamSchema | undefined,
  push: (raw: string) => void,
): void {
  if (!params || !schema) return;
  for (const [key, def] of Object.entries(schema)) {
    if (def.type !== 'color') continue;
    const v = params[key];
    if (typeof v === 'string') push(v);
  }
}

/** Unique hex colors (normalized) in first-seen order across all layers. */
export function collectOrderedUniqueLayerColors(layers: Layer[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const n = normalizeHexColor(raw);
    if (!n || seen.has(n)) return;
    seen.add(n);
    out.push(n);
  };

  for (const layer of layers) {
    const lt = layer.layerType ?? 'effect';
    if (lt === 'effect' || lt === 'spectrum' || lt === '3d') {
      for (const c of resolveLayerPaletteColors(layer)) push(c);
    }
    if (lt === 'text') {
      push(layer.textColor ?? '#ffffff');
      push(layer.textStrokeColor ?? '#000000');
    }
    if (lt === 'shape') {
      push(layer.shapeStyle?.fillColor ?? '#ffffff');
      push(layer.shapeStyle?.strokeColor ?? '#ffffff');
    }
    if (lt === 'effect') {
      collectFromSchemaParams(layer.effectParams, getEffectSchema((layer.effect ?? 'waveform') as EffectName), push);
    }
    if (lt === 'spectrum') {
      collectFromSchemaParams(
        layer.spectrumParams,
        getSpectrumSchema((layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle),
        push,
      );
    }
    if (lt === '3d') {
      collectFromSchemaParams(
        layer.threeDParams,
        getThreeDEffectSchema((layer.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName),
        push,
      );
    }
  }
  return out;
}

function remapSchemaColors(
  params: Record<string, unknown> | undefined,
  schema: ParamSchema | undefined,
  oldN: string,
  newC: string,
): Record<string, unknown> | undefined {
  if (!params || !schema) return undefined;
  let touched = false;
  const next = { ...params };
  for (const [key, def] of Object.entries(schema)) {
    if (def.type !== 'color') continue;
    const v = next[key];
    if (typeof v !== 'string') continue;
    if (normalizeHexColor(v) === oldN) {
      next[key] = newC;
      touched = true;
    }
  }
  return touched ? next : undefined;
}

function remapPaletteFields(layer: Layer, oldN: string, newC: string): Pick<Layer, 'palette' | 'customPalette'> | null {
  const lt = layer.layerType ?? 'effect';
  if (lt !== 'effect' && lt !== 'spectrum' && lt !== '3d') return null;
  const resolved = resolveLayerPaletteColors(layer);
  if (!resolved.some(c => normalizeHexColor(c) === oldN)) return null;
  const mapped = resolved.map(c => (normalizeHexColor(c) === oldN ? newC : c));
  return { palette: 'custom', customPalette: mapped };
}

/** Replace one normalized hex everywhere it appears on a single layer. */
export function remapLayerColorEverywhere(layer: Layer, oldN: string, newC: string): Layer {
  let n: Layer = { ...layer };

  const pal = remapPaletteFields(n, oldN, newC);
  if (pal) n = { ...n, ...pal };

  const lt = n.layerType ?? 'effect';

  if (lt === 'text') {
    const textPatch: Partial<Layer> = {};
    if (normalizeHexColor(n.textColor ?? '#ffffff') === oldN) textPatch.textColor = newC;
    if (normalizeHexColor(n.textStrokeColor ?? '#000000') === oldN) textPatch.textStrokeColor = newC;
    if (Object.keys(textPatch).length) n = { ...n, ...textPatch };
  }

  if (lt === 'shape') {
    const fill = n.shapeStyle?.fillColor ?? '#ffffff';
    const stroke = n.shapeStyle?.strokeColor ?? '#ffffff';
    const hitFill = normalizeHexColor(fill) === oldN;
    const hitStroke = normalizeHexColor(stroke) === oldN;
    if (hitFill || hitStroke) {
      n = {
        ...n,
        shapeStyle: {
          ...(n.shapeStyle ?? {}),
          ...(hitFill ? { fillColor: newC } : {}),
          ...(hitStroke ? { strokeColor: newC } : {}),
        },
      };
    }
  }

  if (lt === 'effect') {
    const schema = getEffectSchema((n.effect ?? 'waveform') as EffectName);
    const rp = remapSchemaColors(n.effectParams, schema, oldN, newC);
    if (rp) n = { ...n, effectParams: rp };
  }

  if (lt === 'spectrum') {
    const schema = getSpectrumSchema((n.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle);
    const rp = remapSchemaColors(n.spectrumParams, schema, oldN, newC);
    if (rp) n = { ...n, spectrumParams: rp };
  }

  if (lt === '3d') {
    const schema = getThreeDEffectSchema((n.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName);
    const rp = remapSchemaColors(n.threeDParams, schema, oldN, newC);
    if (rp) n = { ...n, threeDParams: rp };
  }

  return n;
}

export function remapColorInAllLayers(layers: Layer[], oldN: string, newC: string): Layer[] {
  return layers.map(l => remapLayerColorEverywhere(l, oldN, newC));
}

function removePaletteFromLayer(
  layer: Layer,
  removedN: string,
  fallbackN: string,
): Pick<Layer, 'palette' | 'customPalette'> | null {
  const lt = layer.layerType ?? 'effect';
  if (lt !== 'effect' && lt !== 'spectrum' && lt !== '3d') return null;
  const resolved = resolveLayerPaletteColors(layer);
  const filtered = resolved.filter(c => normalizeHexColor(c) !== removedN);
  if (filtered.length === resolved.length) return null;
  if (filtered.length === 0) {
    return { palette: 'custom', customPalette: [fallbackN] };
  }
  return { palette: 'custom', customPalette: filtered };
}

/**
 * "Remove" a color project-wide: strips it from effect/spectrum/3d palette arrays (does not substitute
 * remaining slots with fallback). Text, stroke, shape fills, and schema color params still use
 * `fallbackN` where that color was the only option.
 */
export function removeColorFromLayerEverywhere(layer: Layer, removedN: string, fallbackN: string): Layer {
  let n: Layer = { ...layer };

  const pal = removePaletteFromLayer(n, removedN, fallbackN);
  if (pal) n = { ...n, ...pal };

  const lt = n.layerType ?? 'effect';

  if (lt === 'text') {
    const textPatch: Partial<Layer> = {};
    if (normalizeHexColor(n.textColor ?? '#ffffff') === removedN) textPatch.textColor = fallbackN;
    if (normalizeHexColor(n.textStrokeColor ?? '#000000') === removedN) textPatch.textStrokeColor = fallbackN;
    if (Object.keys(textPatch).length) n = { ...n, ...textPatch };
  }

  if (lt === 'shape') {
    const fill = n.shapeStyle?.fillColor ?? '#ffffff';
    const stroke = n.shapeStyle?.strokeColor ?? '#ffffff';
    const hitFill = normalizeHexColor(fill) === removedN;
    const hitStroke = normalizeHexColor(stroke) === removedN;
    if (hitFill || hitStroke) {
      n = {
        ...n,
        shapeStyle: {
          ...(n.shapeStyle ?? {}),
          ...(hitFill ? { fillColor: fallbackN } : {}),
          ...(hitStroke ? { strokeColor: fallbackN } : {}),
        },
      };
    }
  }

  if (lt === 'effect') {
    const schema = getEffectSchema((n.effect ?? 'waveform') as EffectName);
    const rp = remapSchemaColors(n.effectParams, schema, removedN, fallbackN);
    if (rp) n = { ...n, effectParams: rp };
  }

  if (lt === 'spectrum') {
    const schema = getSpectrumSchema((n.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle);
    const rp = remapSchemaColors(n.spectrumParams, schema, removedN, fallbackN);
    if (rp) n = { ...n, spectrumParams: rp };
  }

  if (lt === '3d') {
    const schema = getThreeDEffectSchema((n.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName);
    const rp = remapSchemaColors(n.threeDParams, schema, removedN, fallbackN);
    if (rp) n = { ...n, threeDParams: rp };
  }

  return n;
}

export function removeColorFromAllLayers(layers: Layer[], removedN: string, fallbackN: string): Layer[] {
  return layers.map(l => removeColorFromLayerEverywhere(l, removedN, fallbackN));
}

const DEFAULT_ADD_HEX = '#ffffff';

function rgbToHex(r: number, g: number, b: number): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/**
 * Pick a hex to append from the project "+" control: use `desired` if it is not already among
 * project-wide unique layer colors; otherwise a tiny nudge so the result is new.
 */
export function pickNewProjectAddColor(layers: Layer[], desired: string = DEFAULT_ADD_HEX): string {
  const desiredN = normalizeHexColor(desired) ?? desired;
  const existing = new Set(collectOrderedUniqueLayerColors(layers));
  if (!existing.has(desiredN)) return desiredN;

  const m = /^#([0-9a-f]{6})$/i.exec(desiredN);
  const baseR = m ? parseInt(m[1].slice(0, 2), 16) : 255;
  const baseG = m ? parseInt(m[1].slice(2, 4), 16) : 255;
  const baseB = m ? parseInt(m[1].slice(4, 6), 16) : 255;

  for (let d = 1; d <= 64; d++) {
    const candidates = [
      rgbToHex(baseR - d, baseG, baseB),
      rgbToHex(baseR, baseG - d, baseB),
      rgbToHex(baseR, baseG, baseB - d),
      rgbToHex(baseR - d, baseG - d, baseB),
      rgbToHex(baseR - d, baseG, baseB - d),
      rgbToHex(baseR, baseG - d, baseB - d),
    ];
    for (const c of candidates) {
      const n = normalizeHexColor(c);
      if (n && !existing.has(n)) return n;
    }
  }

  for (let salt = 0; salt < 32768; salt += 1) {
    const r = 200 + ((salt * 13) % 56);
    const g = 200 + ((salt * 7) % 56);
    const b = 200 + ((salt * 3) % 56);
    const n = normalizeHexColor(rgbToHex(r, g, b));
    if (n && !existing.has(n)) return n;
  }
  return '#fefefe';
}

/** Append a color to every effect/spectrum/3d layer palette (as custom). */
export function appendHexToAllPaletteLayers(layers: Layer[], hex: string = DEFAULT_ADD_HEX): Layer[] {
  const h = normalizeHexColor(hex) ?? hex;
  return layers.map((layer) => {
    const lt = layer.layerType ?? 'effect';
    if (lt !== 'effect' && lt !== 'spectrum' && lt !== '3d') return layer;
    const resolved = resolveLayerPaletteColors(layer);
    return { ...layer, palette: 'custom' as const, customPalette: [...resolved, h] };
  });
}

function mergeCyclingColorParams(
  params: Record<string, unknown> | undefined,
  schema: ParamSchema | undefined,
  pal: string[],
): Record<string, unknown> | undefined {
  if (!schema || pal.length === 0) return undefined;
  const base = { ...(params ?? {}) };
  let idx = 0;
  let touched = false;
  for (const [key, def] of Object.entries(schema)) {
    if (def.type !== 'color') continue;
    base[key] = pal[idx % pal.length]!;
    idx++;
    touched = true;
  }
  return touched ? base : undefined;
}

/** Apply a named preset palette project-wide (same as layer preset: customPalette copy + recolor text/shape/schema colors). */
export function applyPresetToAllLayers(layers: Layer[], presetName: string): Layer[] {
  const raw = getPalette(presetName);
  const pal = raw.map(c => normalizeHexColor(c)).filter((c): c is string => Boolean(c));
  if (pal.length === 0) return layers;

  return layers.map((layer) => {
    const lt = layer.layerType ?? 'effect';
    let n: Layer = { ...layer };

    if (lt === 'effect' || lt === 'spectrum' || lt === '3d') {
      n = { ...n, palette: 'custom', customPalette: [...pal] };
    }

    let idx = 0;
    const take = () => pal[idx++ % pal.length]!;

    if (lt === 'text') {
      n = { ...n, textColor: take(), textStrokeColor: take() };
    }

    if (lt === 'shape') {
      n = {
        ...n,
        shapeStyle: {
          ...(n.shapeStyle ?? {}),
          fillColor: take(),
          strokeColor: take(),
        },
      };
    }

    if (lt === 'effect') {
      const schema = getEffectSchema((n.effect ?? 'waveform') as EffectName);
      const rp = mergeCyclingColorParams(n.effectParams, schema, pal);
      if (rp) n = { ...n, effectParams: rp };
    }

    if (lt === 'spectrum') {
      const schema = getSpectrumSchema((n.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle);
      const rp = mergeCyclingColorParams(n.spectrumParams, schema, pal);
      if (rp) n = { ...n, spectrumParams: rp };
    }

    if (lt === '3d') {
      const schema = getThreeDEffectSchema((n.threeDEffect ?? DEFAULT_THREE_D_EFFECT) as ThreeDEffectName);
      const rp = mergeCyclingColorParams(n.threeDParams, schema, pal);
      if (rp) n = { ...n, threeDParams: rp };
    }

    return n;
  });
}
