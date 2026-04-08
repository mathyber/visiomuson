import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { FolderOpen, User, Film } from 'lucide-react';
import type { TranslationKey } from '../../i18n/index.js';

const ProjectsTab = lazy(() => import('./ProjectsTab.js'));
const ProfileTab = lazy(() => import('./ProfileTab.js'));
const RendersTab = lazy(() => import('./RendersTab.js'));

export interface TabDef {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
  readonly component: ComponentType | LazyExoticComponent<ComponentType>;
}

// To add a new tab: append an entry here — nothing else needs changing.
export const APP_TABS: readonly TabDef[] = [
  { id: 'projects', labelKey: 'myProjects', icon: FolderOpen, component: ProjectsTab },
  { id: 'renders',  labelKey: 'tabRenders', icon: Film,       component: RendersTab  },
  { id: 'profile',  labelKey: 'tabProfile',  icon: User,       component: ProfileTab  },
];

export const DEFAULT_TAB_ID = APP_TABS[0].id;
