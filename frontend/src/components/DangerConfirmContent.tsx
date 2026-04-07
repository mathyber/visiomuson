interface DangerConfirmContentProps {
  warning: string;
  context?: string;
  confirmLabel: string;
  cancelLabel: string;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function DangerConfirmContent({
  warning,
  context,
  confirmLabel,
  cancelLabel,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: DangerConfirmContentProps) {
  return (
    <div className="auth-form auth-form--danger">
      <p className="auth-notice auth-notice--danger">{warning}</p>
      {context && <p className="auth-context-line">{context}</p>}
      <div className="auth-actions">
        <button type="button" className="btn-full" onClick={onCancel} disabled={confirmDisabled}>
          {cancelLabel}
        </button>
        <button type="button" className="btn-full btn-danger" onClick={onConfirm} disabled={confirmDisabled}>
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
