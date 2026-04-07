import { useState } from 'react';
import { useT } from '../i18n/index.js';
import RenderModePanel from './RenderModePanel.js';
import type { RenderSettings } from '../api/client.js';
import type { RenderJobState } from './RenderStatusContext.js';
import type { LocalRenderState } from '../App.js';

const RESOLUTIONS = ['720p', '1080p', '1440p', '4k'] as const;
type ExportResolution = typeof RESOLUTIONS[number];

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
  resolution: ExportResolution;
  fps: ServerFps;
  quality: ExportQuality;
  onResolutionChange: (value: ExportResolution) => void;
  onFpsChange: (value: ServerFps) => void;
  onQualityChange: (value: ExportQuality) => void;
  renderState: RenderJobState;
  onExport: (settings: RenderSettings) => void;
  onReset: () => void;
  onCancel: () => void;
  localRenderState: LocalRenderState;
  onLocalExport: (fps: number, removeWatermark: boolean) => void;
  disabled?: boolean;
}

export default function ExportPanel({
  currentSettings,
  resolution,
  fps,
  quality,
  onResolutionChange,
  onFpsChange,
  onQualityChange,
  renderState,
  onExport,
  onReset,
  onCancel,
  localRenderState,
  onLocalExport,
  disabled,
}: Props) {
  const { t } = useT();
  const [mode, setMode] = useState<'local' | 'server'>('server');
  const [localFps, setLocalFps] = useState<LocalFps>(60);
  const [removeWatermark, setRemoveWatermark] = useState(false);

  const bitrateHint = quality !== 'auto' && RESOLUTIONS.includes(resolution as ExportResolution)
    ? `~${QUALITY_BITRATES[resolution as ExportResolution][quality as 'high' | 'ultra'] / 1_000_000} Mbps`
    : null;

  const webCodecsSupported = typeof VideoEncoder !== 'undefined';

  const localProgress = localRenderState.phase === 'rendering' && localRenderState.totalFrames > 0
    ? Math.round(localRenderState.framesEncoded / localRenderState.totalFrames * 100)
    : 0;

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

      {mode === 'server' ? (
        <RenderModePanel
          resolution={resolution}
          resolutionOptions={RESOLUTIONS}
          onResolutionChange={onResolutionChange}
          fps={fps}
          fpsOptions={SERVER_FPS_OPTIONS}
          onFpsChange={onFpsChange}
          quality={quality}
          onQualityChange={onQualityChange}
          bitrateHint={bitrateHint}
          disabled={disabled}
          exportLabel={t('exportVideo')}
          onExport={() => onExport({ ...currentSettings, resolution, fps, quality, removeWatermark })}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}

          phase={renderState.phase}
          queuePosition={renderState.phase === 'queued' ? renderState.queuePosition : undefined}
          renderingLabel={renderState.phase === 'queued' ? t('exportQueued') : t('exportProgress')}
          progress={renderState.phase === 'rendering' ? renderState.progress : 0}
          progressDetail={renderState.phase === 'rendering' ? `${Math.round(renderState.progress)}%` : ''}
          doneLabel={t('exportDone')}
          errorMessage={renderState.phase === 'error' ? renderState.message : undefined}
          onCancel={onCancel}
          cancelLabel={t('exportCancel')}
          onErrorAction={onReset}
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
          disabled={disabled}
          exportLabel={t('localExportBtn')}
          onExport={() => onLocalExport(localFps, removeWatermark)}
          removeWatermark={removeWatermark}
          onRemoveWatermarkChange={setRemoveWatermark}

          phase={localRenderState.phase}
          renderingLabel={t('localExportRendering')}
          progress={localProgress}
          progressDetail={
            localRenderState.phase === 'rendering' && localRenderState.totalFrames > 0
              ? `${localRenderState.framesEncoded} / ${localRenderState.totalFrames}`
              : `${localProgress}%`
          }
          doneLabel={t('localExportDone')}
          errorMessage={localRenderState.phase === 'error' ? localRenderState.message : undefined}
          onErrorAction={() => onLocalExport(localFps, removeWatermark)}
          errorActionLabel={t('localExportReset')}
        />
      )}
    </div>
  );
}
