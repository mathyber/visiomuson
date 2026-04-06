import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import { FolderOpen, User } from 'lucide-react';
import type { TranslationKey } from '../../i18n/index.js';
import ProjectsTab from './ProjectsTab.js';
import ProfileTab from './ProfileTab.js';

export interface TabDef {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
  readonly component: ComponentType;
}

// To add a new tab: append an entry here — nothing else needs changing.
export const APP_TABS: readonly TabDef[] = [
  { id: 'projects', labelKey: 'myProjects', icon: FolderOpen, component: ProjectsTab },
  { id: 'profile',  labelKey: 'tabProfile',  icon: User,       component: ProfileTab  },
];

export const DEFAULT_TAB_ID = APP_TABS[0].id;
