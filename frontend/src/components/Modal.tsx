import { useEffect, type ReactNode } from 'react';

interface ModalProps {
  onClose: () => void;
  children: ReactNode;
  /** If provided, renders a single-tab header with this text as title. */
  title?: string;
  /** Extra class appended to the inner container (default: 'auth-modal'). */
  className?: string;
}

/**
 * Base modal component shared across the app.
 * Handles: dark overlay, click-outside-to-close, Escape key, close button, optional title.
 * Usage:
 *   <Modal title="My Title" onClose={onClose}>…body…</Modal>
 *   <Modal onClose={onClose}>…body with custom header inside…</Modal>
 */
export default function Modal({ onClose, children, title, className }: ModalProps) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div className="auth-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`auth-modal${className ? ` ${className}` : ''}`}>
        <button className="auth-modal-close" onClick={onClose} title="Close">×</button>
        {title !== undefined && (
          <div className="auth-tabs">
            <span className="auth-tab active">{title}</span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
