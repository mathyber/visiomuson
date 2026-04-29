import { useSearchParams } from 'react-router-dom';
import { Film, Settings, Users, HardDrive, Archive, Layers } from 'lucide-react';
import AppTabNav from '../components/AppTabNav.js';
import AdminUsersTab from './app/AdminUsersTab.js';
import AdminRendersTab from './app/AdminRendersTab.js';
import AdminRenderPolicyTab from './app/AdminRenderPolicyTab.js';
import AdminStoragePolicyTab from './app/AdminStoragePolicyTab.js';
import AdminBackupTab from './app/AdminBackupTab.js';
import AdminLayerTemplatesTab from './app/AdminLayerTemplatesTab.js';
import type { TabDef } from './app/tabs.js';

const TAB_PARAM = 'tab';
const DEFAULT_TAB_ID = 'users';

const ADMIN_PAGE_TABS: readonly TabDef[] = [
  { id: 'users', labelKey: 'adminPageUsersTab', icon: Users, component: AdminUsersTab },
  { id: 'renders', labelKey: 'adminPageRendersTab', icon: Film, component: AdminRendersTab },
  { id: 'layer-templates', labelKey: 'adminPageLayerTemplatesTab', icon: Layers, component: AdminLayerTemplatesTab },
  { id: 'render-policy', labelKey: 'adminPageRenderPolicyTab', icon: Settings, component: AdminRenderPolicyTab },
  { id: 'storage-policy', labelKey: 'adminPageStoragePolicyTab', icon: HardDrive, component: AdminStoragePolicyTab },
  { id: 'backup', labelKey: 'adminPageBackupTab', icon: Archive, component: AdminBackupTab },
];

export default function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get(TAB_PARAM) ?? DEFAULT_TAB_ID;
  const activeTab = ADMIN_PAGE_TABS.find(t => t.id === rawTab) ?? ADMIN_PAGE_TABS[0];

  const handleSelect = (id: string) => {
    setSearchParams({ [TAB_PARAM]: id }, { replace: true });
  };

  const Content = activeTab.component;

  return (
    <div className="app-page">
      <AppTabNav tabs={ADMIN_PAGE_TABS} activeId={activeTab.id} onSelect={handleSelect} />
      <div className="app-tab-content">
        <Content />
      </div>
    </div>
  );
}
