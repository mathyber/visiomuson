import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext.js';
import { useT } from '../i18n/index.js';
import { api } from '../api/client.js';
import Modal from './Modal.js';

type View = 'login' | 'register' | 'forgot';

interface Props {
  onClose: () => void;
  resetToken?: string;
  onToast?: (msg: string) => void;
  initialTab?: Extract<View, 'login' | 'register'>;
}

export default function AuthModal({ onClose, resetToken, onToast, initialTab = 'login' }: Props) {
  const { login, register } = useAuth();
  const { lang, t } = useT();
  const legalLinksLabel = lang === 'ru' ? 'Еще документы:' : 'More legal docs:';

  const [view, setView] = useState<View>(initialTab);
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

  const switchView = (next: View) => {
    setView(next);
    setError('');
    setRegisterDone(false);
    setForgotDone(false);
    setAgreedToPolicy(false);
  };

  if (resetToken) {
    const handleReset = async (e: FormEvent) => {
      e.preventDefault();
      if (newPassword !== confirmPassword) {
        setError(t('passwordMismatch'));
        return;
      }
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
          {error && <div className="auth-error">{error}</div>}
          <button className="btn-full" type="submit" disabled={submitting}>
            {submitting ? '...' : t('resetPassword')}
          </button>
        </form>
      </Modal>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (view === 'register' && password !== confirmPassword) {
      setError(t('passwordMismatch'));
      return;
    }
    if (view === 'register' && !agreedToPolicy) {
      setError(t('mustAgreeToPolicy'));
      return;
    }

    setSubmitting(true);
    try {
      if (view === 'login') {
        await login(email, password);
        onClose();
      } else if (view === 'register') {
        await register(email, password);
        api.auth.sendVerification().catch(() => {});
        setRegisterDone(true);
      } else {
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
      // no-op
    }
  };

  const title = view === 'register'
    ? t('register')
    : view === 'forgot'
      ? t('forgotPasswordTitle')
      : t('login');

  return (
    <Modal title={title} onClose={onClose}>
      {registerDone && (
        <div className="auth-form">
          <div className="auth-notice">{t('verifyEmailNotice')}</div>
          {!resendDone ? (
            <button className="btn-full" onClick={handleResend}>
              {t('resendVerification')}
            </button>
          ) : (
            <div className="auth-notice">{t('verificationSent')}</div>
          )}
          <button className="btn-full" onClick={onClose}>OK</button>
        </div>
      )}

      {forgotDone && (
        <div className="auth-form">
          <div className="auth-notice">{t('resetLinkSent')}</div>
          <button className="btn-full" onClick={() => switchView('login')}>
            {t('login')}
          </button>
        </div>
      )}

      {!registerDone && !forgotDone && (
        <form className="auth-form" onSubmit={handleSubmit}>
          {view === 'forgot' && <p className="auth-notice">{t('forgotPasswordDesc')}</p>}

          <label className="auth-field-label">{t('email')}</label>
          <input
            className="auth-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
          />

          {view !== 'forgot' && (
            <>
              <label className="auth-field-label">{t('password')}</label>
              <input
                className="auth-input"
                type="password"
                autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </>
          )}

          {view === 'register' && (
            <>
              <label className="auth-field-label">{t('confirmPassword')}</label>
              <input
                className="auth-input"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
              />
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
                    Terms of Service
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

          <button className="btn-full" type="submit" disabled={submitting}>
            {submitting ? '...' : (
              view === 'login' ? t('login') :
              view === 'register' ? t('register') :
              t('sendResetLink')
            )}
          </button>

          {view === 'login' && (
            <div className="auth-switch-row">
              <button type="button" className="auth-link" onClick={() => switchView('forgot')}>
                {t('forgotPassword')}
              </button>
              <button type="button" className="auth-link" onClick={() => switchView('register')}>
                {t('register')}
              </button>
            </div>
          )}

          {view === 'register' && (
            <div className="auth-switch-row auth-switch-row--single">
              <button type="button" className="auth-link" onClick={() => switchView('login')}>
                {t('login')}
              </button>
            </div>
          )}

          {view === 'forgot' && (
            <div className="auth-switch-row auth-switch-row--single">
              <button type="button" className="auth-link" onClick={() => switchView('login')}>
                {t('login')}
              </button>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
