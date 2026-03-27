import { useState } from 'react';
import { useT } from '../i18n/index.js';
import VideoSettingsControls from './VideoSettingsControls.js';
import type { RenderSettings } from '../api/client.js';
import type { RenderJobState, LocalRenderState } from '../App.js';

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

  const handleServerExport = () => {
    onExport({ ...currentSettings, resolution, fps, quality, removeWatermark });
  };

  const isServerRendering = renderState.phase === 'rendering';
  const isLocalRendering = localRenderState.phase === 'rendering';

  const localProgress = localRenderState.phase === 'rendering' && localRenderState.totalFrames > 0
    ? Math.round(localRenderState.framesEncoded / localRenderState.totalFrames * 100)
    : 0;

  return (
    <div className="export-panel">
      {/* ── Mode toggle ── */}
      <div className="btn-group">
        <button
          className={mode === 'local' ? 'active' : ''}
          onClick={() => setMode('local')}
        >
          {t('exportModeLocal')}
        </button>
        <button
          className={mode === 'server' ? 'active' : ''}
          onClick={() => setMode('server')}
        >
          {t('exportModeServer')}
        </button>
      </div>
      <p style={{ fontSize: 11, color: 'var(--text-muted, #888)', margin: '4px 0 8px', lineHeight: 1.4 }}>
        {mode === 'local' ? t('exportModeLocalDesc') : t('exportModeServerDesc')}
      </p>

      {mode === 'server' ? (
        <>
          <VideoSettingsControls
            resolution={resolution}
            resolutionOptions={RESOLUTIONS}
            onResolutionChange={onResolutionChange}
            fps={fps}
            fpsOptions={SERVER_FPS_OPTIONS}
            onFpsChange={onFpsChange}
            quality={quality}
            onQualityChange={onQualityChange}
            disabled={isServerRendering}
          />
          {bitrateHint && (
            <p style={{ fontSize: 11, color: 'var(--text-muted, #888)', margin: '2px 0 6px', textAlign: 'right' }}>
              {bitrateHint}
            </p>
          )}

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', margin: '4px 0 8px' }}>
            <input
              type="checkbox"
              checked={removeWatermark}
              onChange={e => setRemoveWatermark(e.target.checked)}
              disabled={isServerRendering}
            />
            {t('removeWatermark')}
          </label>

          {renderState.phase === 'idle' && (
            <button className="btn-full" onClick={handleServerExport} disabled={disabled}>
              {t('exportVideo')}
            </button>
          )}

          {isServerRendering && (
            <div className="export-progress">
              <div className="export-status">{t('exportProgress')}</div>
              <div className="export-progress-bar">
                <div
                  className="export-progress-fill"
                  style={{ width: `${renderState.progress}%` }}
                />
              </div>
              <div className="export-status" style={{ opacity: 0.6 }}>{Math.round(renderState.progress)}%</div>
            </div>
          )}

          {renderState.phase === 'done' && (
            <div className="export-progress">
              <div className="export-status export-status--done">{t('exportDone')}</div>
            </div>
          )}

          {renderState.phase === 'error' && (
            <div className="export-progress">
              <div className="export-status export-status--error">{renderState.message}</div>
              <button className="btn-full" onClick={onReset} style={{ marginTop: 4 }}>
                {t('exportClose')}
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          {!webCodecsSupported ? (
            <div className="export-progress">
              <div className="export-status export-status--error">{t('localExportUnsupported')}</div>
            </div>
          ) : (
            <>
              <VideoSettingsControls
                resolution={resolution}
                resolutionOptions={RESOLUTIONS}
                onResolutionChange={onResolutionChange}
                fps={localFps}
                fpsOptions={LOCAL_FPS_OPTIONS}
                onFpsChange={setLocalFps}
                quality={quality}
                onQualityChange={onQualityChange}
                disabled={isLocalRendering}
              />
              {bitrateHint && (
                <p style={{ fontSize: 11, color: 'var(--text-muted, #888)', margin: '2px 0 6px', textAlign: 'right' }}>
                  {bitrateHint}
                </p>
              )}

              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', margin: '4px 0 8px' }}>
                <input
                  type="checkbox"
                  checked={removeWatermark}
                  onChange={e => setRemoveWatermark(e.target.checked)}
                  disabled={isLocalRendering}
                />
                {t('removeWatermark')}
              </label>

              {localRenderState.phase === 'idle' && (
                <button className="btn-full" onClick={() => onLocalExport(localFps, removeWatermark)} disabled={disabled}>
                  {t('localExportBtn')}
                </button>
              )}

              {isLocalRendering && (
                <div className="export-progress">
                  <div className="export-status">{t('localExportRendering')}</div>
                  <div className="export-progress-bar">
                    <div
                      className="export-progress-fill"
                      style={{ width: `${localProgress}%` }}
                    />
                  </div>
                  <div className="export-status" style={{ opacity: 0.6 }}>
                    {localRenderState.totalFrames > 0
                      ? `${localRenderState.framesEncoded} / ${localRenderState.totalFrames}`
                      : `${localProgress}%`}
                  </div>
                </div>
              )}

              {localRenderState.phase === 'done' && (
                <div className="export-progress">
                  <div className="export-status export-status--done">{t('localExportDone')}</div>
                </div>
              )}

              {localRenderState.phase === 'error' && (
                <div className="export-progress">
                  <div className="export-status export-status--error">{localRenderState.message}</div>
                  <button className="btn-full" onClick={() => onLocalExport(localFps)} style={{ marginTop: 4 }}>
                    {t('localExportReset')}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
