import type { Layer } from '../api/client.js';
import type { ShapeKind } from '@shared/renderUtils.js';
import { DEFAULT_TEXT_FRAME } from '@shared/renderUtils.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import { DEFAULT_SPECTRUM_STYLE, getSpectrumStyleCommonDefaults, type SpectrumStyle } from '@shared/spectrum/registry.js';
import type { EffectName } from '@shared/effects/registry.js';
import { DEFAULT_THREE_D_EFFECT, getThreeDEffectDefaults, type ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';

export type LayerKind = 'effect' | 'spectrum' | 'image' | 'text' | 'shape' | 'subtitles' | '3d';

/** Centered bottom band sized for ~2 lines at the subtitles default font size/line-height (ref height 1080). */
const SUBTITLE_FONT_SIZE = 48;
const SUBTITLE_LINE_HEIGHT = 1.25;
const SUBTITLE_FRAME_W = 0.8;
const SUBTITLE_FRAME_H = (2 * SUBTITLE_FONT_SIZE * SUBTITLE_LINE_HEIGHT) / 1080;
const SUBTITLE_FRAME_BOTTOM_MARGIN = 0.05;
export const DEFAULT_SUBTITLE_FRAME = {
  x: (1 - SUBTITLE_FRAME_W) / 2,
  y: 1 - SUBTITLE_FRAME_H - SUBTITLE_FRAME_BOTTOM_MARGIN,
  w: SUBTITLE_FRAME_W,
  h: SUBTITLE_FRAME_H,
};

/** Defaults for image clip mask — aligned with new shape layers (geometry in 1080p units). */
export function defaultImageClipMaskPatch(imageClipShapeKind: ShapeKind): Pick<Layer,
  'imageClipMaskEnabled' | 'imageClipShapeKind' | 'imageClipGeometry' | 'imageClipStyle' | 'imageClipRepeat' | 'imageClipPanX' | 'imageClipPanY'
> {
  return {
    imageClipMaskEnabled: true,
    imageClipShapeKind,
    imageClipPanX: 0,
    imageClipPanY: 0,
    imageClipGeometry: {
      width: 200,
      height: 200,
      cornerRadius: 0,
      sides: 5,
      lineCap: 'round',
    },
    imageClipStyle: {
      renderMode: 'fill+stroke',
      fillColor: '#ffffff',
      fillOpacity: 0.18,
      strokeColor: '#ffffff',
      strokeOpacity: 1,
      strokeWidth: 4,
    },
    imageClipRepeat: {
      distributionMode: 'single',
      repeatCount: 1,
      layout: 'grid',
      gapX: 12,
      gapY: 12,
      radialRadius: 25,
      radialStartAngle: 0,
      jitter: 0,
      autoFitToCanvas: false,
      seed: 1,
    },
  };
}

export function createDefaultSpectrumLayer(id = 'default'): Layer {
  return {
    id,
    layerType: 'spectrum',
    spectrumStyle: DEFAULT_SPECTRUM_STYLE,
    spectrumCommon: getSpectrumStyleCommonDefaults(DEFAULT_SPECTRUM_STYLE),
    palette: 'neon',
    opacity: 1,
    blendMode: 'source-over',
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
  };
}

/** True when `layers` is exactly the untouched single default layer a fresh/blank project starts with. */
export function isUntouchedDefaultLayerSet(layers: Layer[]): boolean {
  if (layers.length !== 1) return false;
  const [layer] = layers;
  return JSON.stringify(layer) === JSON.stringify(createDefaultSpectrumLayer(layer.id));
}

export function createLayerByType(type: LayerKind, variant?: EffectName | SpectrumStyle | ThreeDEffectName): Layer {
  const base = { id: crypto.randomUUID(), opacity: 1, transform: { ...DEFAULT_TRANSFORM }, visible: true };
  if (type === 'spectrum') {
    const style = (variant as SpectrumStyle) ?? DEFAULT_SPECTRUM_STYLE;
    return {
      ...base,
      layerType: 'spectrum',
      blendMode: 'source-over',
      spectrumStyle: style,
      spectrumCommon: getSpectrumStyleCommonDefaults(style),
      palette: 'neon',
    };
  }
  if (type === 'shape') {
    return {
      ...base,
      layerType: 'shape',
      blendMode: 'source-over',
      shapeKind: 'rect',
      shapeStyle: {
        renderMode: 'fill+stroke',
        fillColor: '#ffffff',
        fillOpacity: 0.18,
        strokeColor: '#ffffff',
        strokeOpacity: 1,
        strokeWidth: 4,
      },
      shapeGeometry: {
        width: 200,
        height: 200,
        cornerRadius: 0,
        sides: 5,
        lineCap: 'round',
      },
      shapeRepeat: {
        distributionMode: 'single',
        repeatCount: 1,
        layout: 'grid',
        gapX: 12,
        gapY: 12,
        radialRadius: 25,
        radialStartAngle: 0,
        jitter: 0,
        autoFitToCanvas: false,
        seed: 1,
      },
      shapeAudio: {
        pulseMode: 'scale',
        pulseAmount: 0.3,
      },
    };
  }
  if (type === 'image') {
    return {
      ...base,
      layerType: 'image',
      blendMode: 'source-over',
      fit: 'contain',
      pulse: false,
      pulseIntensity: 0.3,
    };
  }
  if (type === 'text') {
    return {
      ...base,
      layerType: 'text',
      blendMode: 'source-over',
      text: 'Text',
      fontFamily: 'Roboto',
      fontSize: 64,
      fontWeight: 'normal',
      textColor: '#ffffff',
      textAlign: 'center',
      textFrame: { ...DEFAULT_TEXT_FRAME },
      pulse: false,
      pulseIntensity: 0.3,
    };
  }
  if (type === '3d') {
    const threeDEffect = (variant as ThreeDEffectName) ?? DEFAULT_THREE_D_EFFECT;
    return {
      ...base,
      layerType: '3d',
      blendMode: 'source-over',
      threeDEffect,
      threeDParams: getThreeDEffectDefaults(threeDEffect),
      palette: 'neon',
    };
  }
  if (type === 'subtitles') {
    return {
      ...base,
      layerType: 'subtitles',
      blendMode: 'source-over',
      cues: [],
      subtitleSource: 'manual',
      fontFamily: 'Roboto',
      fontSize: SUBTITLE_FONT_SIZE,
      fontWeight: 'normal',
      textColor: '#ffffff',
      textAlign: 'center',
      textFrame: { ...DEFAULT_SUBTITLE_FRAME },
      textStrokeEnabled: true,
      textStrokeColor: '#000000',
      textStrokeOpacity: 1,
      textStrokeWidth: 4,
      pulse: false,
      pulseIntensity: 0.3,
    };
  }
  return {
    ...base,
    layerType: 'effect',
    blendMode: 'source-over',
    effect: (variant as EffectName) ?? 'waveform',
    palette: 'neon',
  };
}
