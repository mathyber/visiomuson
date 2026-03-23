import { useState, useRef, useEffect } from 'react';
import { api, type RenderSettings } from '../api/client.js';
import { useT } from '../i18n/index.js';

const RESOLUTIONS = ['1080p', '1440p', '4k', '720p'] as const;
type ExportResolution = typeof RESOLUTIONS[number];

const FPS_OPTIONS = [30, 60] as const;
type ExportFps = typeof FPS_OPTIONS[number];

type ExportQuality = 'auto' | 'high' | 'ultra';

type ExportState =
  | { phase: 'idle' }
  | { phase: 'rendering'; progress: number; status: string }
  | { phase: 'done' }
  | { phase: 'error'; message: string };

interface Props {
  disabled: boolean;
  audioFile: File | null;
  currentSettings: RenderSettings;
  resolution: ExportResolution;
  fps: ExportFps;
  quality: ExportQuality;
  onResolutionChange: (value: ExportResolution) => void;
  onFpsChange: (value: ExportFps) => void;
  onQualityChange: (value: ExportQuality) => void;
}

const POLL_INTERVAL_MS = 1000;

export default function ExportPanel({
  disabled,
  audioFile,
  currentSettings,
  resolution,
  fps,
  quality,
  onResolutionChange,
  onFpsChange,
  onQualityChange,
}: Props) {
  const { t } = useT();

  const [exportState, setExportState] = useState<ExportState>({ phase: 'idle' });

  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const jobIdRef = useRef<string | null>(null);

  // Clean up polling on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) clearInterval(pollTimerRef.current);
    };
  }, []);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const triggerDownload = (jobId: string) => {
    const url = api.render.downloadUrl(jobId);
    const a = document.createElement('a');
    a.href = url;
    a.download = `musiclights-export-${Date.now()}.mp4`;
    a.click();
  };

  const handleExport = async () => {
    if (!audioFile) return;

    const settings: RenderSettings = {
      ...currentSettings,
      resolution,
      fps,
      quality,
    };

    setExportState({ phase: 'rendering', progress: 0, status: t('exportProgress') });

    try {
      const { jobId } = await api.render.start(audioFile, settings);
      jobIdRef.current = jobId;

      pollTimerRef.current = setInterval(async () => {
        try {
          const result = await api.render.status(jobId);

          if (result.status === 'done') {
            stopPolling();
            triggerDownload(jobId);
            setExportState({ phase: 'done' });
          } else if (result.status === 'error') {
            stopPolling();
            setExportState({ phase: 'error', message: result.error ?? t('exportError') });
          } else {
            setExportState({
              phase: 'rendering',
              progress: result.progress ?? 0,
              status: t('exportProgress'),
            });
          }
        } catch {
          stopPolling();
          setExportState({ phase: 'error', message: t('exportError') });
        }
      }, POLL_INTERVAL_MS);
    } catch (err) {
      setExportState({
        phase: 'error',
        message: err instanceof Error ? err.message : t('exportError'),
      });
    }
  };

  const handleReset = () => {
    stopPolling();
    jobIdRef.current = null;
    setExportState({ phase: 'idle' });
  };

  const isRendering = exportState.phase === 'rendering';

  return (
    <div className="export-panel">
      <div className="sb-label">{t('exportVideo')}</div>

      <div className="sb-slider-row">
        <span className="sb-slider-label"><span>{t('exportResolution')}</span></span>
        <select
          value={resolution}
          disabled={isRendering}
          onChange={e => onResolutionChange(e.target.value as ExportResolution)}
        >
          {RESOLUTIONS.map(r => (
            <option key={r} value={r}>{r.toUpperCase()}</option>
          ))}
        </select>
      </div>

      <div className="sb-slider-row">
        <span className="sb-slider-label"><span>{t('recordFps')}</span></span>
        <div className="sb-row">
          {FPS_OPTIONS.map(f => (
            <button
              key={f}
              className={`btn-full${fps === f ? ' active' : ''}`}
              disabled={isRendering}
              onClick={() => onFpsChange(f)}
            >
              {f}fps
            </button>
          ))}
        </div>
      </div>

      <div className="sb-slider-row">
        <span className="sb-slider-label"><span>{t('recordQuality')}</span></span>
        <select
          value={quality}
          disabled={isRendering}
          onChange={e => onQualityChange(e.target.value as ExportQuality)}
        >
          <option value="auto">{t('qualityAuto')}</option>
          <option value="high">{t('qualityHigh')}</option>
          <option value="ultra">{t('qualityUltra')}</option>
        </select>
      </div>

      {exportState.phase === 'idle' && (
        <button
          className="btn-full"
          disabled={disabled || !audioFile}
          onClick={handleExport}
          title={disabled ? t('loadFileFirst') : undefined}
        >
          {t('exportVideo')}
        </button>
      )}

      {isRendering && (
        <div className="export-progress">
          <div className="export-status">{exportState.status}</div>
          <div className="export-progress-bar">
            <div
              className="export-progress-fill"
              style={{ width: `${exportState.progress}%` }}
            />
          </div>
          <div className="export-status" style={{ opacity: 0.6 }}>{Math.round(exportState.progress)}%</div>
        </div>
      )}

      {exportState.phase === 'done' && (
        <div className="export-progress">
          <div className="export-status export-status--done">{t('exportDone')}</div>
          <button className="btn-full" onClick={handleReset} style={{ marginTop: '4px' }}>
            {t('exportClose')}
          </button>
        </div>
      )}

      {exportState.phase === 'error' && (
        <div className="export-progress">
          <div className="export-status export-status--error">{exportState.message}</div>
          <button className="btn-full" onClick={handleReset} style={{ marginTop: '4px' }}>
            {t('exportClose')}
          </button>
        </div>
      )}
    </div>
  );
}
