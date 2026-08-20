import { effectVisualKey, spectrumVisualKey, threeDVisualKey, type AddVisualKey } from './addVisualKey.js';

/**
 * Cold-start content for the picker's "Favorites" tab — shown only until the user has either
 * favorited something or used the picker enough to build up a "recently used" list (see
 * recentEffects.ts). Hand-picked, not admin-editable through any UI: a small cross-section
 * across generator kinds/categories so a brand-new user sees variety, not one category's bias.
 */
export const STARTER_VISUAL_KEYS: AddVisualKey[] = [
  effectVisualKey('neongrid'),
  effectVisualKey('fireworks'),
  effectVisualKey('laserfan'),
  effectVisualKey('mandala'),
  effectVisualKey('starfield'),
  effectVisualKey('colorsmoke'),
  threeDVisualKey('orbitgrid'),
  spectrumVisualKey('bars'),
];
