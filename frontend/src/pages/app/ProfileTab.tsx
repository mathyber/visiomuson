import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserRound, KeyRound, TriangleAlert, ShieldCheck, Mail, HardDrive, Download, Bell, Sparkle } from 'lucide-react';
import { useT } from '../../i18n/index.js';
import { useAuth } from '../../auth/AuthContext.js';
import { api, type StorageUsage } from '../../api/client.js';
import { useToast } from '../../components/Toast.js';
import { useAiCredits } from '../../components/AiCreditsContext.js';
import TabContentBlock from '../../components/TabContentBlock.js';
import { CREDITS_CONTACT_EMAIL } from '../../config/siteMeta.js';
import { formatBytes } from '../../utils/formatBytes.js';
import { triggerDownload } from '../../utils/download.js';

const DeleteAccountModal = lazy(() => import('../../components/DeleteAccountModal.js'));

export default function ProfileTab() {
  const { t } = useT();
  const { user, logout, refreshUser } = useAuth();
  const { showToast } = useToast();
  const { status: creditStatus } = useAiCredits();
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
  const [exportingData, setExportingData] = useState(false);
  const [adminAlertsSaving, setAdminAlertsSaving] = useState(false);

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

  const handleExportData = async () => {
    setExportingData(true);
    try {
      const { blob, fileName } = await api.auth.exportData();
      const href = URL.createObjectURL(blob);
      triggerDownload(href, fileName ?? 'visiomuson-data-export.json');
      setTimeout(() => URL.revokeObjectURL(href), 60_000);
      showToast(t('profileDataExportSuccess'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('profileDataExportFailed'), 'error');
    } finally {
      setExportingData(false);
    }
  };

  if (!user) return null;

  const legalSectionTitle = t('profileLegalSectionTitle');
  const usagePercent = storageUsage?.usagePercent ?? 0;
  const usageFill = Math.max(0, Math.min(100, usagePercent));
  const pendingEmailNotice = user.pendingEmail
    ? `${t('profilePendingEmailPrefix')} ${user.pendingEmail}. ${t('profilePendingEmailSuffix')}`
    : null;
  const legalLinks = [
    { to: '/privacy', label: t('profileLegalPrivacyPolicy') },
    { to: '/terms', label: t('profileLegalTerms') },
    { to: '/cookies', label: t('profileLegalCookies') },
    { to: '/data-rights', label: t('profileLegalDataSubjectRights') },
    { to: '/security', label: t('profileLegalSecurity') },
    { to: '/copyright', label: t('profileLegalCopyright') },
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
              {t('yourEmail')} {user.emailVerified ? t('emailStatusVerified') : t('emailStatusUnverified')}
            </div>
          </div>
        </div>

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

        {user.role === 'admin' && (
          <section className="profile-section">
            <div className="profile-section-header">
              <Bell size={13} strokeWidth={2} />
              <span>{t('profileAdminAlertsSection')}</span>
            </div>
            <div className="profile-form">
              <div className="auth-notice">{t('profileAdminAlertsHint')}</div>
              <label className="profile-checkbox-row">
                <input
                  type="checkbox"
                  checked={user.adminOperationalEmails !== false}
                  disabled={adminAlertsSaving}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setAdminAlertsSaving(true);
                    try {
                      await api.auth.patchMe({ adminOperationalEmails: next });
                      await refreshUser();
                      showToast(t('profileAdminAlertsSaved'), 'success');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : t('authError'), 'error');
                    } finally {
                      setAdminAlertsSaving(false);
                    }
                  }}
                />
                <span>{t('profileAdminAlertsToggle')}</span>
              </label>
            </div>
          </section>
        )}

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
                </div>
                {storageUsage.exceeded && <div className="auth-error">{t('storageExceededWarning')}</div>}
                {!storageUsage.exceeded && storageUsage.nearLimit && (
                  <div className="auth-notice auth-notice--warning">{t('storageNearLimitWarning')}</div>
                )}
              </div>
            )}
          </div>
        </section>

        {creditStatus && !creditStatus.unlimited && (
          <section className="profile-section">
            <div className="profile-section-header">
              <Sparkle size={13} strokeWidth={2} />
              <span>{t('profileAiCreditsSectionTitle')}</span>
            </div>
            <div className="profile-form">
              <div className="profile-storage">
                <div className="profile-storage-head profile-credits-count">
                  <Sparkle size={14} className="topbar-user-dropdown-credits-icon" />
                  <strong>{(creditStatus.balance ?? 0) + (creditStatus.bonusBalance ?? 0)}</strong>
                </div>
                {Boolean(creditStatus.bonusBalance) && (
                  <div className="profile-storage-meta">
                    <span>{t('profileAiCreditsBonusLabel')}: {creditStatus.bonusBalance}</span>
                  </div>
                )}
                <div className="profile-storage-meta">
                  <span>{t('profileAiCreditsResetCaption')}</span>
                </div>
              </div>
              <div className="auth-notice">
                {t('profileAiCreditsWantMore').replace('{email}', CREDITS_CONTACT_EMAIL)}
              </div>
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
              {t('profileChangeEmailHint')}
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

        <section className="profile-section">
          <div className="profile-section-header">
            <Download size={13} strokeWidth={2} />
            <span>{t('profileDataExportSectionTitle')}</span>
          </div>
          <div className="profile-form">
            <div className="auth-notice">
              {t('profileDataExportHint')}
            </div>
            <button className="btn-full" onClick={handleExportData} disabled={exportingData}>
              {exportingData ? '...' : t('profileDataExportAction')}
            </button>
          </div>
        </section>

        {/* Danger zone */}
        <section className="profile-section profile-section--danger">
          <div className="profile-section-header">
            <TriangleAlert size={13} strokeWidth={2} />
            <span>{t('dangerZone')}</span>
          </div>
          <div className="profile-form profile-danger-body">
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
          <div className="profile-form profile-legal-links">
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

