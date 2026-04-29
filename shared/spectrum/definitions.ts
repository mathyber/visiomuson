import type { BaseSpectrumRenderer } from './BaseSpectrumRenderer.js';
import type { Bias, L10n, ParamSchema } from '../effects/definitions.js';
import type { SpectrumCommonSettings } from './common.js';

export type SpectrumDefinition = {
  ctor: new () => BaseSpectrumRenderer;
  icon: string;
  label: L10n;
  audioBias: Bias;
  spectrumCommonDefaults?: SpectrumCommonSettings;
  baseStyle?: string;
  paramsDefaults?: Record<string, unknown>;
  hiddenParams?: string[];
  hiddenCommonParams?: Array<keyof SpectrumCommonSettings>;
  params?: ParamSchema;
};
