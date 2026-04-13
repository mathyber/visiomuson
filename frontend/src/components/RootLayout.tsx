import { useEffect, useState } from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.js';
import { useT } from '../i18n/index.js';
import { useToast } from './Toast.js';
import TopBar from './TopBar.js';
import AuthModal from './AuthModal.js';
import { TopBarSlotProvider } from './TopBarSlotContext.js';
import { RenderStatusProvider } from './RenderStatusContext.js';
import { SITE_VERSION } from '../config/siteMeta.js';

export default function RootLayout() {
  const { t } = useT();
  const { showToast } = useToast();
  const { refreshUser } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authResetToken, setAuthResetToken] = useState<string | null>(null);
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register'>('login');

  useEffect(() => {
    const verifyToken = searchParams.get('verifyToken');
    const resetToken = searchParams.get('resetToken');
    const authTab = searchParams.get('auth');

    if (verifyToken) {
      setSearchParams(p => { p.delete('verifyToken'); return p; }, { replace: true });
      api.auth.verifyEmail(verifyToken)
        .then(async (result) => {
          await refreshUser().catch(() => {});
          showToast(t(result.action === 'email_changed' ? 'emailChangeConfirmed' : 'emailVerifiedSuccess'), 'success');
        })
        .catch(() => showToast(t('emailVerifyFailed')));
    }

    if (resetToken) {
      setSearchParams(p => { p.delete('resetToken'); return p; }, { replace: true });
      setAuthResetToken(resetToken);
      setShowAuthModal(true);
    }

    if (authTab === 'login' || authTab === 'register') {
      setSearchParams(p => { p.delete('auth'); return p; }, { replace: true });
      setAuthInitialTab(authTab);
      setShowAuthModal(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAuthModal = (tab: 'login' | 'register' = 'login') => {
    setAuthInitialTab(tab);
    setShowAuthModal(true);
  };
  const hideTopBar = location.pathname === '/';

  return (
    <RenderStatusProvider>
    <TopBarSlotProvider openAuthModal={openAuthModal}>
      <div id="root-layout">
        {!hideTopBar && <TopBar onAuthRequest={() => openAuthModal('login')} />}
        <Outlet />
        <span className="site-version-badge" aria-label={`Site version ${SITE_VERSION}`}>
          {SITE_VERSION}
        </span>
      </div>
      {showAuthModal && (
        <AuthModal
          onClose={() => { setShowAuthModal(false); setAuthResetToken(null); }}
          resetToken={authResetToken ?? undefined}
          onToast={showToast}
          initialTab={authInitialTab}
        />
      )}
    </TopBarSlotProvider>
    </RenderStatusProvider>
  );
}
