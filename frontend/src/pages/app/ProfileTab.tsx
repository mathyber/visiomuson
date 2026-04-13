import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserRound, KeyRound, TriangleAlert, ShieldCheck, Mail, HardDrive } from 'lucide-react';
import { useT } from '../../i18n/index.js';
import { useAuth } from '../../auth/AuthContext.js';
import { api, type StorageUsage } from '../../api/client.js';
import { useToast } from '../../components/Toast.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { formatBytes } from '../../utils/formatBytes.js';

const DeleteAccountModal = lazy(() => import('../../components/DeleteAccountModal.js'));

export default function ProfileTab() {
  const { lang, t } = useT();
  const { user, logout, refreshUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [resendingVerification, setResendingVerification] = useState(false);

  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [emailSuccess, setEmailSuccess] = useState(false);
  const [emailSubmitting, setEmailSubmitting] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState(false);
  const [pwSubmitting, setPwSubmitting] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [storageUsage, setStorageUsage] = useState<StorageUsage | null>(null);
  const [storageLoading, setStorageLoading] = useState(true);
  const [storageError, setStorageError] = useState('');

  useEffect(() => {
    let mounted = true;
    const loadStorageUsage = async () => {
      setStorageLoading(true);
      setStorageError('');
      try {
        const usage = await api.storage.me();
        if (!mounted) return;
        setStorageUsage(usage);
      } catch (err) {
        if (!mounted) return;
        setStorageError(err instanceof Error ? err.message : t('authError'));
      } finally {
        if (mounted) setStorageLoading(false);
      }
    };
    void loadStorageUsage();
    const timer = setInterval(() => { void loadStorageUsage(); }, 20_000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [t]);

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

  const handleChangeEmail = async (e: FormEvent) => {
    e.preventDefault();
    setEmailError('');
    setEmailSuccess(false);

    setEmailSubmitting(true);
    try {
      await api.auth.requestEmailChange(newEmail, emailPassword);
      await refreshUser();
      setEmailSuccess(true);
      setNewEmail('');
      setEmailPassword('');
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : t('authError'));
    } finally {
      setEmailSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setResendingVerification(true);
    try {
      await api.auth.sendVerification();
      showToast(t('verificationSent'), 'success');
    } catch (err) {
      if (err instanceof Error && err.message === 'emailVerificationRequired') {
        showToast(t('emailVerificationRequired'), 'error');
      } else if (err instanceof Error && err.message) {
        showToast(err.message, 'error');
      } else {
        showToast(t('authError'), 'error');
      }
    } finally {
      setResendingVerification(false);
    }
  };

  if (!user) return null;

  const legalSectionTitle = lang === 'ru' ? 'Legal & Privacy' : 'Legal & Privacy';
  const usagePercent = storageUsage?.usagePercent ?? 0;
  const usageFill = Math.max(0, Math.min(100, usagePercent));
  const pendingEmailNotice = user.pendingEmail
    ? lang === 'ru'
      ? `Новый email ожидает подтверждения: ${user.pendingEmail}. Текущий адрес останется активным, пока вы не откроете ссылку из письма.`
      : `Pending email change: ${user.pendingEmail}. Your current address stays active until you open the confirmation link from that email.`
    : null;
  const legalLinks = [
    { to: '/privacy', label: 'Privacy Policy' },
    { to: '/terms', label: 'Terms of Service' },
    { to: '/cookies', label: 'Cookie Policy' },
    { to: '/data-rights', label: lang === 'ru' ? 'Права субъекта данных' : 'Data Subject Rights' },
    { to: '/security', label: 'Security' },
    { to: '/copyright', label: lang === 'ru' ? 'Авторские права' : 'Copyright' },
  ];

  return (
    <TabContentBlock
      label="tabProfile"
    >
      <div className="profile-tab">
        <div className="profile-user-card">
          <div className="profile-avatar">
            <UserRound size={30} strokeWidth={1.3} />
          </div>
          <div className="profile-user-info">
            <div className="profile-user-email">{user.email}</div>
            <div className="profile-user-label">
              {t('yourEmail')} · {user.emailVerified ? t('emailStatusVerified') : t('emailStatusUnverified')}
            </div>
          </div>
        </div>

        <section className="profile-section">
          <div className="profile-section-header">
            <HardDrive size={13} strokeWidth={2} />
            <span>{t('storageSectionTitle')}</span>
          </div>
          <div className="profile-form">
            {storageLoading && <div className="auth-notice">{t('loading')}</div>}
            {!storageLoading && storageError && <div className="auth-error">{storageError}</div>}
            {!storageLoading && storageUsage && (
              <div className="profile-storage">
                <div className="profile-storage-head">
                  <strong>{t('storageUsed')}: {usageFill}%</strong>
                  <span>{formatBytes(storageUsage.totalBytes)} / {formatBytes(storageUsage.maxStorageBytesPerUser)}</span>
                </div>
                <div className="export-progress-bar">
                  <div className="export-progress-fill" style={{ width: `${usageFill}%` }} />
                </div>
                <div className="profile-storage-meta">
                  <span>{t('storageProjectMedia')}: {formatBytes(storageUsage.projectMediaBytes)}</span>
                  <span>{t('storageRenderOutputs')}: {formatBytes(storageUsage.renderOutputsBytes)}</span>
                  {storageUsage.reservedRenderBytes > 0 && (
                    <span>{t('storageReservedRenders')}: {formatBytes(storageUsage.reservedRenderBytes)}</span>
                  )}
                </div>
                {storageUsage.exceeded && <div className="auth-error">{t('storageExceededWarning')}</div>}
                {!storageUsage.exceeded && storageUsage.nearLimit && (
                  <div className="auth-notice auth-notice--warning">{t('storageNearLimitWarning')}</div>
                )}
              </div>
            )}
          </div>
        </section>

        {!user.emailVerified && (
          <section className="profile-section profile-section--warning">
            <div className="profile-section-header">
              <Mail size={13} strokeWidth={2} />
              <span>{t('emailVerificationRequiredTitle')}</span>
            </div>
            <div className="profile-form">
              <div className="auth-notice">{t('emailVerificationRequiredBody')}</div>
              <button className="btn-full" onClick={handleResendVerification} disabled={resendingVerification}>
                {resendingVerification ? '...' : t('resendVerification')}
              </button>
            </div>
          </section>
        )}

        {/* Change password */}
        <section className="profile-section">
          <div className="profile-section-header">
            <KeyRound size={13} strokeWidth={2} />
            <span>{t('changePasswordSection')}</span>
          </div>
          <form className="profile-form" onSubmit={handleChangePassword}>
            <div className="profile-field">
              <label className="auth-field-label">{t('currentPassword')}</label>
              <input
                className="auth-input"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
              />
            </div>
            <div className="profile-field">
              <label className="auth-field-label">{t('newPassword')}</label>
              <input
                className="auth-input"
                type="password"
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
              />
            </div>
            <div className="profile-field">
              <label className="auth-field-label">{t('confirmPassword')}</label>
              <input
                className="auth-input"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
              />
            </div>

            {pwError && <div className="auth-error">{pwError}</div>}
            {pwSuccess && (
              <div className="auth-notice" style={{ color: 'var(--accent)' }}>
                {t('changePasswordSuccess')}
              </div>
            )}

            <button className="btn-full" type="submit" disabled={pwSubmitting}>
              {pwSubmitting ? '…' : t('changePassword')}
            </button>
          </form>
        </section>

        <section className="profile-section">
          <div className="profile-section-header">
            <Mail size={13} strokeWidth={2} />
            <span>{t('changeEmailSection')}</span>
          </div>
          <form className="profile-form" onSubmit={handleChangeEmail}>
            <div className="auth-notice">
              {lang === 'ru'
                ? 'Новый адрес станет основным только после подтверждения по ссылке из письма.'
                : 'The new address becomes your primary email only after you confirm it from the email link.'}
            </div>
            {pendingEmailNotice && <div className="auth-notice">{pendingEmailNotice}</div>}
            <div className="profile-field">
              <label className="auth-field-label">{t('newEmail')}</label>
              <input
                className="auth-input"
                type="email"
                autoComplete="email"
                required
                value={newEmail}
                onChange={e => setNewEmail(e.target.value)}
              />
            </div>
            <div className="profile-field">
              <label className="auth-field-label">{t('currentPassword')}</label>
              <input
                className="auth-input"
                type="password"
                autoComplete="current-password"
                required
                value={emailPassword}
                onChange={e => setEmailPassword(e.target.value)}
              />
            </div>

            {emailError && <div className="auth-error">{emailError}</div>}
            {emailSuccess && (
              <div className="auth-notice" style={{ color: 'var(--accent)' }}>
                {t('changeEmailSuccess')}
              </div>
            )}

            <button className="btn-full" type="submit" disabled={emailSubmitting}>
              {emailSubmitting ? '...' : t('changeEmail')}
            </button>
          </form>
        </section>

        {/* Danger zone */}
        <section className="profile-section profile-section--danger">
          <div className="profile-section-header">
            <TriangleAlert size={13} strokeWidth={2} />
            <span>{t('dangerZone')}</span>
          </div>
          <div className="profile-danger-body">
            <p className="profile-danger-desc">{t('deleteAccountWarning')}</p>
            <button
              className="profile-danger-btn"
              onClick={() => setShowDeleteConfirm(true)}
            >
              {t('deleteAccount')}
            </button>
          </div>
        </section>

        <section className="profile-section">
          <div className="profile-section-header">
            <ShieldCheck size={13} strokeWidth={2} />
            <span>{legalSectionTitle}</span>
          </div>
          <div className="profile-legal-links">
            {legalLinks.map((item) => (
              <Link key={item.to} to={item.to} className="profile-legal-link">{item.label}</Link>
            ))}
          </div>
        </section>

        {showDeleteConfirm && (
          <Suspense fallback={null}>
            <DeleteAccountModal
              onClose={() => setShowDeleteConfirm(false)}
              onDeleted={handleAccountDeleted}
            />
          </Suspense>
        )}
      </div>
    </TabContentBlock>
  )
}
