import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../../i18n/index.js';
import { useAuth } from '../../auth/AuthContext.js';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.js';
import DeleteAccountModal from '../../components/DeleteAccountModal.js';

export default function ProfileTab() {
  const { t } = useT();
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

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

  const handleAccountDeleted = async () => {
    setShowDeleteConfirm(false);
    await logout();
    showToast(t('deleteAccountSuccess'));
    navigate('/');
  };

  if (!user) return null;

  return (
    <div className="profile-tab">
      <h1 className="dashboard-title">{t('tabProfile')}</h1>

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
        {pwSuccess && (
          <div className="auth-notice" style={{ color: 'var(--accent)' }}>
            {t('changePasswordSuccess')}
          </div>
        )}

        <button className="btn-full" type="submit" disabled={pwSubmitting} style={{ marginTop: '4px' }}>
          {pwSubmitting ? '…' : t('changePassword')}
        </button>
      </form>

      {/* Danger zone */}
      <div className="profile-danger-zone">
        <button
          className="profile-delete-link"
          onClick={() => setShowDeleteConfirm(true)}
        >
          {t('deleteAccount')}
        </button>
      </div>

      {showDeleteConfirm && (
        <DeleteAccountModal
          onClose={() => setShowDeleteConfirm(false)}
          onDeleted={handleAccountDeleted}
        />
      )}
    </div>
  );
}
