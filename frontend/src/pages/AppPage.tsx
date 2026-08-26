import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AI_STORY_TAB_ID, BATCH_PIPELINE_TAB_ID, DEFAULT_TAB_ID, MY_AI_EFFECTS_TAB_ID, MY_AI_PROCESSORS_TAB_ID, QUICK_CREATE_TAB_ID, getAppTabs } from './app/tabs.js';
import AppTabNav from '../components/AppTabNav.js';
import Loader from '../components/Loader.js';
import { useT } from '../i18n/index.js';
import { useAuth } from '../auth/AuthContext.js';

const TAB_PARAM = 'tab';

export default function AppPage() {
  const { t } = useT();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isRestrictedUnverifiedUser = user?.emailVerified === false && user.role !== 'admin';
  const tabs = (isRestrictedUnverifiedUser
    ? getAppTabs().filter((tab) => tab.id === 'profile')
    : getAppTabs()
  )
    .filter((tab) => tab.id !== BATCH_PIPELINE_TAB_ID || user?.batchPipelineEnabled === true)
    .filter((tab) => tab.id !== AI_STORY_TAB_ID || user?.batchPipelineEnabled === true)
    .filter((tab) => tab.id !== QUICK_CREATE_TAB_ID || user?.batchPipelineEnabled === true)
    .filter((tab) => tab.id !== MY_AI_EFFECTS_TAB_ID || user?.aiEffectsEnabled === true)
    .filter((tab) => tab.id !== MY_AI_PROCESSORS_TAB_ID || user?.aiEffectsEnabled === true);

  const rawTab = searchParams.get(TAB_PARAM) ?? DEFAULT_TAB_ID;
  const activeTab = tabs.find(t => t.id === rawTab) ?? tabs[0];

  useEffect(() => {
    if (isRestrictedUnverifiedUser && rawTab !== 'profile') {
      setSearchParams({ [TAB_PARAM]: 'profile' }, { replace: true });
    }
  }, [isRestrictedUnverifiedUser, rawTab, setSearchParams]);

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
