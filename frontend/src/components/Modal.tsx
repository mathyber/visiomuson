import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  onClose: () => void;
  children: ReactNode;
  title?: string;
  className?: string;
}

export default function Modal({ onClose, children, title, className }: ModalProps) {
  const mouseDownOnOverlay = useRef(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      className="auth-modal-overlay"
      onMouseDown={e => { mouseDownOnOverlay.current = e.target === e.currentTarget; }}
      onClick={e => { if (e.target === e.currentTarget && mouseDownOnOverlay.current) onClose(); }}
    >
      <div className={`auth-modal modal-shell${className ? ` ${className}` : ''}`}>
        {title !== undefined && (
          <div className="modal-header">
            <span className="modal-title">{title}</span>
          </div>
        )}
        <button className="auth-modal-close" onClick={onClose} title="Close" aria-label="Close">
          <X size={16} />
        </button>
        {children}
      </div>
    </div>
  );
}
