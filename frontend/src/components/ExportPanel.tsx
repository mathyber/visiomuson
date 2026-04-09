import { useEffect, useMemo, useState } from 'react';
import { useT } from '../i18n/index.js';
import RenderModePanel from './RenderModePanel.js';
import type { RenderSettings } from '../api/client.js';
import { useRenderStatus } from './RenderStatusContext.js';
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

const QUALITY_BITRATES: Record<ExportResolution, Record<'high' | 'ultra', number>> = {
  '720p':  { high: 8_000_000,  ultra: 16_000_000 },
  '1080p': { high: 16_000_000, ultra: 32_000_000 },
  '1440p': { high: 24_000_000, ultra: 48_000_000 },
  '4k':    { high: 40_000_000, ultra: 80_000_000 },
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
  const { renderState, localRenderState, resetRender, resetLocalRender, cancelRender } = useRenderStatus();
  const [mode, setMode] = useState<'local' | 'server'>('server');
  const [localFps, setLocalFps] = useState<LocalFps>(60);
  const [removeWatermark, setRemoveWatermark] = useState(false);

  const bitrateHint = quality !== 'auto' && RESOLUTIONS.includes(resolution as ExportResolution)
    ? `~${QUALITY_BITRATES[resolution as ExportResolution][quality as 'high' | 'ultra'] / 1_000_000} Mbps`
    : null;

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
      { value: 'high', label: t('qualityHigh') },
    ];
    if (effectiveCapabilities.allowUltraQuality) {
      options.push({ value: 'ultra', label: t('qualityUltra') });
    }
    return options;
  }, [effectiveCapabilities.allowUltraQuality, t]);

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
    quality,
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
  const serverProgress = renderState.phase === 'rendering' ? renderState.progress : 0;
  const serverQueuePosition = renderState.phase === 'queued' ? renderState.queuePosition : undefined;
  const serverErrorMessage = renderState.phase === 'error' ? (renderState.message || t('exportError')) : undefined;

  const localPhase = localRenderState.phase;
  const localProgress = localRenderState.phase === 'rendering' && localRenderState.totalFrames > 0
    ? Math.round((localRenderState.framesEncoded / localRenderState.totalFrames) * 100)
    : 0;
  const localProgressDetail = localRenderState.phase === 'rendering' && localRenderState.totalFrames > 0
    ? `${localRenderState.framesEncoded} / ${localRenderState.totalFrames}`
    : '';
  const localErrorMessage = localRenderState.phase === 'error'
    ? localRenderState.message || t('localExportError')
    : undefined;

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
          quality={quality}
          qualityOptions={serverQualityOptions}
          onQualityChange={onQualityChange}
          bitrateHint={bitrateHint}
          disabled={exportDisabled}
          exportLabel={t('exportVideo')}
          onExport={() => onExport({ ...currentSettings, resolution, fps, quality, removeWatermark })}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}
          phase={serverPhase}
          queuePosition={serverQueuePosition}
          renderingLabel={t('exportProgress')}
          progress={serverProgress}
          progressDetail={serverPhase === 'rendering' ? `${Math.round(serverProgress)}%` : ''}
          doneLabel={t('exportDone')}
          onCancel={cancelRender}
          cancelLabel={t('exportCancel')}
          errorMessage={serverErrorMessage}
          onErrorAction={resetRender}
          errorActionLabel={t('exportClose')}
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
          bitrateHint={bitrateHint}
          disabled={exportDisabled}
          exportLabel={t('localExportBtn')}
          onExport={() => onLocalExport(localFps, removeWatermark)}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}
          phase={localPhase}
          renderingLabel={t('localExportRendering')}
          progress={localProgress}
          progressDetail={localProgressDetail}
          doneLabel={t('localExportDone')}
          errorMessage={localErrorMessage}
          onErrorAction={resetLocalRender}
          errorActionLabel={t('localExportReset')}
        />
      )}
    </div>
  );
}
