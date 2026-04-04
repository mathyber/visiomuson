import { useState, type FormEvent } from 'react';
import { useT } from '../i18n/index.js';
import { api, type User } from '../api/client.js';
import DeleteAccountModal from './DeleteAccountModal.js';

interface Props {
  user: User;
  onClose: () => void;
  onAccountDeleted: () => void;
}

export default function UserProfileModal({ user, onClose, onAccountDeleted }: Props) {
  const { t } = useT();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState(false);
  const [pwSubmitting, setPwSubmitting] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess(false);

    if (newPassword !== confirmPassword) {
      setPwError(t('passwordMismatch'));
      return;
    }

    setPwSubmitting(true);
    try {
      await api.auth.changePassword(currentPassword, newPassword);
      setPwSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : t('authError'));
    } finally {
      setPwSubmitting(false);
    }
  };

  if (showDeleteConfirm) {
    return (
      <DeleteAccountModal
        onClose={() => setShowDeleteConfirm(false)}
        onDeleted={onAccountDeleted}
      />
    );
  }

  return (
    <div className="auth-modal-overlay" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="auth-modal profile-modal">
        <button className="auth-modal-close" onClick={onClose} title="Close">×</button>

        <div className="auth-tabs">
          <button className="auth-tab active">{t('accountSettings')}</button>
        </div>

        {/* Email */}
        <div className="profile-email-row">
          <span className="auth-field-label">{t('yourEmail')}</span>
          <span className="profile-email-value">{user.email}</span>
        </div>

        {/* Change password */}
        <div className="profile-section-title">{t('changePasswordSection')}</div>
        <form className="auth-form profile-pw-form" onSubmit={handleChangePassword}>
          <label className="auth-field-label">{t('currentPassword')}</label>
          <input
            className="auth-input"
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={e => setCurrentPassword(e.target.value)}
          />

          <label className="auth-field-label">{t('newPassword')}</label>
          <input
            className="auth-input"
            type="password"
            autoComplete="new-password"
            required
            value={newPassword}
            onChange={e => setNewPassword(e.target.value)}
          />

          <label className="auth-field-label">{t('confirmPassword')}</label>
          <input
            className="auth-input"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={e => setConfirmPassword(e.target.value)}
          />

          {pwError && <div className="auth-error">{pwError}</div>}
          {pwSuccess && <div className="auth-notice" style={{ color: 'var(--accent)' }}>{t('changePasswordSuccess')}</div>}

          <button className="btn-full" type="submit" disabled={pwSubmitting} style={{ marginTop: '4px' }}>
            {pwSubmitting ? '…' : t('changePassword')}
          </button>
        </form>

        {/* Danger zone — intentionally small and unobtrusive */}
        <div className="profile-danger-zone">
          <button
            className="profile-delete-link"
            onClick={() => setShowDeleteConfirm(true)}
          >
            {t('deleteAccount')}
          </button>
        </div>
      </div>
    </div>
  );
}
