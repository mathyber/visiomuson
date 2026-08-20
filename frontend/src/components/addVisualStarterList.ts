import { effectVisualKey, spectrumVisualKey, threeDVisualKey, type AddVisualKey } from './addVisualKey.js';

/**
 * Cold-start content for the picker's "Favorites" tab — shown only until the user has explicitly
 * starred something. Deliberately not based on recently-used effects: just having opened an
 * effect once doesn't mean the user wants it treated as a favorite. Hand-picked, not
 * admin-editable through any UI.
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
