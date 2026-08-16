import { useEffect, useState } from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { api, type StorageUsage } from '../api/client.js';
import { useAuth } from '../auth/AuthContext.js';
import { useT, type TranslationKey } from '../i18n/index.js';
import { useToast } from './Toast.js';
import TopBar from './TopBar.js';
import AuthModal from './AuthModal.js';
import { TopBarSlotProvider } from './TopBarSlotContext.js';
import { RenderStatusProvider } from './RenderStatusContext.js';
import { AiGenerationStatusProvider } from './AiGenerationStatusContext.js';
import { SITE_VERSION } from '../config/siteMeta.js';
import { formatBytes } from '../utils/formatBytes.js';

const SITE_ORIGIN = 'https://visiomuson.com';
const SITE_TITLE = 'Visiomuson';

const ROUTE_TITLE_KEYS: Record<string, TranslationKey> = {
  '/guide': 'userGuide',
  '/privacy': 'legalPrivacyPolicy',
  '/terms': 'legalTermsOfService',
  '/cookies': 'legalCookiePolicy',
  '/data-rights': 'legalDataRights',
  '/security': 'legalSecurity',
  '/copyright': 'legalCopyright',
};

export default function RootLayout() {
  const { t } = useT();
  const { showToast } = useToast();
  const { refreshUser, user } = useAuth();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authResetToken, setAuthResetToken] = useState<string | null>(null);
  const [authInitialTab, setAuthInitialTab] = useState<'login' | 'register'>('login');
  const [authOnSuccess, setAuthOnSuccess] = useState<(() => void) | null>(null);
  const [storageUsage, setStorageUsage] = useState<StorageUsage | null>(null);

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

  useEffect(() => {
    if (!user) {
      setStorageUsage(null);
      return;
    }
    let mounted = true;
    const loadStorageUsage = async () => {
      try {
        const usage = await api.storage.me();
        if (!mounted) return;
        setStorageUsage(usage);
      } catch {
        if (!mounted) return;
        setStorageUsage(null);
      }
    };
    void loadStorageUsage();
    const timer = setInterval(() => { void loadStorageUsage(); }, 20_000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [user?.id]);

  const openAuthModal = (tab: 'login' | 'register' = 'login', onSuccess?: () => void) => {
    setAuthInitialTab(tab);
    setAuthOnSuccess(() => onSuccess ?? null);
    setShowAuthModal(true);
  };
  const hideTopBar = location.pathname === '/';

  useEffect(() => {
    document.documentElement.classList.toggle('landing-scroll', hideTopBar);
    return () => document.documentElement.classList.remove('landing-scroll');
  }, [hideTopBar]);

  useEffect(() => {
    const titleKey = ROUTE_TITLE_KEYS[location.pathname];
    document.title = titleKey ? `${t(titleKey)} - ${SITE_TITLE}` : `${SITE_TITLE} - Free Online Audio Visualizer`;

    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = `${SITE_ORIGIN}${location.pathname}`;
  }, [location.pathname, t]);

  const showStorageWarning = Boolean(
    user &&
    storageUsage &&
    (storageUsage.nearLimit || storageUsage.exceeded),
  );

  return (
    <RenderStatusProvider>
    <AiGenerationStatusProvider>
    <TopBarSlotProvider openAuthModal={openAuthModal}>
      <div id="root-layout">
        {!hideTopBar && (
          <TopBar
            onAuthRequest={() => openAuthModal('login')}
          />
        )}
        {!hideTopBar && showStorageWarning && storageUsage && (
          <div className={`topbar-storage-warning ${storageUsage.exceeded ? 'topbar-storage-warning--danger' : ''}`}>
            <span>
              {storageUsage.exceeded ? t('storageTopbarExceeded') : t('storageTopbarNearLimit')}
            </span>
            <strong>
              {storageUsage.usagePercent}% · {formatBytes(storageUsage.totalBytes)} / {formatBytes(storageUsage.maxStorageBytesPerUser)}
            </strong>
          </div>
        )}
        <Outlet />
        <span className="site-version-badge" aria-label={`Site version ${SITE_VERSION}`}>
          {SITE_VERSION}
        </span>
      </div>
      {showAuthModal && (
        <AuthModal
          onClose={() => { setShowAuthModal(false); setAuthResetToken(null); setAuthOnSuccess(null); }}
          onSuccess={() => authOnSuccess?.()}
          resetToken={authResetToken ?? undefined}
          onToast={showToast}
          initialTab={authInitialTab}
        />
      )}
    </TopBarSlotProvider>
    </AiGenerationStatusProvider>
    </RenderStatusProvider>
  );
}
