import { useSearchParams } from 'react-router-dom';
import { Keyboard } from 'lucide-react';
import AppTabNav from '../components/AppTabNav.js';
import TabContentBlock from '../components/TabContentBlock.js';
import { HOTKEY_SECTIONS } from '../hotkeys.js';
import { useT } from '../i18n/index.js';
import type { TabDef } from './app/tabs.js';

const TAB_PARAM = 'tab';
const DEFAULT_TAB_ID = 'hotkeys';

function GuideHotkeysTab() {
  const { lang } = useT();

  return (
    <TabContentBlock label="hotkeysTitle">
      <div className="guide-hotkeys-list">
        {HOTKEY_SECTIONS[lang].map((section) => (
          <section key={section.title} className="guide-hotkeys-section">
            <h2 className="guide-hotkeys-section-title">{section.title}</h2>
            <div className="guide-hotkeys-rows">
              {section.rows.map(([key, description]) => (
                <div key={key} className="guide-hotkeys-row">
                  <kbd className="guide-hotkeys-key">{key}</kbd>
                  <span className="guide-hotkeys-desc">{description}</span>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </TabContentBlock>
  );
}

const GUIDE_TABS: readonly TabDef[] = [
  { id: DEFAULT_TAB_ID, labelKey: 'hotkeysTitle', icon: Keyboard, component: GuideHotkeysTab },
];

export default function GuidePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get(TAB_PARAM) ?? DEFAULT_TAB_ID;
  const activeTab = GUIDE_TABS.find((tab) => tab.id === rawTab) ?? GUIDE_TABS[0];
  const Content = activeTab.component;

  const handleSelect = (id: string) => {
    setSearchParams({ [TAB_PARAM]: id }, { replace: true });
  };

  return (
    <div className="app-page">
      <AppTabNav tabs={GUIDE_TABS} activeId={activeTab.id} onSelect={handleSelect} />
      <div className="app-tab-content">
        <Content />
      </div>
    </div>
  );
}
