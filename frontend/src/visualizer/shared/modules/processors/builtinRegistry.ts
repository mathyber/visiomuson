import { ProcessorModule } from '../types.js';
import type { ParamSchema, L10n } from '../../effects/definitions.js';
import { GlitchProcessor } from './GlitchProcessor.js';
import { VhsProcessor } from './VhsProcessor.js';
import { VignetteProcessor } from './VignetteProcessor.js';

/** One entry in the built-in plugin-processor library — hand-written, compiled-in implementations,
 * as opposed to the LLM-generated `kind: 'aiCustom'` plugin instances (see
 * `PluginProcessorInstance`'s doc comment in `../types.js`). Mirrors `ModuleDefinition`'s
 * `kind: 'processor'` shape (label/params/ctor) without importing that wider discriminated union —
 * this registry only ever holds processors, no draw/scene entries. No `icon` field: unlike
 * `EffectDefinition`/`ThreeDEffectDefinition`, this stays a plain string-or-nothing concern for the
 * *frontend* UI layer to map (`ModuleChainList.tsx`'s own `BUILTIN_PROCESSOR_ICONS`, real Lucide
 * components) — `shared/` itself stays framework-agnostic, same reasoning as `icon: string` on the
 * other definitions rather than a component reference baked in here. */
export interface BuiltinProcessorDefinition {
  label: L10n;
  params: ParamSchema;
  ctor: new () => ProcessorModule;
}

/** Identity function whose only job is inferring literal key types (`const T extends
 * Record<string, ...>`) — same `reg()` idiom as `threeDEffects/registry.ts`'s `THREE_D_REGISTRY`. */
function reg<T extends Record<string, BuiltinProcessorDefinition>>(map: T): T {
  return map;
}

function intensityParam(defaultValue: number): ParamSchema {
  return {
    intensity: {
      type: 'number',
      label: { en: 'Intensity', ru: 'Интенсивность' },
      default: defaultValue,
      min: 0,
      max: 1,
      step: 0.05,
    },
  };
}

/**
 * The actual built-in library — adding a new one is one new `ProcessorModule` file (mirror
 * `GlitchProcessor.ts`'s shape) plus one entry here. Both engines' dispatch and the "Прочее…"
 * picker read from this registry generically; neither needs touching for a new addition.
 */
export const BUILTIN_PROCESSOR_REGISTRY = reg({
  glitch: {
    label: { en: 'Glitch', ru: 'Глитч' },
    params: {
      intensity: {
        type: 'number',
        label: { en: 'Intensity', ru: 'Интенсивность' },
        default: 0.41,
        min: 0,
        max: 1,
        step: 0.01,
      },
      bands: {
        type: 'number',
        label: { en: 'Bands', ru: 'Полосы' },
        default: 17,
        min: 1,
        max: 32,
        step: 1,
      },
    },
    ctor: GlitchProcessor,
  },
  vhs: {
    label: { en: 'VHS', ru: 'VHS' },
    params: intensityParam(0.5),
    ctor: VhsProcessor,
  },
  vignette: {
    label: { en: 'Vignette', ru: 'Виньетка' },
    params: intensityParam(0.6),
    ctor: VignetteProcessor,
  },
});

export type BuiltinProcessorKind = keyof typeof BUILTIN_PROCESSOR_REGISTRY;
export const builtinProcessorKinds = Object.keys(BUILTIN_PROCESSOR_REGISTRY) as BuiltinProcessorKind[];

export function isBuiltinProcessorKind(kind: string): kind is BuiltinProcessorKind {
  return kind in BUILTIN_PROCESSOR_REGISTRY;
}

export function getBuiltinProcessorDefaults(kind: BuiltinProcessorKind): Record<string, unknown> {
  const schema = BUILTIN_PROCESSOR_REGISTRY[kind].params;
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, def.default]));
}
