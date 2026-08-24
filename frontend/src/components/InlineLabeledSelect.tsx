import type { InputHTMLAttributes, ReactNode } from 'react';
import { SliderResetButton } from './SliderResetButton.js';

export type InlineLabeledSelectOption = { value: string; label: ReactNode };

type InlineLabeledRowProps = {
  label: ReactNode;
  children: ReactNode;
  /** Appended to the row `className` */
  rowClassName?: string;
  /** Appended to the label `span` (e.g. `sb-ctrl-label--with-reset`) */
  labelClassName?: string;
};

/** Label on the left, control on the right — same layout as export «Quality» row. */
export function InlineLabeledRow({ label, children, rowClassName, labelClassName }: InlineLabeledRowProps) {
  const labelCls = ['sb-ctrl-label', labelClassName].filter(Boolean).join(' ');
  return (
    <div className={`sb-ctrl-row sb-layer-inline-select-row${rowClassName ? ` ${rowClassName}` : ''}`}>
      <span className={labelCls}>{label}</span>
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
  /** Omit for no upper bound. */
  max?: number;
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
  const hasReset = Boolean(onReset && resetTitle);
  const labelNode =
    onReset && resetTitle ? (
      <>
        <span className="sb-ctrl-label-text">{label}</span>
        <SliderResetButton title={resetTitle} onClick={onReset} />
      </>
    ) : (
      label
    );
  return (
    <InlineLabeledRow label={labelNode} labelClassName={hasReset ? 'sb-ctrl-label--with-reset' : undefined}>
      <div className="sb-inline-field-cluster">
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
            const clamped = Math.max(min, max === undefined ? next : Math.min(max, next));
            onChange(clamped);
          }}
        />
      </div>
    </InlineLabeledRow>
  );
}

type InlineLabeledTextInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type'
> & {
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
};

/** Text `<input>` in an `InlineLabeledRow` — same rhythm as InlineLabeledNumberInput, for
 * AI-effect-declared `type: 'text'` params (see SchemaParamsPanel.tsx). */
export function InlineLabeledTextInput({
  label,
  value,
  onChange,
  disabled,
  className,
  ...rest
}: InlineLabeledTextInputProps) {
  // sb-param-number-input carries the actual themed appearance (dark background/border/color) —
  // its name is a historical leftover from being written for the number input first, but the
  // base rule (styles.css) applies regardless of `type`; only the spin-button/appearance rules
  // are number-specific. sb-inline-field-input alone is layout-only (flex sizing), no visuals.
  const inputClass = ['sb-param-number-input', 'sb-inline-field-input', className].filter(Boolean).join(' ');
  return (
    <InlineLabeledRow label={label}>
      <div className="sb-inline-field-cluster">
        <input
          {...rest}
          type="text"
          className={inputClass}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </InlineLabeledRow>
  );
}
