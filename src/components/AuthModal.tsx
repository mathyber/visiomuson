import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext.js';
import { useT } from '../i18n/index.js';

type Tab = 'login' | 'register';

interface Props {
  onClose: () => void;
}

export default function AuthModal({ onClose }: Props) {
  const { login, register } = useAuth();
  const { t } = useT();

  const [tab, setTab] = useState<Tab>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (tab === 'register' && password !== confirmPassword) {
      setError(t('passwordMismatch'));
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'login') {
        await login(email, password);
      } else {
        await register(email, password);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('authError'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) onClose();
  };

  return (
    <div className="auth-modal-overlay" onClick={handleOverlayClick}>
      <div className="auth-modal">
        <button className="auth-modal-close" onClick={onClose} title="Close">×</button>

        <div className="auth-tabs">
          <button
            className={`auth-tab${tab === 'login' ? ' active' : ''}`}
            onClick={() => { setTab('login'); setError(''); }}
          >
            {t('login')}
          </button>
          <button
            className={`auth-tab${tab === 'register' ? ' active' : ''}`}
            onClick={() => { setTab('register'); setError(''); }}
          >
            {t('register')}
          </button>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label className="auth-field-label">{t('email')}</label>
          <input
            className="auth-input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
          />

          <label className="auth-field-label">{t('password')}</label>
          <input
            className="auth-input"
            type="password"
            autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
            required
            value={password}
            onChange={e => setPassword(e.target.value)}
          />

          {tab === 'register' && (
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
            </>
          )}

          {error && <div className="auth-error">{error}</div>}

          <button
            className="btn-full"
            type="submit"
            disabled={submitting}
            style={{ marginTop: '4px' }}
          >
            {submitting ? '…' : (tab === 'login' ? t('login') : t('register'))}
          </button>
        </form>
      </div>
    </div>
  );
}
