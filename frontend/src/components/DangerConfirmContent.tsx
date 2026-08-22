interface DangerConfirmContentProps {
  warning: string;
  context?: string;
  confirmLabel: string;
  cancelLabel: string;
  confirmDisabled?: boolean;
  /** Shows a spinner on the confirm button. Defaults to `confirmDisabled` — pass explicitly when
   * the button is disabled for a reason other than the delete itself being in flight. */
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function DangerConfirmContent({
  warning,
  context,
  confirmLabel,
  cancelLabel,
  confirmDisabled = false,
  loading = confirmDisabled,
  onConfirm,
  onCancel,
}: DangerConfirmContentProps) {
  return (
    <div className="auth-form auth-form--danger">
      <p className="auth-notice auth-notice--danger">{warning}</p>
      {context && <p className="auth-context-line">{context}</p>}
      <div className="modal-actions">
        <button type="button" className="btn-full" onClick={onCancel} disabled={confirmDisabled}>
          {cancelLabel}
        </button>
        <button type="button" className="btn-full btn-danger" onClick={onConfirm} disabled={confirmDisabled}>
          {loading && <span className="btn-spinner" aria-hidden="true" />}
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
