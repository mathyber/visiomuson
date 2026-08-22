import { lazy, useState } from 'react';
import { useT } from '../i18n/index.js';

const Modal = lazy(() => import('./Modal.js'));

export default function RenameModal({
  title,
  initialName,
  errorFallback,
  onSave,
  onClose,
}: {
  title: string;
  initialName: string;
  errorFallback: string;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useT();
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setError('');
    try {
      await onSave(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : errorFallback);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      <div className="modal-body">
        <input
          type="text"
          className="topbar-project-name-input"
          style={{ width: '100%', marginBottom: 8 }}
          value={name}
          autoFocus
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void handleSave(); }}
        />
        {error && <div className="auth-error" style={{ marginBottom: 8 }}>{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={saving}>
            {t('cancel')}
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleSave()}
            disabled={saving || !name.trim()}
          >
            {t('save')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
