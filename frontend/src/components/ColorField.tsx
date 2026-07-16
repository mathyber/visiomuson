import type { CSSProperties } from 'react';
import { useRafThrottledCallback } from '../hooks/useRafThrottledCallback.js';

export interface ColorFieldProps {
  label?: string;
  value: string;
  onChange: (hex: string) => void;
  disabled?: boolean;
  title?: string;
  showHex?: boolean;
  style?: CSSProperties;
}

export default function ColorField({
  label,
  value,
  onChange,
  disabled,
  title,
  showHex = true,
  style,
}: ColorFieldProps) {
  const throttledOnChange = useRafThrottledCallback(onChange);

  return (
    <div className="color-field" style={style}>
      {label && <span className="color-field-label">{label}</span>}
      {showHex && <span className="color-field-hex">{value.toUpperCase()}</span>}
      <input
        type="color"
        className="color-field-swatch"
        value={value}
        disabled={disabled}
        title={title ?? value}
        onChange={(e) => throttledOnChange(e.target.value)}
      />
    </div>
  );
}
