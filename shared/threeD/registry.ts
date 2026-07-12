import type { Bias, L10n, ParamSchema } from '../effects/definitions.js';

/**
 * Single source of truth for "3D effect" layers (`layerType: '3d'`) — a WebGL/Three.js
 * counterpart to `shared/effects/registry.ts`, kept as its own small registry rather than
 * folded into EFFECT_REGISTRY because rendering goes through a different pipeline
 * (async three.js load + OffscreenCanvas, not a synchronous BaseEffect.draw()).
 *
 * `sceneKind` selects which scene builder in `frontend/src/visualizer/test3dLayer.ts` runs —
 * new 3D effects either reuse an existing scene kind with different params, or add a new one there.
 *
 * Still a diagnostic prototype (see CLAUDE.md context) — used to test whether WebGL layers
 * are worth building out further.
 */
export type Test3dSceneKind = 'grid' | 'tunnel';

export interface ThreeDEffectDefinition {
  icon: string;
  label: L10n;
  audioBias: Bias;
  sceneKind: Test3dSceneKind;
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
    sceneKind: 'grid',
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
  tunnel: {
    icon: '◎',
    label: { en: 'Frequency Tunnel (3D)', ru: 'Частотный тоннель (3D)' },
    audioBias: { bassBoost: 1.3, trebleBoost: 1.15, speed: 1.2 },
    sceneKind: 'tunnel',
    params: {
      ringCount: {
        type: 'number',
        label: { en: 'Ring count', ru: 'Кол-во колец' },
        default: 32,
        min: 8,
        max: 80,
        step: 1,
        ui: 'slider',
      },
      speed: {
        type: 'number',
        label: { en: 'Flight speed', ru: 'Скорость полёта' },
        default: 1,
        min: 0.1,
        max: 4,
        step: 0.1,
        ui: 'slider',
      },
      twist: {
        type: 'number',
        label: { en: 'Twist', ru: 'Закрутка' },
        default: 0.4,
        min: 0,
        max: 2,
        step: 0.05,
        ui: 'slider',
      },
      pulseAmount: {
        type: 'number',
        label: { en: 'Audio pulse', ru: 'Реакция на аудио' },
        default: 0.8,
        min: 0,
        max: 2,
        step: 0.05,
        ui: 'slider',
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

export function getThreeDSceneKind(name: ThreeDEffectName): Test3dSceneKind {
  return THREE_D_REGISTRY[name].sceneKind;
}
