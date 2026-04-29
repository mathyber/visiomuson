import type { ParamSchema } from '../effects/definitions.js';

export type SpectrumCommonSettings = {
  floorCut?: number;
  power?: number;
  amplitude?: number;
};

export const DEFAULT_SPECTRUM_COMMON: Required<SpectrumCommonSettings> = {
  floorCut: 0.5,
  power: 2.2,
  amplitude: 1,
};

export const SPECTRUM_COMMON_SCHEMA: ParamSchema = {
  floorCut: {
    type: 'number',
    label: { en: 'Spectrum floor cut', ru: 'Подрезка низа спектра' },
    default: DEFAULT_SPECTRUM_COMMON.floorCut,
    min: 0,
    max: 0.9,
    step: 0.05,
  },
  power: {
    type: 'number',
    label: { en: 'Spectrum Contrast', ru: 'Контраст спектра' },
    default: DEFAULT_SPECTRUM_COMMON.power,
    min: 1,
    max: 4,
    step: 0.1,
  },
  amplitude: {
    type: 'number',
    label: { en: 'Amplitude', ru: 'Амплитуда' },
    default: DEFAULT_SPECTRUM_COMMON.amplitude,
    min: 0.1,
    max: 3,
    step: 0.05,
  },
};

export function getSpectrumCommonDefaults(
  overrides?: SpectrumCommonSettings,
): Required<SpectrumCommonSettings> {
  return {
    floorCut: typeof overrides?.floorCut === 'number' ? overrides.floorCut : DEFAULT_SPECTRUM_COMMON.floorCut,
    power: typeof overrides?.power === 'number' ? overrides.power : DEFAULT_SPECTRUM_COMMON.power,
    amplitude: typeof overrides?.amplitude === 'number' ? overrides.amplitude : DEFAULT_SPECTRUM_COMMON.amplitude,
  };
}
