import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { FolderOpen, User, Headphones, Wand2, Sparkles, Clapperboard, Sparkle, SlidersHorizontal } from 'lucide-react';
import type { TranslationKey } from '../../i18n/index.js';

const ProjectsTab = lazy(() => import('./ProjectsTab.js'));
const QuickCreateTab = lazy(() => import('./QuickCreateTab.js'));
const MyAudioTab = lazy(() => import('./MyAudioTab.js'));
const HighlightsTab = lazy(() => import('./HighlightsTab.js'));
const BatchPipelineTab = lazy(() => import('./BatchPipelineTab.js'));
const AiStoryTab = lazy(() => import('./AiStoryTab.js'));
const MyAiEffectsTab = lazy(() => import('./MyAiEffectsTab.js'));
const MyAiProcessorsTab = lazy(() => import('./MyAiProcessorsTab.js'));
const ProfileTab = lazy(() => import('./ProfileTab.js'));

export interface TabDef {
  readonly id: string;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
  readonly component: ComponentType | LazyExoticComponent<ComponentType>;
}

/** One-shot single-AI-effect-layer project builder (quickCreate/) — generally available, not
 * gated behind `batchPipelineEnabled` (graduated out of experimental 2026-08-26). Its own
 * generation calls (POST /api/ai-effects/generate) still separately require `aiEffectsEnabled`,
 * checked inside QuickCreateTab itself. */
export const QUICK_CREATE_TAB_ID = 'quick-create';
/** Hidden from `getAppTabs()` unless the viewing user has `batchPipelineEnabled` — see AppPage.tsx.
 * That flag is admin-labeled "Experimental features" (adminUsersBatchPipelineAccess in i18n) since
 * it now gates more than just this one tab — the field name itself stayed as-is to avoid a DB
 * migration for a rename. */
export const BATCH_PIPELINE_TAB_ID = 'batch-pipeline';
/** Experimental, currently shelved — see the ai_story_experiment_shelved memory. Gated behind the
 * same `batchPipelineEnabled` ("Experimental features") flag as BATCH_PIPELINE_TAB_ID rather than
 * its own dedicated flag, deliberately: this is parked, not actively supported. Note this does NOT
 * by itself grant the AI generation calls this tab makes — those still separately require
 * `aiEffectsEnabled` server-side (POST /api/ai-story/generate and /api/ai-effects/generate), so a
 * tester needs both flags granted to actually use it end-to-end, not just this one. See AppPage.tsx. */
export const AI_STORY_TAB_ID = 'ai-story';
/** Personal AI-effects library management — gated on `aiEffectsEnabled` (same flag that gates
 * generating them in the first place), not `batchPipelineEnabled` — see AppPage.tsx. */
export const MY_AI_EFFECTS_TAB_ID = 'my-ai-effects';
/** Personal AI-processor ('aiCustom' chain step) library management — same `aiEffectsEnabled`
 * gate as MY_AI_EFFECTS_TAB_ID: this is the same "AI effects account capability" extended to the
 * processor step's library, not the separate `batchPipelineEnabled` gate that hides the 'aiCustom'
 * chain step itself in the editor UI. */
export const MY_AI_PROCESSORS_TAB_ID = 'my-ai-processors';

const BASE_TABS: readonly TabDef[] = [
  { id: 'projects', labelKey: 'myProjects', icon: FolderOpen, component: ProjectsTab },
  { id: QUICK_CREATE_TAB_ID, labelKey: 'tabQuickCreate', icon: Sparkles, component: QuickCreateTab },
  { id: 'my-audio', labelKey: 'tabMyAudio', icon: Headphones, component: MyAudioTab },
  { id: 'highlights', labelKey: 'tabHighlights', icon: Wand2, component: HighlightsTab },
  { id: BATCH_PIPELINE_TAB_ID, labelKey: 'tabBatchPipeline', icon: Sparkles, component: BatchPipelineTab },
  { id: AI_STORY_TAB_ID, labelKey: 'tabAiStory', icon: Clapperboard, component: AiStoryTab },
  { id: MY_AI_EFFECTS_TAB_ID, labelKey: 'tabMyAiEffects', icon: Sparkle, component: MyAiEffectsTab },
  { id: MY_AI_PROCESSORS_TAB_ID, labelKey: 'tabMyAiProcessors', icon: SlidersHorizontal, component: MyAiProcessorsTab },
  { id: 'profile', labelKey: 'tabProfile', icon: User, component: ProfileTab },
];

export function getAppTabs(): readonly TabDef[] {
  return BASE_TABS;
}

export const DEFAULT_TAB_ID = BASE_TABS[0].id;
