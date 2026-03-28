import ToggleSwitch from './ToggleSwitch.js';

export default function LabeledToggle({ label, checked, onChange, disabled }: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="sb-row" style={{ alignItems: 'center' }}>
      <span className="sb-slider-label" style={{ flex: 1 }}><span>{label}</span></span>
      <ToggleSwitch checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}
