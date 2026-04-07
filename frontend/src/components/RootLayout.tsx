import { useEffect, useState } from 'react';
import { Outlet, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useT } from '../i18n/index.js';
import { useToast } from './Toast.js';
import TopBar from './TopBar.js';
import AuthModal from './AuthModal.js';
import { TopBarSlotProvider } from './TopBarSlotContext.js';
import { RenderStatusProvider } from './RenderStatusContext.js';

export default function RootLayout() {
  const { t } = useT();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authResetToken, setAuthResetToken] = useState<string | null>(null);

  useEffect(() => {
    const verifyToken = searchParams.get('verifyToken');
    const resetToken = searchParams.get('resetToken');

    if (verifyToken) {
      setSearchParams(p => { p.delete('verifyToken'); return p; }, { replace: true });
      api.auth.verifyEmail(verifyToken)
        .then(() => showToast(t('emailVerifiedSuccess'), 'success'))
        .catch(() => showToast(t('emailVerifyFailed')));
    }

    if (resetToken) {
      setSearchParams(p => { p.delete('resetToken'); return p; }, { replace: true });
      setAuthResetToken(resetToken);
      setShowAuthModal(true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAuthModal = () => setShowAuthModal(true);

  return (
    <RenderStatusProvider>
    <TopBarSlotProvider openAuthModal={openAuthModal}>
      <div id="root-layout">
        <TopBar onAuthRequest={openAuthModal} />
        <Outlet />
      </div>
      {showAuthModal && (
        <AuthModal
          onClose={() => { setShowAuthModal(false); setAuthResetToken(null); }}
          resetToken={authResetToken ?? undefined}
          onToast={showToast}
        />
      )}
    </TopBarSlotProvider>
    </RenderStatusProvider>
  );
}
