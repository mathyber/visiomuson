import { STATEFUL_EFFECT_NAMES, type EffectName } from './effects/registry.js';

export type RenderPreflightTier = 'baseline' | 'standard' | 'high';

export interface RenderPreflightCapabilities {
  tier: RenderPreflightTier;
  maxFps: number;
  maxVideoBitrate: number;
  allow120Fps: boolean;
  maxRecommendedFps: number;
  warnComplexityScore: number;
  blockComplexityScore: number;
  max120fpsHeight: number;
  max120fpsDurationSec: number;
  allow120fpsUltra: boolean;
  maxLayersBeforePenalty: number;
  layerPenaltyPerLayer: number;
  statefulEffectPenaltyMultiplier: number;
  allowUltraQuality: boolean;
  maxDurationSec: number;
  warnDurationSec: number;
  maxWidth: number;
  maxHeight: number;
}

export interface RenderPreflightLayerLike {
  visible?: boolean;
  layerType?: string;
  effect?: string;
}

export interface RenderPreflightInput {
  width: number;
  height: number;
  fps: number;
  quality: string;
  durationSec: number;
  layers: RenderPreflightLayerLike[];
}

export type RenderPreflightLevel = 'ok' | 'warning' | 'blocked';
export type RenderPreflightReason =
  | 'fps120Disabled'
  | 'fps120Complex'
  | 'fpsAboveRecommended'
  | 'veryHighComplexity'
  | 'highComplexity'
  | 'ultraDisabled'
  | 'durationTooLong'
  | 'durationWarning'
  | 'resolutionTooHigh';

export interface RenderPreflightResult {
  level: RenderPreflightLevel;
  reason: RenderPreflightReason | null;
  complexityScore: number;
}

export const RENDER_PREFLIGHT_CAPABILITIES: Record<RenderPreflightTier, RenderPreflightCapabilities> = {
  baseline: {
    tier: 'baseline',
    maxFps: 30,
    maxVideoBitrate: 8_000_000,
    allow120Fps: false,
    maxRecommendedFps: 30,
    warnComplexityScore: 6,
    blockComplexityScore: 10,
    max120fpsHeight: 720,
    max120fpsDurationSec: 90,
    allow120fpsUltra: false,
    maxLayersBeforePenalty: 4,
    layerPenaltyPerLayer: 0.08,
    statefulEffectPenaltyMultiplier: 1.35,
    allowUltraQuality: false,
    maxDurationSec: 300,
    warnDurationSec: 120,
    maxWidth: 1280,
    maxHeight: 720,
  },
  standard: {
    tier: 'standard',
    maxFps: 60,
    maxVideoBitrate: 16_000_000,
    allow120Fps: false,
    maxRecommendedFps: 60,
    warnComplexityScore: 20,
    blockComplexityScore: 32,
    max120fpsHeight: 720,
    max120fpsDurationSec: 150,
    allow120fpsUltra: false,
    maxLayersBeforePenalty: 4,
    layerPenaltyPerLayer: 0.08,
    statefulEffectPenaltyMultiplier: 1.35,
    allowUltraQuality: false,
    maxDurationSec: 600,
    warnDurationSec: 300,
    maxWidth: 1920,
    maxHeight: 1080,
  },
  high: {
    tier: 'high',
    maxFps: 120,
    maxVideoBitrate: 80_000_000,
    allow120Fps: true,
    maxRecommendedFps: 120,
    warnComplexityScore: 36,
    blockComplexityScore: 56,
    max120fpsHeight: 1080,
    max120fpsDurationSec: 240,
    allow120fpsUltra: false,
    maxLayersBeforePenalty: 5,
    layerPenaltyPerLayer: 0.07,
    statefulEffectPenaltyMultiplier: 1.3,
    allowUltraQuality: true,
    maxDurationSec: 1800,
    warnDurationSec: 600,
    maxWidth: 3840,
    maxHeight: 2160,
  },
};

export function evaluateServerRenderPreflight(
  input: RenderPreflightInput,
  capabilities: RenderPreflightCapabilities,
): RenderPreflightResult {
  const visibleLayers = input.layers.filter(layer => layer.visible !== false);
  const hasStatefulEffects = visibleLayers.some(layer =>
    (layer.layerType === 'effect' || layer.effect !== undefined) &&
    STATEFUL_EFFECT_NAMES.has((layer.effect ?? '') as EffectName),
  );

  const qualityMultiplier = input.quality === 'ultra' ? 4 : 1;
  const layerMultiplier =
    1 + Math.max(0, visibleLayers.length - capabilities.maxLayersBeforePenalty) * capabilities.layerPenaltyPerLayer;
  const statefulMultiplier = hasStatefulEffects ? capabilities.statefulEffectPenaltyMultiplier : 1;
  const safeDuration = Number.isFinite(input.durationSec) && input.durationSec > 0 ? input.durationSec : 0;
  const complexityScore =
    (safeDuration * input.fps * input.width * input.height * qualityMultiplier * layerMultiplier * statefulMultiplier) / 1_000_000_000;

  // Ultra quality check
  if (input.quality === 'ultra' && !capabilities.allowUltraQuality) {
    return { level: 'blocked', reason: 'ultraDisabled', complexityScore };
  }

  // Resolution check
  if (input.width > capabilities.maxWidth || input.height > capabilities.maxHeight) {
    return { level: 'blocked', reason: 'resolutionTooHigh', complexityScore };
  }

  // Duration hard block
  if (input.durationSec > capabilities.maxDurationSec) {
    return { level: 'blocked', reason: 'durationTooLong', complexityScore };
  }

  // Duration warning — accumulate, apply at the end if nothing else blocks
  let durationWarning: RenderPreflightResult | null = null;
  if (input.durationSec > capabilities.warnDurationSec) {
    durationWarning = { level: 'warning', reason: 'durationWarning', complexityScore };
  }

  if (input.fps >= 120 && !capabilities.allow120Fps) {
    return { level: 'blocked', reason: 'fps120Disabled', complexityScore };
  }

  const complex120 =
    input.fps >= 120 &&
    (
      input.height > capabilities.max120fpsHeight ||
      (!capabilities.allow120fpsUltra && input.quality === 'ultra') ||
      safeDuration > capabilities.max120fpsDurationSec ||
      hasStatefulEffects ||
      visibleLayers.length >= 6
    );

  if (complex120) {
    return { level: 'blocked', reason: 'fps120Complex', complexityScore };
  }

  if (complexityScore >= capabilities.blockComplexityScore) {
    return { level: 'blocked', reason: 'veryHighComplexity', complexityScore };
  }

  if (input.fps > capabilities.maxRecommendedFps) {
    return { level: 'warning', reason: 'fpsAboveRecommended', complexityScore };
  }

  if (complexityScore >= capabilities.warnComplexityScore) {
    return { level: 'warning', reason: 'highComplexity', complexityScore };
  }

  if (durationWarning) return durationWarning;
  return { level: 'ok', reason: null, complexityScore };
}
