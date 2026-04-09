import VideoSettingsControls from './VideoSettingsControls.js';
import LabeledToggle from './LabeledToggle.js';
import { useT } from '../i18n/index.js';

export type RenderPhase = 'idle' | 'queued' | 'rendering' | 'done' | 'error';
type QualityOption<Q extends string> = {
  value: Q;
  label: string;
};

interface Props<R extends string, F extends number, Q extends string> {
  // VideoSettings
  resolution: R;
  resolutionOptions: readonly R[];
  onResolutionChange: (v: R) => void;
  fps: F;
  fpsOptions: readonly F[];
  onFpsChange: (v: F) => void;
  quality: Q;
  qualityOptions?: readonly QualityOption<Q>[];
  onQualityChange: (v: Q) => void;
  bitrateHint: string | null;
  disabled?: boolean;

  // Export action
  exportLabel: string;
  onExport: () => void;

  // Cancel action (server render only)
  onCancel?: () => void;
  cancelLabel?: string;

  // Watermark
  removeWatermark: boolean;
  onRemoveWatermarkChange: (v: boolean) => void;

  // State
  phase: RenderPhase;
  queuePosition?: number;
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
  quality, qualityOptions, onQualityChange,
  bitrateHint, disabled,
  exportLabel, onExport,
  onCancel, cancelLabel,
  removeWatermark, onRemoveWatermarkChange,
  phase, queuePosition, renderingLabel, progress, progressDetail,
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
        qualityOptions={qualityOptions}
        onQualityChange={onQualityChange}
        disabled={phase === 'rendering' || phase === 'queued'}
      />

      <LabeledToggle
        label={t('removeWatermark')}
        checked={removeWatermark}
        onChange={onRemoveWatermarkChange}
        disabled={phase === 'rendering' || phase === 'queued'}
      />

      <div className='d-flex'>
        {bitrateHint && (
          <p className="export-hint">
            {bitrateHint}
          </p>
        )}
        {phase === 'idle' && (
           <button className="btn-right" onClick={onExport} disabled={disabled}>
            {exportLabel}
           </button>
        )}
      </div>

      {(phase === 'rendering' || phase === 'queued') && (
        <div className="export-progress">
          <div className="export-status">
            <div>{renderingLabel}{phase === 'queued' && queuePosition ? ` · #${queuePosition}` : ''}</div>
            <div>
              {progressDetail}
            </div>
          </div>
          <div className="export-progress-bar">
            <div className="export-progress-fill" style={{ width: `${progress}%` }} />
          </div>
          {onCancel && (
            <button className="btn-full" onClick={onCancel} style={{ marginTop: '4px' }}>
              {cancelLabel ?? 'Cancel'}
            </button>
          )}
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
          <button className="btn-full" onClick={onErrorAction} style={{ marginTop: '4px' }}>
            {errorActionLabel}
          </button>
        </div>
      )}
    </>
  );
}
