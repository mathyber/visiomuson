import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  onClose: () => void;
  children: ReactNode;
  title?: string;
  className?: string;
  /** Extra class on the header row, for callers that need to override its default padding/height
   * (e.g. BgRemoveEditor's taller toolbar-style header). */
  headerClassName?: string;
  /** Disables the close button (e.g. while a background operation is in progress) without
   * disabling Escape/outside-click, matching how the rest of the modal's own action buttons
   * are typically disabled during that same operation. */
  closeDisabled?: boolean;
  /** Extra content in the header row, after the title (e.g. VisualPickerModal's search box) —
   * only rendered alongside a title, never on its own. */
  headerExtra?: ReactNode;
  /** Portals the overlay to document.body instead of rendering in place — for callers mounted
   * deep inside scrollable/nested UI (VisualPickerModal), where a plain fixed-position overlay
   * risks being clipped by an ancestor. */
  portal?: boolean;
}

export default function Modal({ onClose, children, title, className, headerClassName, closeDisabled, headerExtra, portal }: ModalProps) {
  const mouseDownOnOverlay = useRef(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  const modal = (
    <div
      className="modal-overlay"
      onMouseDown={e => { mouseDownOnOverlay.current = e.target === e.currentTarget; }}
      onClick={e => { if (e.target === e.currentTarget && mouseDownOnOverlay.current) onClose(); }}
    >
      <div className={`auth-modal modal-shell${className ? ` ${className}` : ''}`}>
        {title !== undefined && (
          <div className={`modal-header${headerClassName ? ` ${headerClassName}` : ''}`}>
            <span className="modal-title">{title}</span>
            {headerExtra}
          </div>
        )}
        <button className="modal-close" onClick={onClose} disabled={closeDisabled} title="Close" aria-label="Close">
          <X size={16} />
        </button>
        {children}
      </div>
    </div>
  );

  return portal ? createPortal(modal, document.body) : modal;
}
