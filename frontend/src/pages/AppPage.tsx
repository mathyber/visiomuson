import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_TAB_ID, getAppTabs } from './app/tabs.js';
import AppTabNav from '../components/AppTabNav.js';
import Loader from '../components/Loader.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';
import { api, type ServerRenderAccess } from '../api/client.js';

const TAB_PARAM = 'tab';

export default function AppPage() {
  const { t } = useT();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [serverRenderAccess, setServerRenderAccess] = useState<ServerRenderAccess>('disabled');
  const isRestrictedUnverifiedUser = user?.emailVerified === false && user.role !== 'admin';
  const canUseServerRender = serverRenderAccess === 'enabled' || (serverRenderAccess === 'admin' && user?.role === 'admin');
  const tabs = useMemo(() => getAppTabs().filter((tab) => {
    if (isRestrictedUnverifiedUser) return tab.id === 'profile';
    if (tab.id === 'renders') return canUseServerRender;
    return true;
  }), [canUseServerRender, isRestrictedUnverifiedUser]);

  const rawTab = searchParams.get(TAB_PARAM) ?? DEFAULT_TAB_ID;
  const activeTab = tabs.find(t => t.id === rawTab) ?? tabs[0];

  useEffect(() => {
    if (!tabs.some((tab) => tab.id === rawTab)) {
      setSearchParams({ [TAB_PARAM]: tabs[0]?.id ?? DEFAULT_TAB_ID }, { replace: true });
    }
  }, [rawTab, setSearchParams, tabs]);

  useEffect(() => {
    api.config.get()
      .then((cfg) => setServerRenderAccess(cfg.serverRenderAccess))
      .catch(() => setServerRenderAccess('disabled'));
  }, []);

  const handleSelect = (id: string) => {
    setSearchParams({ [TAB_PARAM]: id }, { replace: true });
  };

  const Content = activeTab.component;

  return (
    <div className="app-page">
      <AppTabNav tabs={tabs} activeId={activeTab.id} onSelect={handleSelect} />
      <div className="app-tab-content">
        <Suspense fallback={<div className="dashboard-empty"><Loader label={t('loading')} /></div>}>
          <Content />
        </Suspense>
      </div>
    </div>
  );
}
