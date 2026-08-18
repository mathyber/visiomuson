import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { FolderOpen, User, Headphones, Wand2, Sparkles, Film } from 'lucide-react';
import type { TranslationKey } from '../../i18n/index.js';

const ProjectsTab = lazy(() => import('./ProjectsTab.js'));
const MyAudioTab = lazy(() => import('./MyAudioTab.js'));
const HighlightsTab = lazy(() => import('./HighlightsTab.js'));
const BatchPipelineTab = lazy(() => import('./BatchPipelineTab.js'));
const AiStorylineTab = lazy(() => import('./AiStorylineTab.js'));
const ProfileTab = lazy(() => import('./ProfileTab.js'));

export interface TabDef {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
  readonly component: ComponentType | LazyExoticComponent<ComponentType>;
}

/** Hidden from `getAppTabs()` unless the viewing user has `batchPipelineEnabled` — see AppPage.tsx. */
export const BATCH_PIPELINE_TAB_ID = 'batch-pipeline';

const BASE_TABS: readonly TabDef[] = [
  { id: 'projects', labelKey: 'myProjects', icon: FolderOpen, component: ProjectsTab },
  { id: 'my-audio', labelKey: 'tabMyAudio', icon: Headphones, component: MyAudioTab },
  { id: 'highlights', labelKey: 'tabHighlights', icon: Wand2, component: HighlightsTab },
  { id: BATCH_PIPELINE_TAB_ID, labelKey: 'tabBatchPipeline', icon: Sparkles, component: BatchPipelineTab },
  { id: 'ai-storyline', labelKey: 'tabAiStoryline', icon: Film, component: AiStorylineTab },
  { id: 'profile', labelKey: 'tabProfile', icon: User, component: ProfileTab },
];

export function getAppTabs(): readonly TabDef[] {
  return BASE_TABS;
}

export const DEFAULT_TAB_ID = BASE_TABS[0].id;
