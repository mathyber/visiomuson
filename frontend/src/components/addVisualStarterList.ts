import { effectVisualKey, spectrumVisualKey, threeDVisualKey, type AddVisualKey } from './addVisualKey.js';

/**
 * Cold-start content for the picker's "Favorites" tab — shown only until the user has either
 * favorited something or used the picker enough to build up a "recently used" list (see
 * recentEffects.ts). Hand-picked, not admin-editable through any UI.
 */
export const STARTER_VISUAL_KEYS: AddVisualKey[] = [
  spectrumVisualKey('BarsSpectrum'),
  effectVisualKey('neongrid'),
  effectVisualKey('laserbeams'),
  effectVisualKey('randomshapes'),
  effectVisualKey('colorsmoke'),
  effectVisualKey('lightning'),
  effectVisualKey('starfield'),
  effectVisualKey('pulsehalo'),
  effectVisualKey('heartpulse'),
  effectVisualKey('paletteblink'),
  effectVisualKey('gridtunnel'),
  effectVisualKey('glitch'),
  threeDVisualKey('orbitgrid'),
  spectrumVisualKey('bars'),
  spectrumVisualKey('circular'),
  effectVisualKey('beatgradientmirror'),
];
