import { useT } from '../i18n/index.js';
import type { RenderSettings } from '../api/client.js';
import type { RenderJobState } from '../App.js';

const RESOLUTIONS = ['1080p', '1440p', '4k', '720p'] as const;
type ExportResolution = typeof RESOLUTIONS[number];

const FPS_OPTIONS = [30, 60] as const;
type ExportFps = typeof FPS_OPTIONS[number];

type ExportQuality = 'auto' | 'high' | 'ultra';

interface Props {
  disabled: boolean;
  currentSettings: RenderSettings;
  resolution: ExportResolution;
  fps: ExportFps;
  quality: ExportQuality;
  onResolutionChange: (value: ExportResolution) => void;
  onFpsChange: (value: ExportFps) => void;
  onQualityChange: (value: ExportQuality) => void;
  renderState: RenderJobState;
  onExport: (settings: RenderSettings) => void;
  onReset: () => void;
}

export default function ExportPanel({
  disabled,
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
}: Props) {
  const { t } = useT();

  const handleExport = () => {
    onExport({ ...currentSettings, resolution, fps, quality });
  };

  const isRendering = renderState.phase === 'rendering';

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

      {renderState.phase === 'idle' && (
        <button
          className="btn-full"
          disabled={disabled}
          onClick={handleExport}
          title={disabled ? t('loadFileFirst') : undefined}
        >
          {t('exportVideo')}
        </button>
      )}

      {isRendering && (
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
          <button className="btn-full" onClick={onReset} style={{ marginTop: '4px' }}>
            {t('exportClose')}
          </button>
        </div>
      )}
    </div>
  );
}
