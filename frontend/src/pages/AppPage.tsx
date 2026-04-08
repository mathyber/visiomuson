import { Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { APP_TABS, DEFAULT_TAB_ID } from './app/tabs.js';
import AppTabNav from '../components/AppTabNav.js';
import Loader from '../components/Loader.js';
import { useT } from '../i18n/index.js';

const TAB_PARAM = 'tab';

export default function AppPage() {
  const { t } = useT();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get(TAB_PARAM) ?? DEFAULT_TAB_ID;
  const activeTab = APP_TABS.find(t => t.id === rawTab) ?? APP_TABS[0];

  const handleSelect = (id: string) => {
    setSearchParams({ [TAB_PARAM]: id }, { replace: true });
  };

  const Content = activeTab.component;

  return (
    <div className="app-page">
      <AppTabNav tabs={APP_TABS} activeId={activeTab.id} onSelect={handleSelect} />
      <div className="app-tab-content">
        <Suspense fallback={<div className="dashboard-empty"><Loader label={t('loading')} /></div>}>
          <Content />
        </Suspense>
      </div>
    </div>
  );
}
