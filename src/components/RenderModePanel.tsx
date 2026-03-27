import VideoSettingsControls from './VideoSettingsControls.js';
import LabeledToggle from './LabeledToggle.js';
import { useT } from '../i18n/index.js';

export type RenderPhase = 'idle' | 'rendering' | 'done' | 'error';

interface Props<R extends string, F extends number, Q extends string> {
  // VideoSettings
  resolution: R;
  resolutionOptions: readonly R[];
  onResolutionChange: (v: R) => void;
  fps: F;
  fpsOptions: readonly F[];
  onFpsChange: (v: F) => void;
  quality: Q;
  onQualityChange: (v: Q) => void;
  bitrateHint: string | null;
  disabled?: boolean;

  // Export action
  exportLabel: string;
  onExport: () => void;

  // Watermark
  removeWatermark: boolean;
  onRemoveWatermarkChange: (v: boolean) => void;

  // State
  phase: RenderPhase;
  renderingLabel: string;
  progress: number;
  progressDetail: string;
  doneLabel: string;
  errorMessage?: string;
  onErrorAction: () => void;
  errorActionLabel: string;
}

export default function RenderModePanel<R extends string, F extends number, Q extends string>({
  resolution, resolutionOptions, onResolutionChange,
  fps, fpsOptions, onFpsChange,
  quality, onQualityChange,
  bitrateHint, disabled,
  exportLabel, onExport,
  removeWatermark, onRemoveWatermarkChange,
  phase, renderingLabel, progress, progressDetail,
  doneLabel, errorMessage, onErrorAction, errorActionLabel,
}: Props<R, F, Q>) {
  const { t } = useT();

  return (
    <>
      <VideoSettingsControls
        resolution={resolution}
        resolutionOptions={resolutionOptions}
        onResolutionChange={onResolutionChange}
        fps={fps}
        fpsOptions={fpsOptions}
        onFpsChange={onFpsChange}
        quality={quality}
        onQualityChange={onQualityChange}
        disabled={phase === 'rendering'}
      />

      <LabeledToggle
        label={t('removeWatermark')}
        checked={removeWatermark}
        onChange={onRemoveWatermarkChange}
        disabled={phase === 'rendering'}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '50% 50%' }}>
        {bitrateHint ? (
          <p style={{ textAlign: 'left', fontSize: 11, color: 'var(--text-muted, #888)', margin: '5px 0 6px' }}>
            {bitrateHint}
          </p>
        ) : <div/>}
        <div>
          {phase === 'idle' && (
            <button className="btn-full" onClick={onExport} disabled={disabled}>
              {exportLabel}
            </button>
          )}
        </div>
      </div>

      {phase === 'rendering' && (
        <div className="export-progress">
          <div className="export-status">
            <div>{renderingLabel}</div>
            <div>
              {progressDetail}
            </div>
          </div>
          <div className="export-progress-bar">
            <div className="export-progress-fill" style={{ width: `${progress}%` }} />
          </div>
          
        </div>
      )}

      {phase === 'done' && (
        <div className="export-progress">
          <div className="export-status export-status--done">{doneLabel}</div>
        </div>
      )}

      {phase === 'error' && (
        <div className="export-progress">
          <div className="export-status export-status--error">{errorMessage}</div>
          <button className="btn-full" onClick={onErrorAction} style={{ marginTop: 4 }}>
            {errorActionLabel}
          </button>
        </div>
      )}
    </>
  );
}
