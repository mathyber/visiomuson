interface LoaderProps {
  label?: string;
  variant?: 'inline' | 'overlay';
  compact?: boolean;
}

export default function Loader({
  label,
  variant = 'inline',
  compact = false,
}: LoaderProps) {
  const className = [
    'loader',
    variant === 'overlay' ? 'loader--overlay' : '',
    compact ? 'loader--compact' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={className} role="status" aria-live="polite">
      <span className="loader-spinner" aria-hidden="true" />
      {label && <span>{label}</span>}
    </div>
  );
}
