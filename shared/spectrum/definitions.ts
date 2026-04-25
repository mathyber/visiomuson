import type { BaseSpectrumRenderer } from './BaseSpectrumRenderer.js';
import type { Bias, L10n, ParamSchema } from '../effects/definitions.js';

export type SpectrumDefinition = {
  ctor: new () => BaseSpectrumRenderer;
  icon: string;
  label: L10n;
  audioBias: Bias;
  params?: ParamSchema;
};
