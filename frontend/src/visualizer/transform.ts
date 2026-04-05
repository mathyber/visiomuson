export interface EffectTransform {
  rotation: number;  // degrees
  mirrorX: boolean;
  mirrorY: boolean;
  offsetX: number;   // -100..100 (% of half-width)
  offsetY: number;   // -100..100 (% of half-height)
  scale: number;     // 0.25..4 (uniform)
  scaleX: number;    // 0.25..4 (non-uniform)
  scaleY: number;    // 0.25..4 (non-uniform)
}

export const DEFAULT_TRANSFORM: EffectTransform = {
  rotation: 0,
  mirrorX: false,
  mirrorY: false,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
};

export interface CropSettings {
  cropLeft: number;
  cropRight: number;
  cropTop: number;
  cropBottom: number;
}

export const CROP_DEFAULTS: CropSettings = {
  cropLeft: 0,
  cropRight: 0,
  cropTop: 0,
  cropBottom: 0,
};
