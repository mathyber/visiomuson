import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { CrossingConfig } from '../audioDefaults.js';
import { applySpectrumCommonSettings } from '../renderUtils.js';
import { spectrumBarsDefinition } from './SpectrumBars.js';
import { circularSpectrumDefinition } from './CircularSpectrum.js';
import { studioSpectrumDefinition } from './StudioSpectrum.js';
import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { ParamSchema } from '../effects/definitions.js';
import { resolveGeneratorType } from '../modules/resolveGeneratorType.js';
import { getSpectrumCommonDefaults, SPECTRUM_COMMON_SCHEMA, type SpectrumCommonSettings } from './common.js';
import { customizableSpectrumDefinition } from './CustomizableSpectrum.js';
import { crossingDetectorDefinition } from './CrossingDetector.js';
import { resolveStatefulModuleInstance, pruneStatefulModuleCache } from '../modules/stateCache.js';
import { spectrum3DBarsDefinition } from './Spectrum3DBars.js';
import { spectrumIsoCityDefinition } from './SpectrumIsoCity.js';

function reg<const T extends Record<string, SpectrumDefinition>>(r: T): { [K in keyof T]: SpectrumDefinition } {
  return r;
}

export const SPECTRUM_REGISTRY = reg({
  bars: spectrumBarsDefinition,
  circular: circularSpectrumDefinition,
  studio: studioSpectrumDefinition,
  customizable: customizableSpectrumDefinition,
  crossingDetector: crossingDetectorDefinition,
  bars3d: spectrum3DBarsDefinition,
  isocity: spectrumIsoCityDefinition,
  BarsSpectrum: {
    ...customizableSpectrumDefinition,
    baseStyle: "customizable",
    icon: "≋",
    label: {
      en: "Bars Spectrum",
      ru: "Bars Spectrum"
    },
    spectrumCommonDefaults: {
      amplitude: 3,
      floorCut: 0,
      power: 4
    },
    paramsDefaults: {
      barCount: 70,
      colorMode: "spectral",
      cornerRadius: 0,
      inertia: 0.35,
      mirror: true,
      peakDecay: 0.014,
      peakHold: true
    },
    hiddenParams: [
      "barCount",
      "cornerRadius",
      "inertia"
    ],
  },
  radialLineSpectrum: {
    ...studioSpectrumDefinition,
    baseStyle: "studio",
    icon: "✦",
    label: {
      en: "Radial Line Spectrum",
      ru: "Radial Line Spectrum"
    },
    spectrumCommonDefaults: {
      amplitude: 1.75,
      floorCut: 0.35,
      power: 4
    },
    paramsDefaults: {
      attack: 0.66,
      closeShape: false,
      colorMappingEnabled: false,
      colorSource: "position",
      glow: 0,
      inertiaEnabled: false,
      layout: "radial",
      mirror: true,
      peakFallSpeed: 0.051,
      peakHoldFrames: 33,
      peakOpacity: 1,
      release: 0.203,
      renderMode: "line",
      sampleCount: 256,
      sampleSmoothing: 0,
      spatialSmoothingAmount: 1,
      spatialSmoothingPasses: 4
    },
    hiddenParams: [
      "attack",
      "closeShape",
      "colorMappingEnabled",
      "colorSource",
      "glow",
      "inertiaEnabled",
      "layout",
      "mirror",
      "peakFallSpeed",
      "peakHoldFrames",
      "peakOpacity",
      "release",
      "renderMode",
      "sampleCount",
      "sampleSmoothing",
      "spatialSmoothingAmount",
      "spatialSmoothingPasses"
    ],
  },
  radialAreaSpectrum: {
    ...studioSpectrumDefinition,
    baseStyle: "studio",
    icon: "✦",
    label: {
      en: "Radial Area Spectrum",
      ru: "Radial Area Spectrum"
    },
    spectrumCommonDefaults: {
      amplitude: 1.75,
      floorCut: 0.35,
      power: 4
    },
    paramsDefaults: {
      attack: 0.66,
      closeShape: false,
      colorMappingEnabled: false,
      colorSource: "position",
      fillOpacity: 1,
      glow: 0,
      inertiaEnabled: false,
      layout: "radial",
      lineWidth: 1,
      mirror: true,
      peakFallSpeed: 0.051,
      peakHoldFrames: 33,
      peakOpacity: 1,
      release: 0.203,
      renderMode: "area",
      sampleCount: 256,
      sampleSmoothing: 0,
      spatialSmoothingAmount: 1,
      spatialSmoothingPasses: 4,
      strokeOpacity: 0
    },
    hiddenParams: [
      "attack",
      "closeShape",
      "colorMappingEnabled",
      "colorSource",
      "fillOpacity",
      "glow",
      "inertiaEnabled",
      "layout",
      "lineWidth",
      "mirror",
      "peakFallSpeed",
      "peakHoldFrames",
      "peakOpacity",
      "release",
      "renderMode",
      "sampleCount",
      "sampleSmoothing",
      "spatialSmoothingAmount",
      "spatialSmoothingPasses",
      "strokeOpacity"
    ],
  },
  radialPointSpectrum: {
    ...studioSpectrumDefinition,
    baseStyle: "studio",
    icon: "✦",
    label: {
      en: "Radial Point Spectrum",
      ru: "Radial Point Spectrum"
    },
    spectrumCommonDefaults: {
      amplitude: 1.75,
      floorCut: 0.35,
      power: 4
    },
    paramsDefaults: {
      attack: 0.66,
      closeShape: false,
      colorMappingEnabled: false,
      colorSource: "position",
      glow: 0,
      inertiaEnabled: false,
      layout: "radial",
      mirror: true,
      peakFallSpeed: 0.051,
      peakHoldFrames: 33,
      peakOpacity: 1,
      release: 0.203,
      renderMode: "dots",
      sampleCount: 256,
      sampleSmoothing: 0,
      spatialSmoothingAmount: 1,
      spatialSmoothingPasses: 4,
      strokeOpacity: 1
    },
    hiddenParams: [
      "attack",
      "closeShape",
      "colorMappingEnabled",
      "colorSource",
      "glow",
      "inertiaEnabled",
      "layout",
      "mirror",
      "peakFallSpeed",
      "peakHoldFrames",
      "peakOpacity",
      "release",
      "renderMode",
      "sampleCount",
      "sampleSmoothing",
      "spatialSmoothingAmount",
      "spatialSmoothingPasses",
      "strokeOpacity"
    ],
  },
  // studioLine: {
  //   ...studioSpectrumDefinition,
  //   baseStyle: 'studio',
  //   icon: '~',
  //   label: { en: 'Studio Line', ru: 'Студийная линия' },
  //   audioBias: { bassBoost: 0.9, trebleBoost: 1.2, speed: 1.1 },
  //   spectrumCommonDefaults: {
  //     floorCut: 0.35,
  //     power: 1.9,
  //     amplitude: 1.15,
  //   },
  //   paramsDefaults: {
  //     layout: 'cartesian',
  //     renderMode: 'line',
  //     sampleCount: 144,
  //     mirror: true,
  //     lineWidth: 5,
  //     glow: 0.65,
  //     strokeOpacity: 0.95,
  //     colorSource: 'position',
  //     sampleSmoothing: 0.65,
  //     beatBoost: 0.85,
  //     peakHoldEnabled: false,
  //     spatialSmoothingAmount: 0.6,
  //   },
  //   hiddenParams: ['layout', 'renderMode', 'peakHoldEnabled', 'peakHoldFrames', 'peakFallSpeed', 'peakOpacity'],
  // },
  // studioOrbit: {
  //   ...studioSpectrumDefinition,
  //   baseStyle: 'studio',
  //   icon: 'o',
  //   label: { en: 'Studio Orbit', ru: 'Студийная орбита' },
  //   audioBias: { bassBoost: 1.2, trebleBoost: 0.95, speed: 0.85 },
  //   spectrumCommonDefaults: {
  //     floorCut: 0.42,
  //     power: 2.25,
  //     amplitude: 0.95,
  //   },
  //   paramsDefaults: {
  //     layout: 'radial',
  //     renderMode: 'bars+line',
  //     radialDirection: 'both',
  //     rotate: true,
  //     rotationSpeed: 1.25,
  //     radiusRatio: 0.19,
  //     sampleCount: 128,
  //     barWidthRatio: 0.52,
  //     gapRatio: 0.24,
  //     cornerRadius: 12,
  //     lineWidth: 2.5,
  //     glow: 0.55,
  //     closeShape: true,
  //     colorMirror: true,
  //     beatBoost: 1.35,
  //     taper: 0.25,
  //   },
  //   hiddenParams: ['layout', 'renderMode', 'radialDirection', 'closeShape'],
  // },
  // studioDots: {
  //   ...studioSpectrumDefinition,
  //   baseStyle: 'studio',
  //   icon: '.',
  //   label: { en: 'Studio Dots', ru: 'Студийные точки' },
  //   audioBias: { bassBoost: 0.75, trebleBoost: 1.35, speed: 1.25 },
  //   spectrumCommonDefaults: {
  //     floorCut: 0.3,
  //     power: 1.75,
  //     amplitude: 1.35,
  //   },
  //   paramsDefaults: {
  //     layout: 'radial',
  //     renderMode: 'dots',
  //     radialDirection: 'out',
  //     closeShape: false,
  //     rotate: true,
  //     rotationSpeed: 0.7,
  //     sampleCount: 160,
  //     dotSize: 6,
  //     radiusRatio: 0.24,
  //     glow: 0.85,
  //     strokeOpacity: 0.9,
  //     colorSource: 'energy',
  //     sampleSmoothing: 0.25,
  //     beatBoost: 1.7,
  //     taper: -0.2,
  //     inertiaEnabled: false,
  //     spatialSmoothingEnabled: false,
  //   },
  //   hiddenParams: ['layout', 'renderMode', 'radialDirection', 'closeShape', 'lineWidth', 'barWidthRatio', 'gapRatio', 'cornerRadius'],
  // },
});

export type SpectrumStyle = keyof typeof SPECTRUM_REGISTRY;
export const DEFAULT_SPECTRUM_STYLE: SpectrumStyle = 'studio';

export const spectrumStyles = Object.keys(SPECTRUM_REGISTRY) as SpectrumStyle[];

/** Picker UI: the two studio-style customizable spectrums first, then the rest in registry order. */
const SPECTRUM_PICKER_HEAD = ['studio', 'customizable'] as const satisfies readonly SpectrumStyle[];

const SPECTRUM_PICKER_HIDDEN = new Set<SpectrumStyle>(['crossingDetector']);

export function spectrumStylesForPicker(): SpectrumStyle[] {
  const head = SPECTRUM_PICKER_HEAD.filter((k) => k in SPECTRUM_REGISTRY);
  const headSet = new Set<string>(head);
  const tail = spectrumStyles.filter((k) => !headSet.has(k) && !SPECTRUM_PICKER_HIDDEN.has(k));
  return [...head, ...tail];
}

export const spectrumInstances: Record<SpectrumStyle, BaseSpectrumRenderer> = Object.fromEntries(
  spectrumStyles.map((style) => {
    const Renderer = getRenderDefinition(style).ctor;
    return [style, new Renderer()];
  }),
) as Record<SpectrumStyle, BaseSpectrumRenderer>;

class ConfiguredSpectrumRenderer extends BaseSpectrumRenderer {
  readonly name: string;

  constructor(
    private readonly style: SpectrumStyle,
    private readonly inner: BaseSpectrumRenderer,
  ) {
    super();
    this.name = inner.name;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: SpectrumParams = {},
  ): void {
    const resolvedCommon = getResolvedSpectrumCommon(this.style, undefined, params);
    const resolvedParams = {
      ...getSpectrumRenderDefaults(this.style),
      ...getUnlockedSpectrumParams(this.style, params),
      __amplitudeScale: resolvedCommon.amplitude,
    };
    const tunedData = applySpectrumCommonSettings(
      data,
      {
        floorCut: resolvedCommon.floorCut,
        power: resolvedCommon.power,
      },
    );
    this.inner.draw(ctx, tunedData, width, height, palette, resolvedParams);
  }
}

export function createSpectrumRenderer(style: SpectrumStyle): BaseSpectrumRenderer {
  const Renderer = getRenderDefinition(style).ctor;
  return new ConfiguredSpectrumRenderer(style, new Renderer());
}

export function getSpectrumDefaults(style: SpectrumStyle): SpectrumParams {
  const schema = getSpectrumSchema(style);
  if (!schema) return {};
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, def.default]));
}

export function getSpectrumSchema(style: SpectrumStyle): ParamSchema | undefined {
  const definition = SPECTRUM_REGISTRY[style];
  const baseDefinition = getRenderDefinition(style);
  const schema = {
    ...(baseDefinition.params ?? {}),
    ...(definition.baseStyle ? (definition.params ?? {}) : {}),
  };
  if (Object.keys(schema).length === 0) return undefined;

  const defaults = definition.paramsDefaults ?? {};
  const hidden = new Set(definition.hiddenParams ?? []);
  return Object.fromEntries(
    Object.entries(schema)
      .map(([key, def]) => [
        key,
        {
          ...def,
          ...(Object.prototype.hasOwnProperty.call(defaults, key) ? { default: defaults[key] as never } : {}),
          ...(hidden.has(key) ? { hidden: true } : {}),
        },
      ]),
  );
}

export function getSpectrumCommonSchema(style?: SpectrumStyle): ParamSchema {
  const defaults = style ? getSpectrumStyleCommonDefaults(style) : undefined;
  const hidden = new Set(style ? SPECTRUM_REGISTRY[style].hiddenCommonParams ?? [] : []);
  return Object.fromEntries(
    Object.entries(SPECTRUM_COMMON_SCHEMA)
      .filter(([key]) => !hidden.has(key as keyof SpectrumCommonSettings))
      .map(([key, def]) => [
        key,
        defaults && Object.prototype.hasOwnProperty.call(defaults, key)
          ? { ...def, default: defaults[key as keyof SpectrumCommonSettings] as never }
          : { ...def },
      ]),
  );
}

export function getSpectrumStyleCommonDefaults(style: SpectrumStyle): Required<SpectrumCommonSettings> {
  return getSpectrumCommonDefaults(SPECTRUM_REGISTRY[style].spectrumCommonDefaults);
}

function getRenderDefinition(style: SpectrumStyle): SpectrumDefinition {
  const definition = SPECTRUM_REGISTRY[style];
  const baseStyle = definition.baseStyle;
  if (baseStyle && Object.prototype.hasOwnProperty.call(SPECTRUM_REGISTRY, baseStyle)) {
    return SPECTRUM_REGISTRY[baseStyle as SpectrumStyle];
  }
  return definition;
}

function getSpectrumRenderDefaults(style: SpectrumStyle): SpectrumParams {
  const definition = SPECTRUM_REGISTRY[style];
  const baseDefinition = getRenderDefinition(style);
  const baseDefaults = baseDefinition.params
    ? Object.fromEntries(Object.entries(baseDefinition.params).map(([key, def]) => [key, def.default]))
    : {};
  const ownDefaults = !definition.baseStyle && definition.params
    ? Object.fromEntries(Object.entries(definition.params).map(([key, def]) => [key, def.default]))
    : {};
  return {
    ...baseDefaults,
    ...ownDefaults,
    ...(definition.paramsDefaults ?? {}),
  };
}

function getUnlockedSpectrumParams(style: SpectrumStyle, params: SpectrumParams = {}): SpectrumParams {
  const hidden = new Set(SPECTRUM_REGISTRY[style].hiddenParams ?? []);
  return Object.fromEntries(Object.entries(params).filter(([key]) => !hidden.has(key)));
}

function getUnlockedSpectrumCommon(
  style: SpectrumStyle,
  common: SpectrumCommonSettings | undefined,
): SpectrumCommonSettings {
  if (!common) return {};
  const hidden = new Set(SPECTRUM_REGISTRY[style].hiddenCommonParams ?? []);
  return Object.fromEntries(
    Object.entries(common).filter(([key]) => !hidden.has(key as keyof SpectrumCommonSettings)),
  ) as SpectrumCommonSettings;
}

function getResolvedSpectrumCommon(
  style: SpectrumStyle,
  common: SpectrumCommonSettings | undefined,
  params: SpectrumParams = {},
): Required<SpectrumCommonSettings> {
  const commonWithLegacyAmplitude = {
    ...common,
    ...(getRenderDefinition(style) === studioSpectrumDefinition && typeof common?.amplitude !== 'number' && typeof params.amplitudeRatio === 'number'
      ? { amplitude: Math.max(0.1, Math.min(3, params.amplitudeRatio / 0.32)) }
      : {}),
  };
  return {
    ...getSpectrumStyleCommonDefaults(style),
    ...getUnlockedSpectrumCommon(style, commonWithLegacyAmplitude),
  };
}

/**
 * Studio / Circular / Customizable keep mutable state between frames (rotation, smoothing, peaks).
 * `spectrumInstances[style]` is one shared instance per registry key — multiple layers with the same
 * style must use per-layer renderers or they clobber each other's state.
 */
function spectrumStyleUsesStatefulRenderer(style: SpectrumStyle): boolean {
  const ctor = getRenderDefinition(style).ctor;
  return (
    ctor === studioSpectrumDefinition.ctor ||
    ctor === circularSpectrumDefinition.ctor ||
    ctor === customizableSpectrumDefinition.ctor
  );
}

export type SpectrumDrawLayerBinding = {
  cache: Map<string, BaseSpectrumRenderer>;
  layerId: string;
};

export function resolveSpectrumRendererForDraw(
  cache: Map<string, BaseSpectrumRenderer>,
  layerId: string,
  style: SpectrumStyle,
): BaseSpectrumRenderer {
  return resolveStatefulModuleInstance(
    cache,
    layerId,
    style,
    (s) => spectrumStyleUsesStatefulRenderer(s as SpectrumStyle),
    (s) => spectrumInstances[s as SpectrumStyle] ?? spectrumInstances[DEFAULT_SPECTRUM_STYLE],
    // Must match `spectrumInstances`: raw ctor only. `createSpectrumRenderer` wraps
    // `ConfiguredSpectrumRenderer`, whose draw() re-resolves common as `undefined` and
    // replaces the tuned AudioData from `renderSpectrum` — layer spectrumCommon is lost.
    (s) => new (getRenderDefinition(s as SpectrumStyle).ctor)(),
  );
}

export function pruneStatefulSpectrumCache(
  cache: Map<string, BaseSpectrumRenderer>,
  layers: readonly {
    id: string;
    visible?: boolean;
    opacity?: number;
    modules?: { type: string; enabled: boolean }[];
    spectrumStyle?: string;
  }[],
): void {
  const allowed = new Set<string>();
  for (const layer of layers) {
    if (layer.visible === false || layer.opacity === 0) continue;
    if (resolveGeneratorType(layer) !== 'spectrum') continue;
    const style = (layer.spectrumStyle ?? DEFAULT_SPECTRUM_STYLE) as SpectrumStyle;
    if (spectrumStyleUsesStatefulRenderer(style)) {
      allowed.add(`${layer.id}:${style}`);
    }
  }
  pruneStatefulModuleCache(cache, allowed);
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
  layerBinding?: SpectrumDrawLayerBinding,
  crossingDetectors?: CrossingConfig[],
): void {
  const resolvedCommon = getResolvedSpectrumCommon(style, common, params);
  const detectorIdx = typeof params.__crossingDetectorIndex === 'number' ? params.__crossingDetectorIndex : 0;
  const activeCrossing = crossingDetectors?.[detectorIdx];
  const resolvedParams = {
    ...getSpectrumRenderDefaults(style),
    ...getUnlockedSpectrumParams(style, params),
    __amplitudeScale: resolvedCommon.amplitude,
    ...(style === 'crossingDetector' && activeCrossing ? {
      __crossingFreqMin: activeCrossing.freqMin,
      __crossingFreqMax: activeCrossing.freqMax,
      __crossingThreshold: activeCrossing.threshold,
      __crossingDetectorIndex: detectorIdx,
    } : {}),
  };
  const tunedData = applySpectrumCommonSettings(
    data,
    {
      floorCut: resolvedCommon.floorCut,
      power: resolvedCommon.power,
    },
  );
  const renderer =
    layerBinding && spectrumStyleUsesStatefulRenderer(style)
      ? resolveSpectrumRendererForDraw(layerBinding.cache, layerBinding.layerId, style)
      : spectrumInstances[style];
  renderer?.draw(ctx, tunedData, width, height, palette, resolvedParams);
}
