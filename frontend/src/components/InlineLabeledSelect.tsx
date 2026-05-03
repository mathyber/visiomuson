import type { ReactNode } from 'react';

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
