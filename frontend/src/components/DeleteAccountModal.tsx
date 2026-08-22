import { useState, type FormEvent } from 'react';
import { useT } from '../i18n/index.js';
import { api } from '../api/client.js';
import Modal from './Modal.js';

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
    <Modal title={t('deleteAccountTitle')} onClose={onClose}>
      <form className="auth-form auth-form--danger" onSubmit={handleSubmit}>
        <p className="auth-notice auth-notice--danger">{t('deleteAccountWarning')}</p>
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

        <div className="modal-actions">
          <button type="button" className="btn-full" onClick={onClose} disabled={submitting}>
            {t('cancel')}
          </button>
          <button className="btn-full btn-danger" type="submit" disabled={submitting}>
            {submitting ? '...' : t('deleteAccountConfirm')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
