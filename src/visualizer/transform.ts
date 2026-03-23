export interface EffectTransform {
  rotation: number;  // degrees
  mirrorX: boolean;
  mirrorY: boolean;
  offsetX: number;   // -100..100 (% of half-width)
  offsetY: number;   // -100..100 (% of half-height)
  scale: number;     // 0.25..4
}

export const DEFAULT_TRANSFORM: EffectTransform = {
  rotation: 0,
  mirrorX: false,
  mirrorY: false,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
};
