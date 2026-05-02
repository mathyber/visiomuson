import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { FolderOpen, User, Film, Headphones } from 'lucide-react';
import type { TranslationKey } from '../../i18n/index.js';

const ProjectsTab = lazy(() => import('./ProjectsTab.js'));
const MyAudioTab = lazy(() => import('./MyAudioTab.js'));
const ProfileTab = lazy(() => import('./ProfileTab.js'));
const RendersTab = lazy(() => import('./RendersTab.js'));

export interface TabDef {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
  readonly component: ComponentType | LazyExoticComponent<ComponentType>;
}

const BASE_TABS: readonly TabDef[] = [
  { id: 'projects', labelKey: 'myProjects', icon: FolderOpen, component: ProjectsTab },
  { id: 'my-audio', labelKey: 'tabMyAudio', icon: Headphones, component: MyAudioTab },
  { id: 'renders', labelKey: 'tabRenders', icon: Film, component: RendersTab },
  { id: 'profile', labelKey: 'tabProfile', icon: User, component: ProfileTab },
];

export function getAppTabs(): readonly TabDef[] {
  return BASE_TABS;
}

export const DEFAULT_TAB_ID = BASE_TABS[0].id;
