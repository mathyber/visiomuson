import type { EffectName } from '@shared/effects/registry.js';
import type { SpectrumStyle } from '@shared/spectrum/registry.js';
import type { SpectrumCommonSettings } from '@shared/spectrum/common.js';
import type { ShapeKind, ShapeLayerData } from '@shared/renderUtils.js';

export interface Layer {
  id: string;
  layerType?: 'effect' | 'spectrum' | 'image' | 'text' | 'shape';  // undefined means 'effect'
  postFx?: {
    blurPx?: number;      // 0..64
    brightness?: number;  // 0..3, 1 = neutral
  };
  // Effect fields
  effect?: EffectName;
  palette?: string;
  customPalette?: string[];
  effectSpectrumCommon?: SpectrumCommonSettings;
  effectParams?: Record<string, unknown>;
  // Spectrum fields
  spectrumStyle?: SpectrumStyle;
  spectrumCommon?: SpectrumCommonSettings;
  spectrumParams?: Record<string, unknown>;
  // Image fields
  imageDataUrl?: string;    // data URL or /api/projects/:id/images/:file (resolved server-side)
  imageName?: string;
  fit?: 'contain' | 'cover' | 'fill' | 'none';
  imageClipMaskEnabled?: boolean;
  imageClipShapeKind?: ShapeKind;
  imageClipGeometry?: ShapeLayerData['shapeGeometry'];
  imageClipStyle?: ShapeLayerData['shapeStyle'];
  imageClipRepeat?: ShapeLayerData['shapeRepeat'];
  imageClipAudio?: ShapeLayerData['shapeAudio'];
  imageClipPanX?: number;
  imageClipPanY?: number;
  pulse?: boolean;
  pulseIntensity?: number;  // 0..1
  spin?: boolean;
  spinSpeedDegPerSec?: number;
  // Text fields
  text?: string;
  fontFamily?: string;
  fontSize?: number;         // in "1080p units", scaled by canvas height/1080
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textColor?: string;        // hex, default '#ffffff'
  textDecoration?: 'none' | 'underline' | 'line-through';
  textStrokeEnabled?: boolean;
  textStrokeColor?: string;    // hex, default '#000000'
  textStrokeOpacity?: number;  // 0..1, default 1
  textStrokeWidth?: number;    // in "1080p units", default 3
  textAlign?: 'left' | 'center' | 'right';
  textLineHeight?: number;
  textFrame?: { x: number; y: number; w: number; h: number };
  // Shape fields
  shapeKind?: ShapeKind;
  shapeStyle?: {
    renderMode?: 'fill' | 'stroke' | 'fill+stroke';
    fillColor?: string;
    fillOpacity?: number;
    strokeColor?: string;
    strokeOpacity?: number;
    strokeWidth?: number;
  };
  shapeGeometry?: {
    width?: number;
    height?: number;
    cornerRadius?: number;
    sides?: number;
    lineCap?: 'butt' | 'round' | 'square';
  };
  shapeRepeat?: {
    distributionMode?: 'single' | 'repeat';
    repeatCount?: number;
    layout?: 'grid' | 'radial';
    gapX?: number;
    gapY?: number;
    radialRadius?: number;
    radialStartAngle?: number;
    jitter?: number;
    autoFitToCanvas?: boolean;
    seed?: number;
  };
  shapeAudio?: {
    pulseMode?: 'none' | 'scale' | 'strokeWidth' | 'fillOpacity';
    pulseAmount?: number;
  };
  // Crop (fraction of canvas to clip from each edge, 0..1)
  cropLeft?: number;
  cropRight?: number;
  cropTop?: number;
  cropBottom?: number;
  // Per-layer audio overrides (undefined = use global setting)
  layerSensitivity?: number;  // 0.2..3, default undefined (use global)
  layerSmoothing?: number;    // 0..0.99, default undefined (use global)
  // Timeline
  startTime?: number | null;  // seconds from audio start; null/undefined = from beginning
  endTime?: number | null;    // seconds; null/undefined = until end
  // Common
  opacity: number;  // 0..1
  blendMode: string; // 'source-over' | 'screen' | 'lighter' | 'multiply'
  transform?: Transform;
}

export interface Transform {
  rotation: number;
  mirrorX: boolean;
  mirrorY: boolean;
  offsetX: number;
  offsetY: number;
  scale: number;
  scaleX: number;
  scaleY: number;
}
