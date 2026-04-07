import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext.js';
import { useT } from '../i18n/index.js';
import { api } from '../api/client.js';
import Modal from './Modal.js';

type Tab = 'login' | 'register' | 'forgot';

interface Props {
  onClose: () => void;
  /** When present, the modal opens in "reset password" mode using this token. */
  resetToken?: string;
  /** Called with a toast message after a successful action that closes the modal. */
  onToast?: (msg: string) => void;
  /** Preferred tab when opening modal in regular auth mode. */
  initialTab?: Extract<Tab, 'login' | 'register'>;
}

export default function AuthModal({ onClose, resetToken, onToast, initialTab = 'login' }: Props) {
  const { login, register } = useAuth();
  const { lang, t } = useT();
  const legalLinksLabel = lang === 'ru' ? 'Ещё документы:' : 'More legal docs:';

  const [tab, setTab] = useState<Tab>(initialTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [agreedToPolicy, setAgreedToPolicy] = useState(false);
  const [registerDone, setRegisterDone] = useState(false);
  const [forgotDone, setForgotDone] = useState(false);
  const [resendDone, setResendDone] = useState(false);

  // ── Reset password flow (token from URL) ────────────────────────────────
  if (resetToken) {
    const handleReset = async (e: FormEvent) => {
      e.preventDefault();
      if (newPassword !== confirmPassword) { setError(t('passwordMismatch')); return; }
      setSubmitting(true);
      setError('');
      try {
        await api.auth.resetPassword(resetToken, newPassword);
        onToast?.(t('passwordResetSuccess'));
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : t('authError'));
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <Modal title={t('resetPasswordTitle')} onClose={onClose}>
        <form className="auth-form" onSubmit={handleReset}>
          <label className="auth-field-label">{t('newPassword')}</label>
          <input className="auth-input" type="password" autoComplete="new-password" required
            value={newPassword} onChange={e => setNewPassword(e.target.value)} />
          <label className="auth-field-label">{t('confirmPassword')}</label>
          <input className="auth-input" type="password" autoComplete="new-password" required
            value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
          {error && <div className="auth-error">{error}</div>}
          <button className="btn-full" type="submit" disabled={submitting} style={{ marginTop: '4px' }}>
            {submitting ? '…' : t('resetPassword')}
          </button>
        </form>
      </Modal>
    );
  }

  // ── Normal auth flow ─────────────────────────────────────────────────────
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (tab === 'register' && password !== confirmPassword) {
      setError(t('passwordMismatch'));
      return;
    }
    if (tab === 'register' && !agreedToPolicy) {
      setError(t('mustAgreeToPolicy'));
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        await login(email, password);
        onClose();
      } else if (tab === 'register') {
        await register(email, password);
        // Send verification email right away (best-effort)
        api.auth.sendVerification().catch(() => {});
        setRegisterDone(true);
      } else {
        // forgot password
        await api.auth.forgotPassword(email);
        setForgotDone(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('authError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    try {
      await api.auth.sendVerification();
      setResendDone(true);
    } catch {
      // ignore
    }
  };

  const switchTab = (next: Tab) => { setTab(next); setError(''); setRegisterDone(false); setForgotDone(false); setAgreedToPolicy(false); };

  return (
    <Modal onClose={onClose}>
      {tab !== 'forgot' && (
        <div className="auth-tabs">
          <button className={`auth-tab${tab === 'login' ? ' active' : ''}`} onClick={() => switchTab('login')}>
            {t('login')}
          </button>
          <button className={`auth-tab${tab === 'register' ? ' active' : ''}`} onClick={() => switchTab('register')}>
            {t('register')}
          </button>
        </div>
      )}

      {tab === 'forgot' && (
        <div className="auth-tabs">
          <button className="auth-tab active">{t('forgotPasswordTitle')}</button>
        </div>
      )}

      {/* ── Post-register: verify email notice ── */}
      {registerDone && (
        <div className="auth-form">
          <div className="auth-notice">{t('verifyEmailNotice')}</div>
          {!resendDone
            ? <button className="btn-full" style={{ marginTop: '8px' }} onClick={handleResend}>
                {t('resendVerification')}
              </button>
            : <div className="auth-notice" style={{ marginTop: '8px' }}>{t('verificationSent')}</div>
          }
          <button className="btn-full" style={{ marginTop: '8px' }} onClick={onClose}>
            OK
          </button>
        </div>
      )}

      {/* ── Post-forgot: check email notice ── */}
      {forgotDone && (
        <div className="auth-form">
          <div className="auth-notice">{t('resetLinkSent')}</div>
          <button className="btn-full" style={{ marginTop: '8px' }} onClick={() => switchTab('login')}>
            {t('login')}
          </button>
        </div>
      )}

      {/* ── Main form ── */}
      {!registerDone && !forgotDone && (
        <form className="auth-form" onSubmit={handleSubmit}>
          {tab !== 'forgot' && (
            <>
              <label className="auth-field-label">{t('email')}</label>
              <input className="auth-input" type="email" autoComplete="email" required
                value={email} onChange={e => setEmail(e.target.value)} />
            </>
          )}

          {tab === 'forgot' && (
            <>
              <p className="auth-notice" style={{ marginBottom: '8px' }}>{t('forgotPasswordDesc')}</p>
              <label className="auth-field-label">{t('email')}</label>
              <input className="auth-input" type="email" autoComplete="email" required
                value={email} onChange={e => setEmail(e.target.value)} />
            </>
          )}

          {tab !== 'forgot' && (
            <>
              <label className="auth-field-label">{t('password')}</label>
              <input className="auth-input" type="password"
                autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                required value={password} onChange={e => setPassword(e.target.value)} />
            </>
          )}

          {tab === 'register' && (
            <>
              <label className="auth-field-label">{t('confirmPassword')}</label>
              <input className="auth-input" type="password" autoComplete="new-password" required
                value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} />
              <label className="auth-policy-row">
                <input
                  type="checkbox"
                  className="auth-policy-checkbox"
                  checked={agreedToPolicy}
                  onChange={e => setAgreedToPolicy(e.target.checked)}
                />
                <span>
                  {t('agreeToPolicy')}{' '}
                  <a href="/terms" target="_blank" rel="noopener noreferrer" className="auth-policy-link">
                    {lang === 'ru' ? 'Terms of Service' : 'Terms of Service'}
                  </a>{' '}&{' '}
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="auth-policy-link">
                    {t('privacyPolicy')}
                  </a>
                </span>
              </label>
              <div className="auth-legal-links">
                <span>{legalLinksLabel}</span>
                <a href="/cookies" target="_blank" rel="noopener noreferrer" className="auth-policy-link">Cookies</a>
                <a href="/data-rights" target="_blank" rel="noopener noreferrer" className="auth-policy-link">
                  {lang === 'ru' ? 'Права данных' : 'Data Rights'}
                </a>
                <a href="/security" target="_blank" rel="noopener noreferrer" className="auth-policy-link">Security</a>
                <a href="/copyright" target="_blank" rel="noopener noreferrer" className="auth-policy-link">
                  {lang === 'ru' ? 'Авторские права' : 'Copyright'}
                </a>
              </div>
            </>
          )}

          {error && <div className="auth-error">{error}</div>}

          <button className="btn-full" type="submit" disabled={submitting} style={{ marginTop: '4px' }}>
            {submitting ? '…' : (
              tab === 'login' ? t('login') :
              tab === 'register' ? t('register') :
              t('sendResetLink')
            )}
          </button>

          {tab === 'login' && (
            <button type="button" className="auth-link" onClick={() => switchTab('forgot')}>
              {t('forgotPassword')}
            </button>
          )}

          {tab === 'forgot' && (
            <button type="button" className="auth-link" onClick={() => switchTab('login')}>
              ← {t('login')}
            </button>
          )}
        </form>
      )}
    </Modal>
  );
}
