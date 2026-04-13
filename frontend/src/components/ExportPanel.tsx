import { useEffect, useMemo, useState } from 'react';
import { useT } from '../i18n/index.js';
import RenderModePanel from './RenderModePanel.js';
import type { RenderSettings } from '../api/client.js';
import { useRenderStatus } from './RenderStatusContext.js';
import { QUALITY_BITRATES } from '../render/exportOptions.js';
import {
  evaluateServerRenderPreflight,
  RENDER_PREFLIGHT_CAPABILITIES,
  type RenderPreflightCapabilities,
} from '@shared/renderPreflight.js';

const RESOLUTIONS = ['720p', '1080p', '1440p', '4k'] as const;
type ExportResolution = typeof RESOLUTIONS[number];
const RESOLUTION_DIMENSIONS: Record<ExportResolution, { width: number; height: number }> = {
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '1440p': { width: 2560, height: 1440 },
  '4k': { width: 3840, height: 2160 },
};

const SERVER_FPS_OPTIONS = [30, 60, 120] as const;
type ServerFps = typeof SERVER_FPS_OPTIONS[number];

const LOCAL_FPS_OPTIONS = [30, 60, 120] as const;
type LocalFps = typeof LOCAL_FPS_OPTIONS[number];

type ExportQuality = 'auto' | 'high' | 'ultra';

interface Props {
  currentSettings: RenderSettings;
  durationSec: number;
  renderPreflightCapabilities?: RenderPreflightCapabilities | null;
  resolution: ExportResolution;
  fps: ServerFps;
  quality: ExportQuality;
  onResolutionChange: (value: ExportResolution) => void;
  onFpsChange: (value: ServerFps) => void;
  onQualityChange: (value: ExportQuality) => void;
  onExport: (settings: RenderSettings) => void;
  onLocalExport: (fps: number, removeWatermark: boolean) => void;
  disabled?: boolean;
}

function getBitrateHint(resolution: ExportResolution, quality: Exclude<ExportQuality, 'auto'>): string {
  return `~${QUALITY_BITRATES[resolution][quality] / 1_000_000} Mbps`;
}

function getSafeServerBitrate(
  resolution: ExportResolution,
  quality: ExportQuality,
  maxVideoBitrate: number,
): number {
  const safeCap = Math.max(1, Math.round(maxVideoBitrate));
  const highBitrate = QUALITY_BITRATES[resolution].high;
  if (quality === 'ultra') return Math.min(QUALITY_BITRATES[resolution].ultra, safeCap);
  if (quality === 'high') return Math.min(highBitrate, safeCap);
  return Math.min(highBitrate, safeCap);
}

export default function ExportPanel({
  currentSettings,
  durationSec,
  renderPreflightCapabilities,
  resolution,
  fps,
  quality,
  onResolutionChange,
  onFpsChange,
  onQualityChange,
  onExport,
  onLocalExport,
  disabled,
}: Props) {
  const { t } = useT();
  const { renderState, localRenderState } = useRenderStatus();
  const [mode, setMode] = useState<'local' | 'server'>('server');
  const [localFps, setLocalFps] = useState<LocalFps>(60);
  const [removeWatermark, setRemoveWatermark] = useState(false);

  const webCodecsSupported = typeof VideoEncoder !== 'undefined';
  const hasActiveServerRender = renderState.phase === 'queued' || renderState.phase === 'rendering';
  const hasActiveLocalRender = localRenderState.phase === 'rendering';
  const hasUnfinishedRender = hasActiveServerRender || hasActiveLocalRender;
  const exportDisabled = Boolean(disabled) || hasUnfinishedRender;
  const effectiveCapabilities = renderPreflightCapabilities ?? RENDER_PREFLIGHT_CAPABILITIES.baseline;
  const serverResolutionOptions = useMemo(() => {
    const filtered = RESOLUTIONS.filter((res) => {
      const dims = RESOLUTION_DIMENSIONS[res];
      return dims.width <= effectiveCapabilities.maxWidth && dims.height <= effectiveCapabilities.maxHeight;
    });
    return (filtered.length > 0 ? filtered : ['720p']) as ExportResolution[];
  }, [effectiveCapabilities.maxHeight, effectiveCapabilities.maxWidth]);
  const serverFpsOptions = useMemo(() => {
    const fpsCap = Math.max(1, Math.round(effectiveCapabilities.maxFps));
    const filtered = SERVER_FPS_OPTIONS.filter((value) => {
      return value <= fpsCap;
    });
    return (filtered.length > 0 ? filtered : [30]) as ServerFps[];
  }, [effectiveCapabilities.maxFps]);
  const serverQualityOptions = useMemo(() => {
    const options: Array<{ value: ExportQuality; label: string }> = [
      { value: 'auto', label: t('qualityAuto') },
    ];
    if (QUALITY_BITRATES[resolution].high <= effectiveCapabilities.maxVideoBitrate) {
      options.push({ value: 'high', label: t('qualityHigh') });
    }
    if (
      effectiveCapabilities.allowUltraQuality &&
      QUALITY_BITRATES[resolution].ultra <= effectiveCapabilities.maxVideoBitrate
    ) {
      options.push({ value: 'ultra', label: t('qualityUltra') });
    }
    return options;
  }, [effectiveCapabilities.allowUltraQuality, effectiveCapabilities.maxVideoBitrate, resolution, t]);

  const serverSelectedQuality = useMemo(() => {
    const allowed = serverQualityOptions.map((opt) => opt.value);
    if (allowed.includes(quality)) return quality;
    if (allowed.includes('high')) return 'high';
    return allowed[0] ?? 'auto';
  }, [quality, serverQualityOptions]);

  const serverBitrateHint = serverSelectedQuality !== 'auto'
    ? getBitrateHint(resolution, serverSelectedQuality as Exclude<ExportQuality, 'auto'>)
    : null;
  const localBitrateHint = quality !== 'auto'
    ? getBitrateHint(resolution, quality as Exclude<ExportQuality, 'auto'>)
    : null;
  const serverVideoBitrate = useMemo(() => {
    return getSafeServerBitrate(resolution, serverSelectedQuality, effectiveCapabilities.maxVideoBitrate);
  }, [effectiveCapabilities.maxVideoBitrate, resolution, serverSelectedQuality]);

  useEffect(() => {
    if (!serverResolutionOptions.includes(resolution)) {
      onResolutionChange(serverResolutionOptions[serverResolutionOptions.length - 1] ?? '720p');
    }
  }, [onResolutionChange, resolution, serverResolutionOptions]);

  useEffect(() => {
    if (!serverFpsOptions.includes(fps)) {
      onFpsChange(serverFpsOptions[serverFpsOptions.length - 1] ?? 30);
    }
  }, [fps, onFpsChange, serverFpsOptions]);

  useEffect(() => {
    const allowed = serverQualityOptions.map((opt) => opt.value);
    if (!allowed.includes(quality)) {
      onQualityChange(allowed.includes('high') ? 'high' : allowed[0] ?? 'auto');
    }
  }, [onQualityChange, quality, serverQualityOptions]);

  const serverPreflight = evaluateServerRenderPreflight({
    width: currentSettings.width,
    height: currentSettings.height,
    fps,
    quality: serverSelectedQuality,
    durationSec,
    layers: currentSettings.layers,
  }, effectiveCapabilities);
  const serverPreflightText = (() => {
    switch (serverPreflight.reason) {
      case 'fps120Disabled':
        return t('exportServerPreflightFps120Disabled');
      case 'fps120Complex':
        return t('exportServerPreflightFps120');
      case 'fpsAboveRecommended':
        return t('exportServerPreflightFpsAboveRecommended');
      case 'highComplexity':
        return t('exportServerPreflightHighComplexity');
      case 'veryHighComplexity':
        return t('exportServerPreflightVeryHighComplexity');
      case 'ultraDisabled':
        return t('exportServerPreflightUltraDisabled');
      case 'durationTooLong':
        return t('exportServerPreflightDurationTooLong');
      case 'durationWarning':
        return t('exportServerPreflightDurationWarning');
      case 'resolutionTooHigh':
        return t('exportServerPreflightResolutionTooHigh');
      default:
        return '';
    }
  })();

  const serverPhase = renderState.phase === 'rendering' || renderState.phase === 'queued' || renderState.phase === 'done' || renderState.phase === 'error'
    ? renderState.phase
    : 'idle';
  const localPhase = localRenderState.phase;

  return (
    <div className="export-panel">
      <div className="btn-group">
        <button className={mode === 'local' ? 'active' : ''} onClick={() => setMode('local')}>
          {t('exportModeLocal')}
        </button>
        <button className={mode === 'server' ? 'active' : ''} onClick={() => setMode('server')}>
          {t('exportModeServer')}
        </button>
      </div>
      <p className="export-hint" style={{ margin: '4px 0 8px' }}>
        {mode === 'local' ? t('exportModeLocalDesc') : t('exportModeServerDesc')}
      </p>
      {hasUnfinishedRender && (
        <p className="export-hint export-hint--warning">
          {t('exportBlockedByActiveRender')}
        </p>
      )}
      {mode === 'server' && serverPreflight.reason && (
        <p className={`export-hint ${serverPreflight.level === 'blocked' ? 'export-hint--danger' : 'export-hint--warning'}`}>
          {serverPreflightText}
        </p>
      )}

      {mode === 'server' ? (
        <RenderModePanel
          resolution={resolution}
          resolutionOptions={serverResolutionOptions}
          onResolutionChange={onResolutionChange}
          fps={fps}
          fpsOptions={serverFpsOptions}
          onFpsChange={onFpsChange}
          quality={serverSelectedQuality}
          qualityOptions={serverQualityOptions}
          onQualityChange={onQualityChange}
          bitrateHint={serverBitrateHint}
          disabled={exportDisabled}
          exportLabel={t('exportVideo')}
          onExport={() => onExport({
            ...currentSettings,
            resolution,
            fps,
            quality: serverSelectedQuality,
            videoBitrate: serverVideoBitrate,
            removeWatermark,
          })}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}
          phase={serverPhase}
        />
      ) : !webCodecsSupported ? (
        <div className="export-progress">
          <div className="export-status export-status--error">{t('localExportUnsupported')}</div>
        </div>
      ) : (
        <RenderModePanel
          resolution={resolution}
          resolutionOptions={RESOLUTIONS}
          onResolutionChange={onResolutionChange}
          fps={localFps}
          fpsOptions={LOCAL_FPS_OPTIONS}
          onFpsChange={setLocalFps}
          quality={quality}
          onQualityChange={onQualityChange}
          bitrateHint={localBitrateHint}
          disabled={exportDisabled}
          exportLabel={t('localExportBtn')}
          onExport={() => onLocalExport(localFps, removeWatermark)}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}
          phase={localPhase}
        />
      )}
    </div>
  );
}
