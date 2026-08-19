import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { FolderOpen, User, Headphones, Wand2, Sparkles, Clapperboard } from 'lucide-react';
import type { TranslationKey } from '../../i18n/index.js';

const ProjectsTab = lazy(() => import('./ProjectsTab.js'));
const MyAudioTab = lazy(() => import('./MyAudioTab.js'));
const HighlightsTab = lazy(() => import('./HighlightsTab.js'));
const BatchPipelineTab = lazy(() => import('./BatchPipelineTab.js'));
const AiStoryTab = lazy(() => import('./AiStoryTab.js'));
const ProfileTab = lazy(() => import('./ProfileTab.js'));

export interface TabDef {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
  readonly component: ComponentType | LazyExoticComponent<ComponentType>;
}

/** Hidden from `getAppTabs()` unless the viewing user has `batchPipelineEnabled` — see AppPage.tsx. */
export const BATCH_PIPELINE_TAB_ID = 'batch-pipeline';
/** Hidden from `getAppTabs()` unless the viewing user has `aiEffectsEnabled` — reuses that same
 * flag rather than a dedicated one, since this feature's per-scene effect generation calls the
 * same gated /api/ai-effects/generate endpoint anyway. See AppPage.tsx. */
export const AI_STORY_TAB_ID = 'ai-story';

const BASE_TABS: readonly TabDef[] = [
  { id: 'projects', labelKey: 'myProjects', icon: FolderOpen, component: ProjectsTab },
  { id: 'my-audio', labelKey: 'tabMyAudio', icon: Headphones, component: MyAudioTab },
  { id: 'highlights', labelKey: 'tabHighlights', icon: Wand2, component: HighlightsTab },
  { id: BATCH_PIPELINE_TAB_ID, labelKey: 'tabBatchPipeline', icon: Sparkles, component: BatchPipelineTab },
  { id: AI_STORY_TAB_ID, labelKey: 'tabAiStory', icon: Clapperboard, component: AiStoryTab },
  { id: 'profile', labelKey: 'tabProfile', icon: User, component: ProfileTab },
];

export function getAppTabs(): readonly TabDef[] {
  return BASE_TABS;
}

export const DEFAULT_TAB_ID = BASE_TABS[0].id;
