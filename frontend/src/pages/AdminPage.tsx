import { useSearchParams } from 'react-router-dom';
import { Users, HardDrive, Archive, Layers, RadioTower, Type, Clapperboard, Bug, Sparkles, Wand2, ScrollText, Megaphone } from 'lucide-react';
import AppTabNav from '../components/AppTabNav.js';
import AdminUsersTab from './app/AdminUsersTab.js';
import AdminAnnouncementsTab from './app/AdminAnnouncementsTab.js';
import AdminStoragePolicyTab from './app/AdminStoragePolicyTab.js';
import AdminAiEffectsTab from './app/AdminAiEffectsTab.js';
import AdminBackupTab from './app/AdminBackupTab.js';
import AdminLayerTemplatesTab from './app/AdminLayerTemplatesTab.js';
import AdminDemoProjectsTab from './app/AdminDemoProjectsTab.js';
import AdminCrossingPresetsTab from './app/AdminCrossingPresetsTab.js';
import AdminFontsTab from './app/AdminFontsTab.js';
import AdminClientErrorsTab from './app/AdminClientErrorsTab.js';
import AdminAiEffectGenerationsTab from './app/AdminAiEffectGenerationsTab.js';
import AdminGlobalAiEffectsTab from './app/AdminGlobalAiEffectsTab.js';
import AdminGlobalAiProcessorsTab from './app/AdminGlobalAiProcessorsTab.js';
import type { TabDef } from './app/tabs.js';

const TAB_PARAM = 'tab';
const DEFAULT_TAB_ID = 'users';

const ADMIN_PAGE_TABS: readonly TabDef[] = [
  { id: 'users', labelKey: 'adminPageUsersTab', icon: Users, component: AdminUsersTab },
  { id: 'announcements', labelKey: 'adminPageAnnouncementsTab', icon: Megaphone, component: AdminAnnouncementsTab },
  { id: 'layer-templates', labelKey: 'adminPageLayerTemplatesTab', icon: Layers, component: AdminLayerTemplatesTab },
  { id: 'demo-projects', labelKey: 'adminPageDemoProjectsTab', icon: Clapperboard, component: AdminDemoProjectsTab },
  { id: 'fonts', labelKey: 'adminPageFontsTab', icon: Type, component: AdminFontsTab },
  { id: 'crossing-presets', labelKey: 'adminPageCrossingPresetsTab', icon: RadioTower, component: AdminCrossingPresetsTab },
  { id: 'storage-policy', labelKey: 'adminPageStoragePolicyTab', icon: HardDrive, component: AdminStoragePolicyTab },
  { id: 'ai-effects', labelKey: 'adminPageAiEffectsTab', icon: Sparkles, component: AdminAiEffectsTab },
  { id: 'global-ai-effects', labelKey: 'adminPageGlobalAiEffectsTab', icon: Wand2, component: AdminGlobalAiEffectsTab },
  { id: 'global-ai-processors', labelKey: 'adminPageGlobalAiProcessorsTab', icon: Wand2, component: AdminGlobalAiProcessorsTab },
  { id: 'ai-effect-generations', labelKey: 'adminPageAiEffectGenerationsTab', icon: ScrollText, component: AdminAiEffectGenerationsTab },
  { id: 'client-errors', labelKey: 'adminPageClientErrorsTab', icon: Bug, component: AdminClientErrorsTab },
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
