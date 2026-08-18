import VideoSettingsControls from './VideoSettingsControls.js';
import LabeledToggle from './LabeledToggle.js';
import { useT } from '../i18n/index.js';

export type RenderPhase = 'idle' | 'rendering' | 'done' | 'error';
type QualityOption<Q extends string> = {
  value: Q;
  label: string;
};

/** Range fields only accept m:ss / h:mm:ss / plain seconds — strip anything else as the user types. */
function sanitizeRangeInputChars(value: string): string {
  return value.replace(/[^0-9:.]/g, '');
}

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
  hideQuality?: boolean;
  bitrateHint: string | null;
  disabled?: boolean;
  controlsDisabled?: boolean;

  // Export action
  exportLabel: string;
  onExport: () => void;

  // Watermark
  removeWatermark: boolean;
  onRemoveWatermarkChange: (v: boolean) => void;

  // Optional GIF export toggle (rendered as a peer of the watermark toggle,
  // rather than a standalone control, so it reads as a minor extra option).
  showGifToggle?: boolean;
  exportAsGif?: boolean;
  onExportAsGifChange?: (v: boolean) => void;
  gifHintText?: string;

  // Optional accurate-preroll toggle — only meaningful (and shown) when the export range
  // starts partway through the track.
  showAccuratePrerollToggle?: boolean;
  accuratePreroll?: boolean;
  onAccuratePrerollChange?: (v: boolean) => void;
  accuratePrerollHintText?: string;

  // Optional export range
  rangeFromValue: string;
  rangeToValue: string;
  onRangeFromChange: (value: string) => void;
  onRangeToChange: (value: string) => void;
  onRangeFromBlur?: () => void;
  onRangeToBlur?: () => void;
  rangeErrorText?: string;
  rangeHintText?: string;
  rangeToPlaceholder?: string;
  showRange?: boolean;

  // State
  phase: RenderPhase;
}

export default function RenderModePanel<R extends string, F extends number, Q extends string>({
  resolution, resolutionOptions, onResolutionChange,
  fps, fpsOptions, onFpsChange,
  quality, qualityOptions, onQualityChange, hideQuality,
  bitrateHint, disabled, controlsDisabled,
  exportLabel, onExport,
  removeWatermark, onRemoveWatermarkChange,
  showGifToggle, exportAsGif, onExportAsGifChange, gifHintText,
  showAccuratePrerollToggle, accuratePreroll, onAccuratePrerollChange, accuratePrerollHintText,
  rangeFromValue, rangeToValue, onRangeFromChange, onRangeToChange, onRangeFromBlur, onRangeToBlur, rangeErrorText, rangeHintText,
  rangeToPlaceholder,
  showRange = true,
  phase,
}: Props<R, F, Q>) {
  const { t } = useT();
  const settingsDisabled = controlsDisabled ?? phase === 'rendering';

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
        hideQuality={hideQuality}
        disabled={settingsDisabled}
      />

      {showRange && (
        <div className="sb-ctrl-row">
          <span className="sb-ctrl-label export-range-label" title={rangeHintText}>{t('exportRange')}</span>
          <div className="export-range-inline">
            <input
              className="sb-param-number-input"
              type="text"
              inputMode="numeric"
              placeholder="0:00"
              aria-label={t('exportRangeFrom')}
              value={rangeFromValue}
              onChange={(e) => onRangeFromChange(sanitizeRangeInputChars(e.target.value))}
              onBlur={onRangeFromBlur}
              disabled={settingsDisabled}
            />
            <span className="export-range-sep">–</span>
            <input
              className="sb-param-number-input"
              type="text"
              inputMode="numeric"
              placeholder={rangeToPlaceholder || '0:00'}
              aria-label={t('exportRangeTo')}
              value={rangeToValue}
              onChange={(e) => onRangeToChange(sanitizeRangeInputChars(e.target.value))}
              onBlur={onRangeToBlur}
              disabled={settingsDisabled}
            />
          </div>
        </div>
      )}

      {showRange && rangeErrorText && (
        <p className="export-hint export-hint--danger">{rangeErrorText}</p>
      )}

      {showAccuratePrerollToggle && (
        <LabeledToggle
          label={t('accuratePreroll')}
          checked={!!accuratePreroll}
          onChange={onAccuratePrerollChange!}
          disabled={settingsDisabled}
          hint={accuratePrerollHintText}
        />
      )}

      <LabeledToggle
        label={t('removeWatermark')}
        checked={removeWatermark}
        onChange={onRemoveWatermarkChange}
        disabled={settingsDisabled}
      />

      {showGifToggle && (
        <LabeledToggle
          label={t('exportAsGif')}
          checked={!!exportAsGif}
          onChange={onExportAsGifChange!}
          disabled={settingsDisabled}
          hint={gifHintText}
        />
      )}

      <div className='d-flex'>
        {bitrateHint && (
          <p className="export-hint">
            {bitrateHint}
          </p>
        )}
        {phase !== 'rendering' && (
           <button className="btn-right" onClick={onExport} disabled={disabled}>
            {exportLabel}
           </button>
        )}
      </div>

    </>
  );
}
