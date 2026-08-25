import type { ModuleDefinition } from './types.js';
import { EFFECT_REGISTRY } from '../effects/registry.js';
import { SPECTRUM_REGISTRY } from '../spectrum/registry.js';
import { WarpProcessor } from './processors/WarpProcessor.js';
import { BlurProcessor } from './processors/BlurProcessor.js';
import { ColorGradeProcessor } from './processors/ColorGradeProcessor.js';
import { LayerMotionProcessor } from './processors/LayerMotionProcessor.js';
import { PulseProcessor } from './processors/PulseProcessor.js';
import { CropProcessor } from './processors/CropProcessor.js';

/**
 * Federates every module-shaped registry that can live in `shared/` (no `three` dependency) under
 * one `ModuleDefinition` lookup, keyed `${kind}:${originalName}` — the same composite-key
 * convention `AddVisualLayerModal`/`VisualPickerModal` already use for their `effect:<name>` /
 * `3d:<name>` picker items, extended here rather than inventing a new scheme. Namespacing by kind
 * also sidesteps any accidental name collision between e.g. an effect and a spectrum style.
 *
 * Nothing consumes this yet — `VisualizerEngine.ts`/`OfflineRenderWorker.ts` dispatch via
 * `resolveGeneratorType()` (which type of generator) but still reach into the original
 * `EFFECT_REGISTRY`/`SPECTRUM_REGISTRY` lookups directly, not through this federated one.
 * This exists to prove the federated shape holds against the real, existing registries before
 * migration phases 3+ (image/text/shape/subtitles generators) add entries of their own, and before
 * a future phase switches actual rendering over to a single registry-driven dispatch.
 *
 * 3D (`kind: 'scene'`) is deliberately NOT federated here — `threeDEffects/` depends on `three`,
 * which `shared/` never loads (see CLAUDE.md). It's merged in on top of this at the frontend-only
 * layer instead (`../moduleRegistry.ts`).
 *
 * Spectrum's `baseStyle`/`paramsDefaults`/`hiddenParams` preset indirection (`../spectrum/registry.ts`)
 * is NOT yet re-expressed as this type's `variants` field — that generalization is deferred until
 * something actually dispatches spectrum styles through this registry (not before phase 7), so it's
 * designed against a real consumer instead of speculatively now.
 */
export const SHARED_MODULE_REGISTRY: Record<string, ModuleDefinition> = {};

for (const [name, def] of Object.entries(EFFECT_REGISTRY)) {
  SHARED_MODULE_REGISTRY[`effect:${name}`] = {
    kind: 'draw',
    ctor: def.ctor,
    icon: def.icon,
    label: def.label,
    slot: 'generator',
    params: def.params ?? {},
  };
}

for (const [name, def] of Object.entries(SPECTRUM_REGISTRY)) {
  SHARED_MODULE_REGISTRY[`spectrum:${name}`] = {
    kind: 'draw',
    ctor: def.ctor,
    icon: def.icon,
    label: def.label,
    slot: 'generator',
    params: def.params ?? {},
  };
}

const processorEntry = (
  ctor: new () => WarpProcessor | BlurProcessor | ColorGradeProcessor | LayerMotionProcessor | PulseProcessor | CropProcessor,
  icon: string,
  label: { en: string; ru: string },
): ModuleDefinition => ({
  kind: 'processor',
  ctor,
  icon,
  label,
  slot: 'processor',
  params: {},
});

SHARED_MODULE_REGISTRY['processor:warp'] = processorEntry(WarpProcessor, 'grid', { en: 'Warp', ru: 'Деформация' });
SHARED_MODULE_REGISTRY['processor:blur'] = processorEntry(BlurProcessor, 'droplets', { en: 'Blur', ru: 'Размытие' });
SHARED_MODULE_REGISTRY['processor:colorGrade'] = processorEntry(ColorGradeProcessor, 'palette', { en: 'Color Grade', ru: 'Цветокоррекция' });
SHARED_MODULE_REGISTRY['processor:layerMotion'] = processorEntry(LayerMotionProcessor, 'move', { en: 'Motion', ru: 'Движение' });
SHARED_MODULE_REGISTRY['processor:pulse'] = processorEntry(PulseProcessor, 'activity', { en: 'Pulse', ru: 'Пульсация' });
SHARED_MODULE_REGISTRY['processor:crop'] = processorEntry(CropProcessor, 'crop', { en: 'Crop', ru: 'Обрезка' });
