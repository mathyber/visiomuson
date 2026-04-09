import os from 'os';
import { config } from '../config.js';
import {
  RENDER_PREFLIGHT_CAPABILITIES,
  type RenderPreflightCapabilities,
  type RenderPreflightTier,
} from '@shared/renderPreflight.js';

const isDev = process.env.NODE_ENV !== 'production';

/** In dev, return fully permissive capabilities so local testing is never blocked. */
const DEV_CAPABILITIES: RenderPreflightCapabilities = {
  ...RENDER_PREFLIGHT_CAPABILITIES.high,
  allow120Fps:           true,
  allowUltraQuality:     true,
  maxRecommendedFps:     240,
  blockComplexityScore:  1e9,
  warnComplexityScore:   1e9,
  maxDurationSec:        86400,  // 24 hours
  warnDurationSec:       86400,
  maxWidth:              7680,
  maxHeight:             4320,
};

function detectTier(): RenderPreflightTier {
  const override = config.renderPreflightTier;
  if (override === 'baseline' || override === 'standard' || override === 'high') {
    return override;
  }

  const cpuCount = typeof os.availableParallelism === 'function'
    ? os.availableParallelism()
    : os.cpus().length;
  const memoryGiB = os.totalmem() / (1024 ** 3);

  if (memoryGiB >= 64 && cpuCount >= 16) return 'high';
  if (memoryGiB >= 24 && cpuCount >= 8) return 'standard';
  return 'baseline';
}

export function getRenderPreflightCapabilities(): RenderPreflightCapabilities {
  if (isDev) return DEV_CAPABILITIES;

  const base = RENDER_PREFLIGHT_CAPABILITIES[detectTier()];
  return {
    ...base,
    allow120Fps:       base.allow120Fps && config.maxRenderFps >= 120,
    maxRecommendedFps: Math.min(base.maxRecommendedFps, config.maxRenderFps),
    allowUltraQuality: base.allowUltraQuality && process.env.ALLOW_ULTRA_QUALITY === 'true',
    maxWidth:          Math.min(base.maxWidth,  config.maxRenderWidth),
    maxHeight:         Math.min(base.maxHeight, config.maxRenderHeight),
  };
}
