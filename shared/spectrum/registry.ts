import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { applySpectrumCommonSettings } from '../renderUtils.js';
import { spectrumBarsDefinition } from './SpectrumBars.js';
import { circularSpectrumDefinition } from './CircularSpectrum.js';
import { studioSpectrumDefinition } from './StudioSpectrum.js';
import type { BaseSpectrumRenderer, SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { ParamSchema } from '../effects/definitions.js';
import { getSpectrumCommonDefaults, SPECTRUM_COMMON_SCHEMA, type SpectrumCommonSettings } from './common.js';

function reg<const T extends Record<string, SpectrumDefinition>>(r: T): { [K in keyof T]: SpectrumDefinition } {
  return r;
}

export const SPECTRUM_REGISTRY = reg({
  bars: spectrumBarsDefinition,
  circular: circularSpectrumDefinition,
  studio: studioSpectrumDefinition,
});

export type SpectrumStyle = keyof typeof SPECTRUM_REGISTRY;

export const spectrumStyles = Object.keys(SPECTRUM_REGISTRY) as SpectrumStyle[];

export const spectrumInstances: Record<SpectrumStyle, BaseSpectrumRenderer> = Object.fromEntries(
  spectrumStyles.map((style) => [style, new SPECTRUM_REGISTRY[style].ctor()]),
) as Record<SpectrumStyle, BaseSpectrumRenderer>;

export function createSpectrumRenderer(style: SpectrumStyle): BaseSpectrumRenderer {
  return new SPECTRUM_REGISTRY[style].ctor();
}

export function getSpectrumDefaults(style: SpectrumStyle): SpectrumParams {
  const schema = SPECTRUM_REGISTRY[style].params;
  if (!schema) return {};
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, def.default]));
}

export function getSpectrumSchema(style: SpectrumStyle): ParamSchema | undefined {
  return SPECTRUM_REGISTRY[style].params;
}

export function getSpectrumCommonSchema(): ParamSchema {
  return SPECTRUM_COMMON_SCHEMA;
}

export function getSpectrumStyleCommonDefaults(style: SpectrumStyle): Required<SpectrumCommonSettings> {
  return getSpectrumCommonDefaults(SPECTRUM_REGISTRY[style].spectrumCommonDefaults);
}

export function renderSpectrum(
  ctx: Ctx2D,
  data: AudioData,
  width: number,
  height: number,
  palette: string[],
  style: SpectrumStyle,
  common: SpectrumCommonSettings | undefined,
  params: SpectrumParams = {},
): void {
  const commonWithLegacyAmplitude = {
    ...common,
    ...(style === 'studio' && typeof common?.amplitude !== 'number' && typeof params.amplitudeRatio === 'number'
      ? { amplitude: Math.max(0.1, Math.min(3, params.amplitudeRatio / 0.32)) }
      : {}),
  };
  const resolvedCommon = { ...getSpectrumStyleCommonDefaults(style), ...commonWithLegacyAmplitude };
  const resolvedParams = {
    ...getSpectrumDefaults(style),
    ...params,
    __amplitudeScale: resolvedCommon.amplitude,
  };
  const tunedData = applySpectrumCommonSettings(
    data,
    {
      floorCut: resolvedCommon.floorCut,
      power: resolvedCommon.power,
    },
  );
  spectrumInstances[style]?.draw(ctx, tunedData, width, height, palette, resolvedParams);
}
