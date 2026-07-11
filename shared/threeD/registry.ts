import type { Bias, L10n, ParamSchema } from '../effects/definitions.js';

/**
 * Single source of truth for "3D effect" layers (`layerType: '3d'`) — a WebGL/Three.js
 * counterpart to `shared/effects/registry.ts`, kept as its own small registry rather than
 * folded into EFFECT_REGISTRY because rendering goes through a different pipeline
 * (async three.js load + OffscreenCanvas, not a synchronous BaseEffect.draw()).
 *
 * Still a diagnostic prototype (see CLAUDE.md context) — one entry for now, used to test
 * whether WebGL layers are worth building out further.
 */
export interface ThreeDEffectDefinition {
  icon: string;
  label: L10n;
  audioBias: Bias;
  params: ParamSchema;
}

function reg<const T extends Record<string, ThreeDEffectDefinition>>(r: T): { [K in keyof T]: ThreeDEffectDefinition } {
  return r;
}

export const THREE_D_REGISTRY = reg({
  orbitgrid: {
    icon: '◈',
    label: { en: 'Orbit Grid (3D)', ru: 'Орбитальная сетка (3D)' },
    audioBias: { bassBoost: 1.2, trebleBoost: 0.8, speed: 1 },
    params: {
      count: {
        type: 'number',
        label: { en: 'Object count', ru: 'Кол-во объектов' },
        default: 50,
        min: 1,
        max: 500,
        step: 1,
        ui: 'slider',
      },
      geometry: {
        type: 'select',
        label: { en: 'Geometry', ru: 'Геометрия' },
        default: 'torus',
        options: [
          { value: 'box', label: { en: 'Box', ru: 'Куб' } },
          { value: 'torus', label: { en: 'Torus', ru: 'Тор' } },
          { value: 'sphere', label: { en: 'Sphere', ru: 'Сфера' } },
        ],
      },
    },
  },
});

export type ThreeDEffectName = keyof typeof THREE_D_REGISTRY;
export const threeDEffectNames = Object.keys(THREE_D_REGISTRY) as ThreeDEffectName[];
export const DEFAULT_THREE_D_EFFECT: ThreeDEffectName = 'orbitgrid';

export function getThreeDEffectSchema(name: ThreeDEffectName): ParamSchema {
  return THREE_D_REGISTRY[name].params;
}

export function getThreeDEffectDefaults(name: ThreeDEffectName): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(getThreeDEffectSchema(name)).map(([key, def]) => [key, def.default]),
  );
}
