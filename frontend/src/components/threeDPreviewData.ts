import type { ThreeDEffectName } from '@shared/threeD/registry.js';
import type { Bias } from './Sidebar.js';

export type ThreeDEffectPreviewData = Record<ThreeDEffectName, { label: { en: string; ru: string }; icon: string; audioBias: Bias }>;
