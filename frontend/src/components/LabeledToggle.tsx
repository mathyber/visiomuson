import ToggleSwitch from './ToggleSwitch.js';

export default function LabeledToggle({ label, checked, onChange, disabled, hint }: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <div className="sb-row" style={{ alignItems: 'center' }}>
      <ToggleSwitch checked={checked} onChange={onChange} disabled={disabled} />
      <span className="sb-slider-label" style={{ flex: 1 }} title={hint}>
        <span style={{ opacity: disabled ? 0.5 : 1 }}>{label}</span>
      </span>
    </div>
  );
}
