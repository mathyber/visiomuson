import { useT } from '../i18n/index.js';
import type { TabDef } from '../pages/app/tabs.js';

interface Props {
  tabs: readonly TabDef[];
  activeId: string;
  onSelect: (id: string) => void;
}

export default function AppTabNav({ tabs, activeId, onSelect }: Props) {
  const { t } = useT();

  return (
    <nav className="app-tab-nav" aria-label="Sections">
      {tabs.map(tab => {
        const Icon = tab.icon;
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            className={`app-tab-nav-item${isActive ? ' app-tab-nav-item--active' : ''}`}
            onClick={() => onSelect(tab.id)}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="app-tab-nav-item-icon" aria-hidden>
              <Icon size={15} strokeWidth={1.7} />
            </span>
            <span className="app-tab-nav-item-label">{t(tab.labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}
