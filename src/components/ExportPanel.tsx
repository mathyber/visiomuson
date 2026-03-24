import { useT } from '../i18n/index.js';
import VideoSettingsControls from './VideoSettingsControls.js';
import type { RenderSettings } from '../api/client.js';
import type { RenderJobState } from '../App.js';

const RESOLUTIONS = ['720p', '1080p', '1440p', '4k'] as const;
type ExportResolution = typeof RESOLUTIONS[number];

const FPS_OPTIONS = [30, 60] as const;
type ExportFps = typeof FPS_OPTIONS[number];

type ExportQuality = 'auto' | 'high' | 'ultra';

interface Props {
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
      <VideoSettingsControls
        resolution={resolution}
        resolutionOptions={RESOLUTIONS}
        onResolutionChange={onResolutionChange}
        fps={fps}
        fpsOptions={FPS_OPTIONS}
        onFpsChange={onFpsChange}
        quality={quality}
        onQualityChange={onQualityChange}
        disabled={isRendering}
      />

      {renderState.phase === 'idle' && (
        <button
          className="btn-full"
          onClick={handleExport}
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
