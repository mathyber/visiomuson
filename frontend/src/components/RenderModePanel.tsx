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
  controlsDisabled?: boolean;

  // Export action
  exportLabel: string;
  onExport: () => void;

  // Watermark
  removeWatermark: boolean;
  onRemoveWatermarkChange: (v: boolean) => void;

  // Optional export range
  rangeFromValue: string;
  rangeToValue: string;
  onRangeFromChange: (value: string) => void;
  onRangeToChange: (value: string) => void;
  onRangeFromBlur?: () => void;
  onRangeToBlur?: () => void;
  rangeErrorText?: string;
  rangeHintText?: string;
  showRange?: boolean;

  // State
  phase: RenderPhase;
}

export default function RenderModePanel<R extends string, F extends number, Q extends string>({
  resolution, resolutionOptions, onResolutionChange,
  fps, fpsOptions, onFpsChange,
  quality, qualityOptions, onQualityChange,
  bitrateHint, disabled, controlsDisabled,
  exportLabel, onExport,
  removeWatermark, onRemoveWatermarkChange,
  rangeFromValue, rangeToValue, onRangeFromChange, onRangeToChange, onRangeFromBlur, onRangeToBlur, rangeErrorText, rangeHintText,
  showRange = true,
  phase,
}: Props<R, F, Q>) {
  const { t } = useT();
  const settingsDisabled = controlsDisabled ?? (phase === 'rendering' || phase === 'queued');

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
        disabled={settingsDisabled}
      />

      <LabeledToggle
        label={t('removeWatermark')}
        checked={removeWatermark}
        onChange={onRemoveWatermarkChange}
        disabled={settingsDisabled}
      />

      {showRange && (
        <div className="export-range-grid">
          <label className="export-range-field">
            <span className="sb-ctrl-label">{t('exportRangeFrom')}</span>
            <input
              className="sb-param-number-input"
              type="text"
              inputMode="numeric"
              placeholder="0:00"
              value={rangeFromValue}
              onChange={(e) => onRangeFromChange(e.target.value)}
              onBlur={onRangeFromBlur}
              disabled={settingsDisabled}
            />
          </label>
          <label className="export-range-field">
            <span className="sb-ctrl-label">{t('exportRangeTo')}</span>
            <input
              className="sb-param-number-input"
              type="text"
              inputMode="numeric"
              placeholder="0:00"
              value={rangeToValue}
              onChange={(e) => onRangeToChange(e.target.value)}
              onBlur={onRangeToBlur}
              disabled={settingsDisabled}
            />
          </label>
        </div>
      )}

      {showRange && rangeErrorText ? (
        <p className="export-hint export-hint--danger">{rangeErrorText}</p>
      ) : showRange && rangeHintText ? (
        <p className="export-hint">{rangeHintText}</p>
      ) : null}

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
