import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'fs';
import { join, extname } from 'path';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { renderJobs, projects } from '../db/schema.js';
import { eq, and, lt, isNotNull, desc, sql, or } from 'drizzle-orm';
import { authenticate, requireVerifiedEmail } from '../auth/middleware.js';
import type { RenderSettings } from './worker.js';
import type { Transform, Layer } from './types.js';
import { effectNames, type EffectName } from '@shared/effects/registry.js';
import { spectrumStyles, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { buildBrandSuffixFromUrl, buildExportFilename } from '@shared/exportFilename.js';
import { config } from '../config.js';
import { probeAudioDurationSeconds } from './probeAudioDuration.js';
import { probeVideoDurationSeconds } from './probeVideoDuration.js';
import { getRenderPreflightCapabilities } from './preflightCapabilities.js';
import { getRenderPolicySnapshot } from './policy.js';
import { extractRenderTechnical } from './jobSummary.js';
import {
  MAX_AUDIO_FILE_SIZE_BYTES,
  validateAudioUploadMeta,
} from '../uploads/audioValidation.js';
import { evaluateServerRenderPreflight } from '@shared/renderPreflight.js';
import { normalizeRenderRange } from '@shared/renderRange.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BEAT_MIN_LEVEL } from '@shared/audioDefaults.js';
import { resolveTextFrame, isShapeKind } from '@shared/renderUtils.js';
import { applyStorageDelta, checkStorageQuota, estimateRenderOutputBytes, getFileSizeBytes } from '../storage/stats.js';
import { resolveProjectAudioDiskPath } from '../projects/projectAudio.js';

const OUTPUT_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const DEFAULT_TRANSFORM: Transform = {
  rotation: 0,
  mirrorX: false,
  mirrorY: false,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
};

interface RenderListQuery {
  cursor?: string;
  limit?: string;
}

function normalizeEffect(raw: unknown): EffectName {
  const v = typeof raw === 'string' ? raw : 'waveform';
  return (effectNames as string[]).includes(v) ? (v as EffectName) : 'waveform';
}

function normalizeSpectrumStyle(raw: unknown): SpectrumStyle {
  const v = typeof raw === 'string' ? raw : 'bars';
  return (spectrumStyles as string[]).includes(v) ? (v as SpectrumStyle) : 'bars';
}

interface RenderValidationLimits {
  maxRenderWidth: number;
  maxRenderHeight: number;
  maxRenderFps: number;
  maxRenderVideoBitrate: number;
}

function parseSettings(raw: unknown, limits: RenderValidationLimits): RenderSettings {
  if (!raw || typeof raw !== 'object') {
    throw new Error('settings must be a JSON object');
  }

  const s = raw as Record<string, unknown>;

  const width = typeof s.width === 'number' ? s.width : 1280;
  const height = typeof s.height === 'number' ? s.height : 720;
  const fps = typeof s.fps === 'number' ? s.fps : 30;
  const sensitivity = typeof s.sensitivity === 'number' ? s.sensitivity : DEFAULT_AUDIO_SENSITIVITY;
  const smoothing = typeof s.smoothing === 'number' ? s.smoothing : DEFAULT_AUDIO_SMOOTHING;
  const beatMinLevel = typeof s.beatMinLevel === 'number' && Number.isFinite(s.beatMinLevel)
    ? Math.max(0, Math.min(1, s.beatMinLevel))
    : DEFAULT_BEAT_MIN_LEVEL;
  const videoBitrate = typeof s.videoBitrate === 'number' ? s.videoBitrate : 4000000;
  const quality = typeof s.quality === 'string' ? s.quality : 'high';
  const backgroundColor = typeof s.backgroundColor === 'string' ? s.backgroundColor : '#0a0a0f';

  const normalizeTransform = (raw: unknown): Transform => {
    const r = raw && typeof raw === 'object' ? (raw as Partial<Transform>) : {};
    return {
      rotation: typeof r.rotation === 'number' ? r.rotation : DEFAULT_TRANSFORM.rotation,
      mirrorX: typeof r.mirrorX === 'boolean' ? r.mirrorX : DEFAULT_TRANSFORM.mirrorX,
      mirrorY: typeof r.mirrorY === 'boolean' ? r.mirrorY : DEFAULT_TRANSFORM.mirrorY,
      offsetX: typeof r.offsetX === 'number' ? r.offsetX : DEFAULT_TRANSFORM.offsetX,
      offsetY: typeof r.offsetY === 'number' ? r.offsetY : DEFAULT_TRANSFORM.offsetY,
      scale: typeof r.scale === 'number' ? r.scale : DEFAULT_TRANSFORM.scale,
      scaleX: typeof r.scaleX === 'number' ? r.scaleX : DEFAULT_TRANSFORM.scaleX,
      scaleY: typeof r.scaleY === 'number' ? r.scaleY : DEFAULT_TRANSFORM.scaleY,
    };
  };

  const transform = normalizeTransform(s.transform);

  if (!Number.isFinite(width) || width <= 0 || width > limits.maxRenderWidth) {
    throw new Error(`width must be in range 1..${limits.maxRenderWidth}`);
  }
  if (!Number.isFinite(height) || height <= 0 || height > limits.maxRenderHeight) {
    throw new Error(`height must be in range 1..${limits.maxRenderHeight}`);
  }
  if (!Number.isFinite(fps) || fps <= 0 || fps > limits.maxRenderFps) {
    throw new Error(`fps must be in range 1..${limits.maxRenderFps}`);
  }
  if (!Number.isFinite(videoBitrate) || videoBitrate <= 0 || videoBitrate > limits.maxRenderVideoBitrate) {
    throw new Error(`videoBitrate must be in range 1..${limits.maxRenderVideoBitrate}`);
  }

  let layers: Layer[];
  if (Array.isArray(s.layers) && s.layers.length > 0) {
    layers = (s.layers as Layer[]).map((l) => {
      const normCrop = (v: unknown) => typeof v === 'number' ? Math.max(0, Math.min(1, v)) : 0;
      const normPostFx = (raw: unknown): Layer['postFx'] | undefined => {
        if (!raw || typeof raw !== 'object') return undefined;
        const v = raw as { blurPx?: unknown; brightness?: unknown };
        const blurPx = typeof v.blurPx === 'number' ? Math.max(0, Math.min(64, v.blurPx)) : 0;
        const brightness = typeof v.brightness === 'number' ? Math.max(0, Math.min(3, v.brightness)) : 1;
        if (blurPx <= 0 && Math.abs(brightness - 1) < 1e-6) return undefined;
        return {
          ...(blurPx > 0 ? { blurPx } : {}),
          ...(Math.abs(brightness - 1) >= 1e-6 ? { brightness } : {}),
        };
      };
      const base = {
        id: String(l.id ?? 'layer'),
        opacity: typeof l.opacity === 'number' ? Math.max(0, Math.min(1, l.opacity)) : 1,
        blendMode: String(l.blendMode ?? 'source-over'),
        transform: normalizeTransform(l.transform),
        postFx: normPostFx(l.postFx),
        cropLeft: normCrop(l.cropLeft),
        cropRight: normCrop(l.cropRight),
        cropTop: normCrop(l.cropTop),
        cropBottom: normCrop(l.cropBottom),
        layerSensitivity: typeof l.layerSensitivity === 'number' ? Math.max(0.2, Math.min(3, l.layerSensitivity)) : undefined,
        layerSmoothing: typeof l.layerSmoothing === 'number' ? Math.max(0, Math.min(0.99, l.layerSmoothing)) : undefined,
        startTime: typeof l.startTime === 'number' ? l.startTime : null,
        endTime: typeof l.endTime === 'number' ? l.endTime : null,
        spin: typeof l.spin === 'boolean' ? l.spin : false,
        spinSpeedDegPerSec: typeof l.spinSpeedDegPerSec === 'number' && Number.isFinite(l.spinSpeedDegPerSec)
          ? Math.max(-1080, Math.min(1080, l.spinSpeedDegPerSec))
          : 45,
      };
      if (l.layerType === 'image') {
        const imageClipMaskEnabled = typeof l.imageClipMaskEnabled === 'boolean' ? l.imageClipMaskEnabled : undefined;
        let imageClipShapeKind = isShapeKind(l.imageClipShapeKind) ? l.imageClipShapeKind : undefined;
        if (imageClipShapeKind === 'line') imageClipShapeKind = 'rect';

        const clipExtra: Record<string, unknown> = {};
        if (imageClipMaskEnabled !== undefined) {
          clipExtra.imageClipMaskEnabled = imageClipMaskEnabled;
        }

        const wantMaskData =
          (imageClipMaskEnabled !== false && (imageClipShapeKind || imageClipMaskEnabled === true))
          || (l.imageClipGeometry && typeof l.imageClipGeometry === 'object')
          || (l.imageClipStyle && typeof l.imageClipStyle === 'object')
          || (l.imageClipRepeat && typeof l.imageClipRepeat === 'object')
          || (l.imageClipAudio && typeof l.imageClipAudio === 'object')
          || typeof l.imageClipPanX === 'number'
          || typeof l.imageClipPanY === 'number';

        if (wantMaskData) {
          const kind = imageClipShapeKind ?? 'rect';
          const g = (l.imageClipGeometry && typeof l.imageClipGeometry === 'object')
            ? (l.imageClipGeometry as Record<string, unknown>)
            : {};
          const legacyLineTh = typeof g.lineThickness === 'number' ? Math.max(1, Math.min(100, g.lineThickness)) : undefined;
          const st = (l.imageClipStyle && typeof l.imageClipStyle === 'object')
            ? (l.imageClipStyle as Record<string, unknown>)
            : {};
          const clipRenderMode = (['fill', 'stroke', 'fill+stroke'] as const).includes(st.renderMode as 'fill')
            ? st.renderMode as 'fill' | 'stroke' | 'fill+stroke'
            : 'fill+stroke';
          const clipStrokeW = typeof st.strokeWidth === 'number'
            ? Math.max(1, Math.min(100, st.strokeWidth))
            : (legacyLineTh ?? 4);
          const rp = (l.imageClipRepeat && typeof l.imageClipRepeat === 'object')
            ? (l.imageClipRepeat as Record<string, unknown>)
            : {};
          const clipDistributionMode = (['single', 'repeat'] as const).includes(rp.distributionMode as 'single')
            ? rp.distributionMode as 'single' | 'repeat'
            : 'single';
          const clipLayout = (['grid', 'radial'] as const).includes(rp.layout as 'grid')
            ? rp.layout as 'grid' | 'radial'
            : 'grid';
          const clipLineCap = (['butt', 'round', 'square'] as const).includes(g.lineCap as 'round')
            ? g.lineCap as 'butt' | 'round' | 'square'
            : 'round';
          const aud = (l.imageClipAudio && typeof l.imageClipAudio === 'object')
            ? (l.imageClipAudio as Record<string, unknown>)
            : {};
          const clipPulseMode = (['none', 'scale', 'strokeWidth', 'fillOpacity'] as const).includes(aud.pulseMode as 'none')
            ? aud.pulseMode as 'none' | 'scale' | 'strokeWidth' | 'fillOpacity'
            : 'scale';
          clipExtra.imageClipShapeKind = kind;
          clipExtra.imageClipGeometry = {
            width: typeof g.width === 'number' ? Math.max(1, Math.min(5000, g.width)) : 200,
            height: typeof g.height === 'number' ? Math.max(1, Math.min(5000, g.height)) : 200,
            cornerRadius: typeof g.cornerRadius === 'number' ? Math.max(0, Math.min(200, g.cornerRadius)) : 0,
            sides: typeof g.sides === 'number' ? Math.max(3, Math.min(16, Math.round(g.sides))) : 5,
            lineCap: clipLineCap,
          };
          clipExtra.imageClipStyle = {
            renderMode: clipRenderMode,
            fillColor: typeof st.fillColor === 'string' ? st.fillColor : '#ffffff',
            fillOpacity: typeof st.fillOpacity === 'number' ? Math.max(0, Math.min(1, st.fillOpacity)) : 0.18,
            strokeColor: typeof st.strokeColor === 'string' ? st.strokeColor : '#ffffff',
            strokeOpacity: typeof st.strokeOpacity === 'number' ? Math.max(0, Math.min(1, st.strokeOpacity)) : 1,
            strokeWidth: clipStrokeW,
          };
          clipExtra.imageClipRepeat = {
            distributionMode: clipDistributionMode,
            repeatCount: typeof rp.repeatCount === 'number' ? Math.max(1, Math.min(1000, Math.round(rp.repeatCount))) : 1,
            layout: clipLayout,
            gapX: typeof rp.gapX === 'number' ? Math.max(0, Math.min(400, rp.gapX)) : 12,
            gapY: typeof rp.gapY === 'number' ? Math.max(0, Math.min(400, rp.gapY)) : 12,
            radialRadius: typeof rp.radialRadius === 'number' ? Math.max(0, Math.min(400, rp.radialRadius)) : 25,
            radialStartAngle: typeof rp.radialStartAngle === 'number' ? Math.max(-360, Math.min(360, rp.radialStartAngle)) : 0,
            jitter: typeof rp.jitter === 'number' ? Math.max(0, Math.min(1, rp.jitter)) : 0,
            autoFitToCanvas: typeof rp.autoFitToCanvas === 'boolean' ? rp.autoFitToCanvas : false,
            seed: typeof rp.seed === 'number' ? Math.max(1, Math.min(999_999, Math.round(rp.seed))) : 1,
          };
          clipExtra.imageClipAudio = {
            pulseMode: clipPulseMode,
            pulseAmount: typeof aud.pulseAmount === 'number' ? Math.max(0, Math.min(1, aud.pulseAmount)) : 0.3,
          };
          clipExtra.imageClipPanX = typeof l.imageClipPanX === 'number' ? Math.max(-1, Math.min(1, l.imageClipPanX)) : 0;
          clipExtra.imageClipPanY = typeof l.imageClipPanY === 'number' ? Math.max(-1, Math.min(1, l.imageClipPanY)) : 0;
        }
        return {
          ...base,
          layerType: 'image' as const,
          imageDataUrl: typeof l.imageDataUrl === 'string' ? l.imageDataUrl : '',
          imageName: typeof l.imageName === 'string' ? l.imageName : undefined,
          fit: (['contain', 'cover', 'fill', 'none'] as const).includes(l.fit as 'contain')
            ? l.fit
            : 'contain' as const,
          pulse: typeof l.pulse === 'boolean' ? l.pulse : false,
          pulseIntensity: typeof l.pulseIntensity === 'number' ? l.pulseIntensity : 0.3,
          ...clipExtra,
        };
      }
      if (l.layerType === 'text') {
        return {
          ...base,
          layerType: 'text' as const,
          text: typeof l.text === 'string' ? l.text : '',
          fontFamily: typeof l.fontFamily === 'string' && l.fontFamily.trim().length > 0 ? l.fontFamily.trim() : 'Roboto',
          fontSize: typeof l.fontSize === 'number' ? l.fontSize : 64,
          fontWeight: (l.fontWeight === 'bold' ? 'bold' : 'normal') as 'normal' | 'bold',
          fontStyle: (l.fontStyle === 'italic' ? 'italic' : 'normal') as 'normal' | 'italic',
          textColor: typeof l.textColor === 'string' ? l.textColor : '#ffffff',
          textDecoration: (['none', 'underline', 'line-through'] as const).includes(l.textDecoration as 'none')
            ? l.textDecoration as 'none' | 'underline' | 'line-through'
            : 'none' as const,
          textStrokeEnabled: typeof l.textStrokeEnabled === 'boolean' ? l.textStrokeEnabled : false,
          textStrokeColor: typeof l.textStrokeColor === 'string' ? l.textStrokeColor : '#000000',
          textStrokeOpacity: typeof l.textStrokeOpacity === 'number' ? Math.max(0, Math.min(1, l.textStrokeOpacity)) : 1,
          textStrokeWidth: typeof l.textStrokeWidth === 'number' ? l.textStrokeWidth : 3,
          textAlign: (['left', 'center', 'right'] as const).includes(l.textAlign as 'left')
            ? l.textAlign as 'left' | 'center' | 'right'
            : 'center' as const,
          textLineHeight: typeof l.textLineHeight === 'number' && Number.isFinite(l.textLineHeight)
            ? Math.max(1, Math.min(3, l.textLineHeight))
            : 1.25,
          textFrame: resolveTextFrame(l.textFrame),
          pulse: typeof l.pulse === 'boolean' ? l.pulse : false,
          pulseIntensity: typeof l.pulseIntensity === 'number' ? l.pulseIntensity : 0.3,
        };
      }
      if (l.layerType === 'shape') {
        const shapeKind = isShapeKind(l.shapeKind) ? l.shapeKind : 'rect';
        const shapeRenderMode = (['fill', 'stroke', 'fill+stroke'] as const).includes(l.shapeStyle?.renderMode as 'fill')
          ? l.shapeStyle?.renderMode as 'fill' | 'stroke' | 'fill+stroke'
          : 'fill+stroke';
        const shapePulseMode = (['none', 'scale', 'strokeWidth', 'fillOpacity'] as const).includes(l.shapeAudio?.pulseMode as 'none')
          ? l.shapeAudio?.pulseMode as 'none' | 'scale' | 'strokeWidth' | 'fillOpacity'
          : 'scale';
        const shapeDistributionMode = (['single', 'repeat'] as const).includes(l.shapeRepeat?.distributionMode as 'single')
          ? l.shapeRepeat?.distributionMode as 'single' | 'repeat'
          : 'single';
        const shapeLayout = (['grid', 'radial'] as const).includes(l.shapeRepeat?.layout as 'grid')
          ? l.shapeRepeat?.layout as 'grid' | 'radial'
          : 'grid';
        const shapeLineCap = (['butt', 'round', 'square'] as const).includes(l.shapeGeometry?.lineCap as 'round')
          ? l.shapeGeometry?.lineCap as 'butt' | 'round' | 'square'
          : 'round';

        return {
          ...base,
          layerType: 'shape' as const,
          shapeKind,
          shapeStyle: {
            renderMode: shapeRenderMode,
            fillColor: typeof l.shapeStyle?.fillColor === 'string' ? l.shapeStyle.fillColor : '#ffffff',
            fillOpacity: typeof l.shapeStyle?.fillOpacity === 'number' ? Math.max(0, Math.min(1, l.shapeStyle.fillOpacity)) : 0.18,
            strokeColor: typeof l.shapeStyle?.strokeColor === 'string' ? l.shapeStyle.strokeColor : '#ffffff',
            strokeOpacity: typeof l.shapeStyle?.strokeOpacity === 'number' ? Math.max(0, Math.min(1, l.shapeStyle.strokeOpacity)) : 1,
            strokeWidth: typeof l.shapeStyle?.strokeWidth === 'number' ? Math.max(1, Math.min(100, l.shapeStyle.strokeWidth)) : 4,
          },
          shapeGeometry: {
            width: typeof l.shapeGeometry?.width === 'number' ? Math.max(1, Math.min(5000, l.shapeGeometry.width)) : 200,
            height: typeof l.shapeGeometry?.height === 'number' ? Math.max(1, Math.min(5000, l.shapeGeometry.height)) : 200,
            cornerRadius: typeof l.shapeGeometry?.cornerRadius === 'number' ? Math.max(0, Math.min(200, l.shapeGeometry.cornerRadius)) : 0,
            sides: typeof l.shapeGeometry?.sides === 'number' ? Math.max(3, Math.min(16, Math.round(l.shapeGeometry.sides))) : 5,
            lineCap: shapeLineCap,
          },
          shapeRepeat: {
            distributionMode: shapeDistributionMode,
            repeatCount: typeof l.shapeRepeat?.repeatCount === 'number' ? Math.max(1, Math.min(1000, Math.round(l.shapeRepeat.repeatCount))) : 1,
            layout: shapeLayout,
            gapX: typeof l.shapeRepeat?.gapX === 'number' ? Math.max(0, Math.min(400, l.shapeRepeat.gapX)) : 12,
            gapY: typeof l.shapeRepeat?.gapY === 'number' ? Math.max(0, Math.min(400, l.shapeRepeat.gapY)) : 12,
            radialRadius: typeof l.shapeRepeat?.radialRadius === 'number' ? Math.max(0, Math.min(400, l.shapeRepeat.radialRadius)) : 25,
            radialStartAngle: typeof l.shapeRepeat?.radialStartAngle === 'number' ? Math.max(-360, Math.min(360, l.shapeRepeat.radialStartAngle)) : 0,
            jitter: typeof l.shapeRepeat?.jitter === 'number' ? Math.max(0, Math.min(1, l.shapeRepeat.jitter)) : 0,
            autoFitToCanvas: typeof l.shapeRepeat?.autoFitToCanvas === 'boolean' ? l.shapeRepeat.autoFitToCanvas : false,
            seed: typeof l.shapeRepeat?.seed === 'number' ? Math.max(1, Math.min(999_999, Math.round(l.shapeRepeat.seed))) : 1,
          },
          shapeAudio: {
            pulseMode: shapePulseMode,
            pulseAmount: typeof l.shapeAudio?.pulseAmount === 'number' ? Math.max(0, Math.min(1, l.shapeAudio.pulseAmount)) : 0.3,
          },
        };
      }
      if (l.layerType === 'spectrum') {
        return {
          ...base,
          layerType: 'spectrum' as const,
          spectrumStyle: normalizeSpectrumStyle(l.spectrumStyle),
          palette: String(l.palette ?? 'neon'),
          customPalette: Array.isArray(l.customPalette)
            ? (l.customPalette as unknown[]).filter(c => typeof c === 'string') as string[]
            : undefined,
          spectrumCommon: l.spectrumCommon !== null && typeof l.spectrumCommon === 'object' && !Array.isArray(l.spectrumCommon)
            ? {
              floorCut: typeof (l.spectrumCommon as { floorCut?: unknown }).floorCut === 'number'
                ? Math.max(0, Math.min(0.9, (l.spectrumCommon as { floorCut: number }).floorCut))
                : undefined,
              power: typeof (l.spectrumCommon as { power?: unknown }).power === 'number'
                ? Math.max(1, Math.min(4, (l.spectrumCommon as { power: number }).power))
                : undefined,
              amplitude: typeof (l.spectrumCommon as { amplitude?: unknown }).amplitude === 'number'
                ? Math.max(0.1, Math.min(3, (l.spectrumCommon as { amplitude: number }).amplitude))
                : undefined,
            }
            : undefined,
          spectrumParams: l.spectrumParams !== null && typeof l.spectrumParams === 'object' && !Array.isArray(l.spectrumParams)
            ? l.spectrumParams as Record<string, unknown>
            : undefined,
          pulse: typeof l.pulse === 'boolean' ? l.pulse : false,
          pulseIntensity: typeof l.pulseIntensity === 'number' ? Math.max(0, Math.min(1, l.pulseIntensity)) : 0.3,
        };
      }
      return {
        ...base,
        layerType: 'effect' as const,
        effect: normalizeEffect(l.effect),
        palette: String(l.palette ?? 'neon'),
        customPalette: Array.isArray(l.customPalette)
          ? (l.customPalette as unknown[]).filter(c => typeof c === 'string') as string[]
          : undefined,
        effectSpectrumCommon: l.effectSpectrumCommon !== null && typeof l.effectSpectrumCommon === 'object' && !Array.isArray(l.effectSpectrumCommon)
          ? {
            floorCut: typeof (l.effectSpectrumCommon as { floorCut?: unknown }).floorCut === 'number'
              ? Math.max(0, Math.min(0.9, (l.effectSpectrumCommon as { floorCut: number }).floorCut))
              : undefined,
            power: typeof (l.effectSpectrumCommon as { power?: unknown }).power === 'number'
              ? Math.max(1, Math.min(4, (l.effectSpectrumCommon as { power: number }).power))
              : undefined,
            amplitude: typeof (l.effectSpectrumCommon as { amplitude?: unknown }).amplitude === 'number'
              ? Math.max(0.1, Math.min(3, (l.effectSpectrumCommon as { amplitude: number }).amplitude))
              : undefined,
          }
          : undefined,
        effectParams: l.effectParams !== null && typeof l.effectParams === 'object' && !Array.isArray(l.effectParams)
          ? l.effectParams as Record<string, unknown>
          : undefined,
        pulse: typeof l.pulse === 'boolean' ? l.pulse : false,
        pulseIntensity: typeof l.pulseIntensity === 'number' ? Math.max(0, Math.min(1, l.pulseIntensity)) : 0.3,
      };
    });
  } else {
    layers = [];
  }

  const removeWatermark = typeof s.removeWatermark === 'boolean' ? s.removeWatermark : false;
  const browserRender = typeof s.browserRender === 'boolean' ? s.browserRender : false;
  const timelineMode = typeof s.timelineMode === 'boolean' ? s.timelineMode : false;
  const renderStartSec = typeof s.renderStartSec === 'number' && Number.isFinite(s.renderStartSec)
    ? s.renderStartSec
    : null;
  const renderEndSec = typeof s.renderEndSec === 'number' && Number.isFinite(s.renderEndSec)
    ? s.renderEndSec
    : null;
  if (renderStartSec !== null && renderStartSec < 0) throw new Error('renderStartSec must be >= 0');
  if (renderEndSec !== null && renderEndSec < 0) throw new Error('renderEndSec must be >= 0');

  return {
    layers,
    transform,
    backgroundColor,
    sensitivity,
    smoothing,
    beatMinLevel,
    width,
    height,
    fps,
    videoBitrate,
    quality,
    removeWatermark,
    browserRender,
    timelineMode,
    renderStartSec,
    renderEndSec,
  };
}

function buildPreflightErrorMessage(reason: string): string {
  switch (reason) {
    case 'fps120Disabled':
      return '120 fps server render is disabled on this server tier';
    case 'fps120Complex':
      return 'Current 120 fps server export is too heavy for this server tier';
    case 'fpsAboveRecommended':
      return 'Current server export exceeds recommended FPS for this server tier';
    case 'highComplexity':
      return 'Current server export is heavy and may fail on this server tier';
    case 'veryHighComplexity':
      return 'Current server export is too heavy for this server tier';
    default:
      return 'Current server export is not allowed on this server tier';
  }
}

async function resolveProjectImagePaths(settings: RenderSettings, userId: string | null): Promise<void> {
  for (const layer of settings.layers) {
    if (layer.layerType !== 'image' || !layer.imageDataUrl) continue;
    const resolved = await resolveProjectImagePath(layer.imageDataUrl, userId);
    layer.imageDataUrl = resolved;
  }
}

async function resolveProjectImagePath(url: string, userId: string | null): Promise<string> {
  const privateMatch = url.match(/^(?:https?:\/\/[^/]+)?\/api\/projects\/([^/]+)\/images\/([^/]+)$/);
  if (privateMatch) {
    if (!userId) throw new Error('Authentication required for project images');
    const [, projectId, fileName] = privateMatch;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
      .get();
    if (!project) throw new Error('Project not found');
    const imagePath = join(config.uploadsDir, userId, projectId, 'images', fileName);
    if (!existsSync(imagePath)) throw new Error('Image not found');
    return imagePath;
  }

  const demoMatch = url.match(/^(?:https?:\/\/[^/]+)?\/api\/demo-projects\/([^/]+)\/images\/([^/]+)$/);
  if (!demoMatch) return url;
  const [, projectId, fileName] = demoMatch;
  const project = db
    .select({ id: projects.id, userId: projects.userId, isDemoProject: projects.isDemoProject })
    .from(projects)
    .where(eq(projects.id, projectId))
    .get();
  if (!project || !project.isDemoProject) throw new Error('Project not found');
  const imagePath = join(config.uploadsDir, project.userId, projectId, 'images', fileName);
  if (!existsSync(imagePath)) throw new Error('Image not found');
  return imagePath;
}

function queuePositionFromDb(jobId: string): number {
  const job = db.select().from(renderJobs).where(eq(renderJobs.id, jobId)).get();
  if (!job || job.status !== 'queued') return 0;
  const before = db
    .select({ count: sql<number>`count(*)` })
    .from(renderJobs)
    .where(and(eq(renderJobs.status, 'queued'), lt(renderJobs.createdAt, job.createdAt)))
    .get();
  return (before?.count ?? 0) + 1;
}

function firstHeaderValue(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function deriveRequestUrlLike(request: { headers: Record<string, string | string[] | undefined> }): string | null {
  const origin = firstHeaderValue(request.headers.origin);
  if (origin) return origin;

  const forwardedHost = firstHeaderValue(request.headers['x-forwarded-host']);
  if (forwardedHost) return forwardedHost.split(',')[0]?.trim() ?? null;

  return firstHeaderValue(request.headers.host);
}

function buildSafeContentDisposition(filename: string): string {
  // RFC 5987: UTF-8 filename for modern clients + ASCII fallback for strict parsers.
  const asciiFallback = filename
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/["\\]/g, '')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/\s+/g, ' ')
    .trim() || 'download.mp4';

  const encodedUtf8 = encodeURIComponent(filename);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

function startCleanupJob(): void {
  const run = () => {
    const cutoff = Date.now() - OUTPUT_TTL_MS;
    const expired = db
      .select()
      .from(renderJobs)
      .where(
        and(
          isNotNull(renderJobs.completedAt),
          lt(renderJobs.completedAt, cutoff),
        ),
      )
      .all();

    for (const job of expired) {
      const releasedBytes = getFileSizeBytes(job.outputPath) + getFileSizeBytes(job.thumbnailPath);
      const jobDir = join(config.outputsDir, job.id);
      try { rmSync(jobDir, { recursive: true, force: true }); } catch { /* ignore */ }
      db.update(renderJobs)
        .set({ outputPath: null, thumbnailPath: null })
        .where(eq(renderJobs.id, job.id))
        .run();
      if (job.userId && releasedBytes > 0) {
        applyStorageDelta(job.userId, { renderOutputsBytes: -releasedBytes });
      }
    }
  };
  run(); // clean up leftovers on startup
  setInterval(run, 60 * 60 * 1000); // then every hour
}

function normalizePageLimit(raw: string | undefined, fallback: number, max: number): number {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
}

function parseCursor(raw: string | undefined): { ts: number; id: string } | null {
  if (!raw) return null;
  const separator = raw.indexOf(':');
  if (separator <= 0) return null;
  const ts = Number.parseInt(raw.slice(0, separator), 10);
  const id = raw.slice(separator + 1);
  if (!Number.isFinite(ts) || !id) return null;
  return { ts, id };
}

function encodeCursor(ts: number | null, id: string | null): string | null {
  if (!ts || !id) return null;
  return `${ts}:${id}`;
}

export default async function renderRoutes(app: FastifyInstance): Promise<void> {
  await app.register(multipart, {
    limits: {
      fileSize: MAX_AUDIO_FILE_SIZE_BYTES,
      fieldSize: 50 * 1024 * 1024,  // 50MB for settings JSON (covers 3×5MB images as base64)
    },
  });

  // POST / — create a render job
  app.post('/', { preHandler: [authenticate, requireVerifiedEmail] }, async (request, reply) => {
    const userId = request.userId ?? '';
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
    const policySnapshot = getRenderPolicySnapshot();
    const policy = policySnapshot.effective;
    if (policy.serverRenderAccess === 'disabled' || (policy.serverRenderAccess === 'admin' && request.userRole !== 'admin')) {
      return reply.status(403).send({
        error: 'Server render is not available',
        errorCode: 'SERVER_RENDER_DISABLED',
      });
    }

    const queuedCount = db
      .select({ count: sql<number>`count(*)` })
      .from(renderJobs)
      .where(and(eq(renderJobs.userId, userId), eq(renderJobs.status, 'queued')))
      .get()?.count ?? 0;
    if (queuedCount >= policy.maxQueuedRenderJobsPerUser) {
      return reply.status(429).send({
        error: `Too many queued render jobs (max ${policy.maxQueuedRenderJobsPerUser})`,
        errorCode: 'RENDER_QUEUE_LIMIT_EXCEEDED',
      });
    }

    const processingCount = db
      .select({ count: sql<number>`count(*)` })
      .from(renderJobs)
      .where(and(eq(renderJobs.userId, userId), eq(renderJobs.status, 'processing')))
      .get()?.count ?? 0;
    if (processingCount >= policy.maxProcessingRenderJobsPerUser) {
      return reply.status(429).send({
        error: `Too many active render jobs (max ${policy.maxProcessingRenderJobsPerUser})`,
        errorCode: 'RENDER_ACTIVE_LIMIT_EXCEEDED',
      });
    }

    const jobId = nanoid();
    const jobOutputDir = join(config.outputsDir, jobId);
    mkdirSync(jobOutputDir, { recursive: true });

    // Parse multipart: audio file + settings JSON field
    const parts = request.parts();
    let audioFilePath: string | null = null;
    let rawSettings: unknown = null;
    let requestedProjectId: string | null = null;

    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'audio') {
        const audioMeta = validateAudioUploadMeta({
          filename: part.filename,
          mimetype: part.mimetype,
        });
        if (!audioMeta.ok) {
          return reply.status(400).send({ error: audioMeta.error });
        }

        const ext = audioMeta.ext;
        audioFilePath = join(jobOutputDir, `input${ext}`);

        const { createWriteStream } = await import('fs');
        const { pipeline } = await import('stream/promises');
        try {
          await pipeline(part.file, createWriteStream(audioFilePath));
        } catch {
          try { rmSync(audioFilePath, { force: true }); } catch { /* ignore */ }
          return reply.status(400).send({ error: `Audio file exceeds ${Math.floor(MAX_AUDIO_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
        }

        if (part.file.truncated) {
          try { rmSync(audioFilePath, { force: true }); } catch { /* ignore */ }
          return reply.status(400).send({ error: `Audio file exceeds ${Math.floor(MAX_AUDIO_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
        }
      } else if (part.type === 'field' && part.fieldname === 'settings') {
        try {
          rawSettings = JSON.parse(part.value as string);
        } catch {
          return reply.status(400).send({ error: 'settings must be valid JSON' });
        }
      } else if (part.type === 'field' && part.fieldname === 'projectId') {
        const raw = String(part.value ?? '').trim();
        requestedProjectId = raw || null;
      }
    }

    if (!audioFilePath) {
      if (requestedProjectId && userId) {
        const projectWithAudio = db
          .select({
            audioAssetId: projects.audioAssetId,
          })
          .from(projects)
          .where(and(eq(projects.id, requestedProjectId), eq(projects.userId, userId)))
          .get();
        const resolved = projectWithAudio
          ? resolveProjectAudioDiskPath({
            audioAssetId: projectWithAudio.audioAssetId,
          })
          : null;
        if (resolved && existsSync(resolved)) {
          audioFilePath = resolved;
        }
      }
      if (!audioFilePath) {
        return reply.status(400).send({ error: 'audio file is required' });
      }
    }

    // Worker restores audio by scanning "input*" inside the job output directory.
    // If we reused a project-level audio path, mirror it into the job dir.
    const audioExt = extname(audioFilePath) || '.bin';
    const jobAudioPath = join(jobOutputDir, `input${audioExt}`);
    if (audioFilePath !== jobAudioPath) {
      try {
        copyFileSync(audioFilePath, jobAudioPath);
        audioFilePath = jobAudioPath;
      } catch {
        return reply.status(500).send({ error: 'Failed to prepare audio input for render' });
      }
    }

    let settings: RenderSettings;
    try {
      settings = parseSettings(rawSettings ?? {}, {
        maxRenderWidth: policy.maxRenderWidth,
        maxRenderHeight: policy.maxRenderHeight,
        maxRenderFps: policy.maxRenderFps,
        maxRenderVideoBitrate: policy.maxRenderVideoBitrate,
      });
      if (settings.browserRender && request.userRole !== 'admin') {
        return reply.status(403).send({ error: 'Admin access required' });
      }
      await resolveProjectImagePaths(settings, request.userId ?? null);
    } catch (err) {
      return reply.status(400).send({ error: String(err) });
    }

    const durationSec = await probeAudioDurationSeconds(config.ffmpegPath, audioFilePath);
    if (durationSec === null) {
      return reply.status(422).send({
        error: 'Cannot determine audio duration',
        errorCode: 'RENDER_AUDIO_DURATION_UNKNOWN',
      });
    }
    const renderRange = normalizeRenderRange({
      requestedStartSec: settings.renderStartSec,
      requestedEndSec: settings.renderEndSec,
      durationSec,
      fps: settings.fps,
    });
    if (!renderRange) {
      return reply.status(422).send({ error: 'Invalid export range' });
    }

    const preflight = evaluateServerRenderPreflight({
      width: settings.width,
      height: settings.height,
      fps: settings.fps,
      quality: settings.quality,
      durationSec: renderRange.durationSec,
      layers: settings.layers,
    }, getRenderPreflightCapabilities());
    const estimatedOutputBytes = estimateRenderOutputBytes(renderRange.durationSec, settings.videoBitrate);
    const storageQuota = checkStorageQuota(userId, estimatedOutputBytes);
    if (!storageQuota.ok) {
      return reply.status(429).send({
        error: 'Storage limit exceeded. Remove some media files or rendered outputs.',
        errorCode: 'STORAGE_QUOTA_EXCEEDED',
        maxStorageBytesPerUser: storageQuota.maxStorageBytesPerUser,
        usedBytes: storageQuota.usedBytes,
        reservedRenderBytes: storageQuota.reservedRenderBytes,
        requestedBytes: storageQuota.requestedBytes,
        availableBytes: storageQuota.availableBytes,
      });
    }

    // Preflight is advisory only in current policy mode.

    const now = Date.now();
    let projectId: string | null = null;
    if (requestedProjectId && request.userId) {
      const project = db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, requestedProjectId), eq(projects.userId, request.userId)))
        .get();
      if (project) projectId = project.id;
    }

    const storedSettings = {
      ...settings,
      renderStartSec: renderRange.startSec,
      renderEndSec: renderRange.endSec,
      durationSec: renderRange.durationSec,
      _policyVersion: policySnapshot.version,
    };

    // Persist job to DB
    db.insert(renderJobs)
      .values({
        id: jobId,
        projectId,
        userId,
        status: 'queued',
        progress: 0,
        retryCount: 0,
        startedAt: null,
        estimatedOutputBytes,
        settings: JSON.stringify(storedSettings),
        createdAt: now,
      })
      .run();

    return reply.status(202).send({ jobId });
  });

  app.get<{ Querystring: RenderListQuery }>(
    '/',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const userId = request.userId ?? '';
      if (!userId) return reply.status(401).send({ error: 'Unauthorized' });
      const limit = normalizePageLimit(request.query.limit, 24, 500);
      const cursor = parseCursor(request.query.cursor);
      const visibleStatuses = or(
        eq(renderJobs.status, 'queued'),
        eq(renderJobs.status, 'processing'),
        eq(renderJobs.status, 'done'),
      );
      const where = cursor
        ? and(
          eq(renderJobs.userId, userId),
          visibleStatuses,
          or(
            lt(renderJobs.createdAt, cursor.ts),
            and(eq(renderJobs.createdAt, cursor.ts), lt(renderJobs.id, cursor.id)),
          ),
        )
        : and(eq(renderJobs.userId, userId), visibleStatuses);

      const rawJobs = db
        .select()
        .from(renderJobs)
        .where(where)
        .orderBy(desc(renderJobs.createdAt), desc(renderJobs.id))
        .limit(limit + 1)
        .all();

      const pageJobs = rawJobs.slice(0, limit);

      const projectNameById = new Map<string, string>();
      const projectIds = [...new Set(pageJobs.map(job => job.projectId).filter((v): v is string => Boolean(v)))];
      for (const projectId of projectIds) {
        const project = db
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
          .get();
        if (project) projectNameById.set(project.id, project.name);
      }

      const jobs = await Promise.all(pageJobs.map(async (job) => {
        const hasOutput = !!job.outputPath && existsSync(job.outputPath);
        const durationSec = hasOutput && job.status === 'done' && job.outputPath
          ? await probeVideoDurationSeconds(config.ffmpegPath, job.outputPath).catch(() => null)
          : null;
        return {
          outputExpiresAt: job.completedAt ? job.completedAt + OUTPUT_TTL_MS : null,
          id: job.id,
          projectId: job.projectId,
          projectName: job.projectId ? (projectNameById.get(job.projectId) ?? null) : null,
          technical: extractRenderTechnical(job.settings, durationSec),
          status: job.status,
          progress: job.progress,
          error: job.error,
          errorCode: job.errorCode,
          retryCount: job.retryCount,
          startedAt: job.startedAt,
          createdAt: job.createdAt,
          completedAt: job.completedAt,
          hasOutput,
          hasThumbnail: !!job.thumbnailPath && existsSync(job.thumbnailPath),
          thumbnailUrl: !!job.thumbnailPath && existsSync(job.thumbnailPath)
            ? `/api/render/${job.id}/thumbnail`
            : null,
        };
      }));

      return reply.send({
        items: jobs,
        nextCursor: rawJobs.length > limit
          ? encodeCursor(pageJobs[pageJobs.length - 1]?.createdAt ?? null, pageJobs[pageJobs.length - 1]?.id ?? null)
          : null,
      });
    },
  );

  // DELETE /:jobId/output — delete rendered output file but keep the job record
  app.delete<{ Params: { jobId: string } }>(
    '/:jobId/output',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const { jobId } = request.params;

      const dbJob = db
        .select()
        .from(renderJobs)
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .get();

      if (!dbJob) {
        return reply.status(404).send({ error: 'Job not found' });
      }

      if (!dbJob.outputPath) {
        return reply.status(409).send({ error: 'Output file already deleted' });
      }

      const releasedBytes = getFileSizeBytes(dbJob.outputPath) + getFileSizeBytes(dbJob.thumbnailPath);
      try {
        rmSync(dbJob.outputPath, { force: true });
      } catch {
        // Ignore filesystem race conditions; DB is the source of truth.
      }
      if (dbJob.thumbnailPath) {
        try {
          rmSync(dbJob.thumbnailPath, { force: true });
        } catch {
          // Ignore filesystem race conditions; DB is the source of truth.
        }
      }

      db.update(renderJobs)
        .set({ outputPath: null, thumbnailPath: null })
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .run();
      if (request.userId && releasedBytes > 0) {
        applyStorageDelta(request.userId, { renderOutputsBytes: -releasedBytes });
      }

      return reply.send({ ok: true });
    },
  );

  // GET /:jobId — get job status
  app.get<{ Params: { jobId: string } }>(
    '/:jobId',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const { jobId } = request.params;

      const dbJob = db
        .select()
        .from(renderJobs)
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .get();

      if (!dbJob) {
        return reply.status(404).send({ error: 'Job not found' });
      }

      return reply.send({
        status: dbJob.status,
        progress: dbJob.progress,
        error: dbJob.error,
        errorCode: dbJob.errorCode,
        retryCount: dbJob.retryCount,
        ...(dbJob.status === 'queued' && { queuePosition: queuePositionFromDb(jobId) }),
      });
    },
  );

  // GET /:jobId/download — download rendered video
  app.get<{ Params: { jobId: string } }>(
    '/:jobId/download',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const { jobId } = request.params;

      const dbJob = db
        .select()
        .from(renderJobs)
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .get();

      if (!dbJob) {
        return reply.status(404).send({ error: 'Job not found' });
      }

      const status = dbJob.status;
      const outputPath = dbJob.outputPath;

      if (status !== 'done') {
        return reply.status(409).send({ error: `Job is not done (status: ${status})` });
      }

      if (!outputPath || !existsSync(outputPath)) {
        return reply.status(404).send({ error: 'Output file not found' });
      }

      const projectName = dbJob.projectId
        ? db
          .select({ name: projects.name })
          .from(projects)
          .where(and(eq(projects.id, dbJob.projectId), eq(projects.userId, request.userId ?? '')))
          .get()?.name
        : null;
      const filename = buildExportFilename(
        projectName ?? 'project',
        dbJob.completedAt ?? dbJob.createdAt ?? Date.now(),
        'server',
        'mp4',
        {
          technical: extractRenderTechnical(dbJob.settings),
          brandSuffix: buildBrandSuffixFromUrl(deriveRequestUrlLike(request)),
        },
      );

      const buffer = readFileSync(outputPath);
      return reply
        .header('Content-Type', 'video/mp4')
        .header('Content-Disposition', buildSafeContentDisposition(filename))
        .header('Content-Length', buffer.length)
        .send(buffer);
    },
  );

  // GET /:jobId/thumbnail — render thumbnail image
  app.get<{ Params: { jobId: string } }>(
    '/:jobId/thumbnail',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const { jobId } = request.params;

      const dbJob = db
        .select()
        .from(renderJobs)
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .get();

      if (!dbJob) {
        return reply.status(404).send({ error: 'Job not found' });
      }

      if (!dbJob.thumbnailPath || !existsSync(dbJob.thumbnailPath)) {
        return reply.status(404).send({ error: 'Thumbnail not found' });
      }

      const buffer = readFileSync(dbJob.thumbnailPath);
      return reply
        .header('Content-Type', 'image/jpeg')
        .header('Cache-Control', 'private, max-age=300')
        .header('Content-Length', buffer.length)
        .send(buffer);
    },
  );

  // DELETE /:jobId — cancel a queued or in-progress render job
  app.delete<{ Params: { jobId: string } }>(
    '/:jobId',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const { jobId } = request.params;

      const dbJob = db
        .select()
        .from(renderJobs)
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .get();

      if (!dbJob) {
        return reply.status(404).send({ error: 'Job not found' });
      }

      if (dbJob.status !== 'queued' && dbJob.status !== 'processing') {
        return reply.status(409).send({ error: `Cannot cancel job with status: ${dbJob.status}` });
      }

      db.update(renderJobs)
        .set({ status: 'cancelled', completedAt: Date.now(), errorCode: 'USER_CANCELLED' })
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .run();

      return reply.send({ ok: true });
    },
  );

  startCleanupJob();
}
