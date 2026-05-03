import type { InputHTMLAttributes, ReactNode } from 'react';
import { SliderResetButton } from './SliderResetButton.js';

export type InlineLabeledSelectOption = { value: string; label: ReactNode };

type InlineLabeledRowProps = {
  label: ReactNode;
  children: ReactNode;
  /** Appended to the row `className` */
  rowClassName?: string;
};

/** Label on the left, control on the right — same layout as export «Quality» row. */
export function InlineLabeledRow({ label, children, rowClassName }: InlineLabeledRowProps) {
  return (
    <div className={`sb-ctrl-row sb-layer-inline-select-row${rowClassName ? ` ${rowClassName}` : ''}`}>
      <span className="sb-ctrl-label">{label}</span>
      {children}
    </div>
  );
}

type InlineLabeledSelectProps = {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  options?: InlineLabeledSelectOption[];
  children?: ReactNode;
};

/** Native `<select>` in an `InlineLabeledRow`, with flat styling and custom chevron (`sb-inline-select`). */
export function InlineLabeledSelect({
  label,
  value,
  onChange,
  disabled,
  options,
  children,
}: InlineLabeledSelectProps) {
  return (
    <InlineLabeledRow label={label}>
      <select
        className="sb-inline-select"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
      >
        {options
          ? options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))
          : children}
      </select>
    </InlineLabeledRow>
  );
}

type InlineLabeledNumberInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'min' | 'max' | 'step' | 'type'
> & {
  label: ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** When true, commits with `parseInt` (shape sizes, seeds with integer step). */
  integer?: boolean;
  onChange: (value: number) => void;
  resetTitle?: string;
  onReset?: () => void;
};

/** Number `<input>` in an `InlineLabeledRow` — same rhythm as `InlineLabeledSelect`. */
export function InlineLabeledNumberInput({
  label,
  value,
  min,
  max,
  step = 1,
  integer = false,
  onChange,
  disabled,
  resetTitle,
  onReset,
  className,
  ...rest
}: InlineLabeledNumberInputProps) {
  const inputClass = ['sb-param-number-input', 'sb-inline-field-input', className].filter(Boolean).join(' ');
  return (
    <InlineLabeledRow label={label}>
      <div className="sb-inline-field-cluster">
        {onReset && resetTitle ? (
          <SliderResetButton title={resetTitle} onClick={onReset} />
        ) : null}
        <input
          {...rest}
          type="number"
          className={inputClass}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => {
            const raw = e.target.value;
            const next = integer ? Number.parseInt(raw, 10) : Number.parseFloat(raw);
            if (!Number.isFinite(next)) return;
            const clamped = Math.max(min, Math.min(max, next));
            onChange(clamped);
          }}
        />
      </div>
    </InlineLabeledRow>
  );
}
