import { Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DEFAULT_TAB_ID, getAppTabs } from './app/tabs.js';
import AppTabNav from '../components/AppTabNav.js';
import Loader from '../components/Loader.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';

const TAB_PARAM = 'tab';

export default function AppPage() {
  const { t } = useT();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabs = getAppTabs(user?.role === 'admin');

  const rawTab = searchParams.get(TAB_PARAM) ?? DEFAULT_TAB_ID;
  const activeTab = tabs.find(t => t.id === rawTab) ?? tabs[0];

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
