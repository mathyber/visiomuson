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

  // Watermark
  removeWatermark: boolean;
  onRemoveWatermarkChange: (v: boolean) => void;

  // State
  phase: RenderPhase;
}

export default function RenderModePanel<R extends string, F extends number, Q extends string>({
  resolution, resolutionOptions, onResolutionChange,
  fps, fpsOptions, onFpsChange,
  quality, qualityOptions, onQualityChange,
  bitrateHint, disabled,
  exportLabel, onExport,
  removeWatermark, onRemoveWatermarkChange,
  phase,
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
        {phase !== 'rendering' && phase !== 'queued' && (
           <button className="btn-right" onClick={onExport} disabled={disabled}>
            {exportLabel}
           </button>
        )}
      </div>

    </>
  );
}
