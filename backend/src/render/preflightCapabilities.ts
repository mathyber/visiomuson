import {
  RENDER_PREFLIGHT_CAPABILITIES,
  type RenderPreflightCapabilities,
} from '@shared/renderPreflight.js';
import { getEffectiveRenderPolicy } from './policy.js';

export function getRenderPreflightCapabilities(): RenderPreflightCapabilities {
  const policy = getEffectiveRenderPolicy();
  const base = RENDER_PREFLIGHT_CAPABILITIES.high;
  return {
    ...base,
    maxFps: Math.max(1, Math.round(policy.maxRenderFps)),
    maxVideoBitrate: Math.max(1, Math.round(policy.maxRenderVideoBitrate)),
    allow120Fps: policy.maxRenderFps >= 120,
    maxRecommendedFps: Math.min(policy.maxRecommendedFps, policy.maxRenderFps),
    warnComplexityScore: policy.warnComplexityScore,
    // Preflight in current product mode is advisory only.
    blockComplexityScore: Number.MAX_SAFE_INTEGER,
    allowUltraQuality: policy.allowUltraQualityHint,
    warnDurationSec: Math.min(policy.warnDurationSec, policy.maxDurationSec),
    maxDurationSec: policy.maxDurationSec,
    maxWidth: policy.maxRenderWidth,
    maxHeight: policy.maxRenderHeight,
    max120fpsHeight: policy.maxRenderHeight,
    max120fpsDurationSec: policy.maxDurationSec,
    allow120fpsUltra: true,
  };
}
