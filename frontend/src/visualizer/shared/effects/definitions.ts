import type { SpectrumCommonSettings } from '../spectrum/common.js';
import type { BaseEffect } from './BaseEffect.js';
import type { PaletteName } from '../../palettes.js';

export type Bias = { bassBoost: number; trebleBoost: number; speed: number };

export type L10n = { en: string; ru: string };

export type ParamPrimitive = string | number | boolean;

export type ParamVisibilityRule = {
  field: string;
  equals: ParamPrimitive | ParamPrimitive[];
};

export type ParamDef =
  | { type: 'number'; label: L10n; default: number; min: number; max: number; step?: number; ui?: 'slider' | 'input'; visibleWhen?: ParamVisibilityRule; hidden?: boolean }
  | { type: 'boolean'; label: L10n; default: boolean; visibleWhen?: ParamVisibilityRule; hidden?: boolean }
  | { type: 'color'; label: L10n; default: string; visibleWhen?: ParamVisibilityRule; hidden?: boolean }
  | { type: 'text'; label: L10n; default: string; maxLength?: number; visibleWhen?: ParamVisibilityRule; hidden?: boolean }
  | { type: 'image'; label: L10n; default: null; visibleWhen?: ParamVisibilityRule; hidden?: boolean }
  | { type: 'select'; label: L10n; default: string; options: { value: string; label: L10n }[]; visibleWhen?: ParamVisibilityRule; hidden?: boolean };

export type ParamSchema = Record<string, ParamDef>;

/** Groups effects in the picker UI. Admin-only effects don't need one — they render in their own section regardless. */
export type EffectCategory = 'radial' | 'field' | 'signal' | 'particles' | 'weather' | 'light' | 'beat' | 'perspective' | 'overlay' | 'trackinfo';

export type EffectDefinition = {
  ctor: new () => BaseEffect;
  icon: string;
  label: L10n;
  audioBias: Bias;
  category?: EffectCategory;
  adminOnly?: true;
  stateful?: true;
  usesSpectrum?: true;
  /** Draws text via `params.aiFont` — same reserved key AI effects use — so the layer editor
   * shows the same font-picker section (EffectFontSection) they get. See CLAUDE.md Case A. */
  usesFont?: true;
  /** Draws edge-to-edge across the whole canvas (vs. a centered/anchored graphic). Used to decide which random layer treatments (crop vs. transform/animation) make sense. */
  fullscreen?: true;
  spectrumCommonDefaults?: SpectrumCommonSettings;
  /** Palette a newly-created layer of this effect starts with, instead of the global 'neon'
   * fallback — e.g. fire looks better in the 'fire' palette out of the box. Either the name of one
   * of the built-in palettes, or a bespoke set of hex colors for an effect that doesn't fit any of
   * them (becomes `palette: 'custom'` + that array, same as a user-authored custom palette). Purely
   * a creation-time default: once a layer exists, its `palette`/`customPalette` fields are the only
   * source of truth (see layerFactories.ts / EffectLayerPanel.tsx's onSelectEffect, and
   * registry.ts's getEffectDefaultPalettePatch/isOnEffectDefaultPalette). */
  defaultPalette?: PaletteName | string[];
  params?: ParamSchema;
};
