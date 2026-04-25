import type { SpectrumCommonSettings } from '../spectrum/common.js';
import type { BaseEffect } from './BaseEffect.js';

export type Bias = { bassBoost: number; trebleBoost: number; speed: number };

export type L10n = { en: string; ru: string };

export type ParamPrimitive = string | number | boolean;

export type ParamVisibilityRule = {
  field: string;
  equals: ParamPrimitive | ParamPrimitive[];
};

export type ParamDef =
  | { type: 'number'; label: L10n; default: number; min: number; max: number; step?: number; ui?: 'slider' | 'input'; visibleWhen?: ParamVisibilityRule }
  | { type: 'boolean'; label: L10n; default: boolean; visibleWhen?: ParamVisibilityRule }
  | { type: 'color'; label: L10n; default: string; visibleWhen?: ParamVisibilityRule }
  | { type: 'select'; label: L10n; default: string; options: { value: string; label: L10n }[]; visibleWhen?: ParamVisibilityRule };

export type ParamSchema = Record<string, ParamDef>;

export type EffectDefinition = {
  ctor: new () => BaseEffect;
  icon: string;
  label: L10n;
  audioBias: Bias;
  adminOnly?: true;
  stateful?: true;
  usesSpectrum?: true;
  spectrumCommonDefaults?: SpectrumCommonSettings;
  params?: ParamSchema;
};
