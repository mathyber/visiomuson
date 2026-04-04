import { useState, type FormEvent } from 'react';
import { useT } from '../i18n/index.js';
import { api } from '../api/client.js';

interface Props {
  onClose: () => void;
  onDeleted: () => void;
}

export default function DeleteAccountModal({ onClose, onDeleted }: Props) {
  const { t } = useT();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await api.auth.deleteAccount(password);
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('authError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="auth-modal">
        <button className="auth-modal-close" onClick={onClose} title="Close">×</button>
        <div className="auth-tabs">
          <button className="auth-tab active">{t('deleteAccountTitle')}</button>
        </div>
        <form className="auth-form" onSubmit={handleSubmit}>
          <p className="auth-notice" style={{ color: 'var(--danger)', marginBottom: '8px' }}>
            {t('deleteAccountWarning')}
          </p>
          <label className="auth-field-label">{t('deleteAccountPasswordHint')}</label>
          <input
            className="auth-input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
          />
          {error && <div className="auth-error">{error}</div>}
          <button
            className="btn-full btn-danger"
            type="submit"
            disabled={submitting}
            style={{ marginTop: '4px' }}
          >
            {submitting ? '…' : t('deleteAccountConfirm')}
          </button>
          <button type="button" className="auth-link" onClick={onClose}>
            ← {t('cancel')}
          </button>
        </form>
      </div>
    </div>
  );
}
