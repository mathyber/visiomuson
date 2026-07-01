import { useT } from '../i18n/index.js';

type QualityOption<Q extends string> = {
  value: Q;
  label: string;
};

interface Props<R extends string, F extends number, Q extends string> {
  resolution: R;
  resolutionOptions: readonly R[];
  onResolutionChange: (value: R) => void;
  fps: F;
  fpsOptions: readonly F[];
  onFpsChange: (value: F) => void;
  quality: Q;
  qualityOptions?: readonly QualityOption<Q>[];
  onQualityChange: (value: Q) => void;
  /** Hides the quality/bitrate selector — e.g. it doesn't apply to GIF export. */
  hideQuality?: boolean;
  disabled?: boolean;
  getResolutionLabel?: (value: R) => string;
}

export default function VideoSettingsControls<R extends string, F extends number, Q extends string>({
  resolution,
  resolutionOptions,
  onResolutionChange,
  fps,
  fpsOptions,
  onFpsChange,
  quality,
  qualityOptions,
  onQualityChange,
  hideQuality,
  disabled,
  getResolutionLabel,
}: Props<R, F, Q>) {
  const { t } = useT();
  const resolvedQualityOptions = qualityOptions ?? ([
    { value: 'auto', label: t('qualityAuto') },
    { value: 'high', label: t('qualityHigh') },
    { value: 'ultra', label: t('qualityUltra') },
  ] as QualityOption<Q>[]);
  const resolveLabel = getResolutionLabel ?? ((value: R) => value.toUpperCase());

  return (
    <>
      <div className="sb-ctrl-row">
        <span className="sb-ctrl-label">{t('exportResolution')}</span>
        <select
          value={resolution}
          disabled={disabled}
          onChange={(e) => onResolutionChange(e.target.value as R)}
        >
          {resolutionOptions.map((r) => (
            <option key={r} value={r}>
              {resolveLabel(r)}
            </option>
          ))}
        </select>
      </div>

      <div className="sb-ctrl-row">
        <span className="sb-ctrl-label">{t('recordFps')}</span>
        <div className="btn-group">
          {fpsOptions.map((f) => (
            <button
              key={f}
              className={fps === f ? 'active' : ''}
              disabled={disabled}
              onClick={() => onFpsChange(f)}
            >
              {f}fps
            </button>
          ))}
        </div>
      </div>

      {!hideQuality && (
        <div className="sb-ctrl-row">
          <span className="sb-ctrl-label">{t('recordQuality')}</span>
          <select
            value={quality}
            disabled={disabled}
            onChange={(e) => onQualityChange(e.target.value as Q)}
          >
            {resolvedQualityOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      )}
    </>
  );
}
