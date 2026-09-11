import { ProcessorModule } from '../types.js';
import type { ParamSchema, L10n } from '../../effects/definitions.js';
import { OpacityProcessor } from './OpacityProcessor.js';
import { BlurProcessor } from './BlurProcessor.js';
import { ColorGradeProcessor } from './ColorGradeProcessor.js';
import { GlitchProcessor } from './GlitchProcessor.js';
import { VhsProcessor } from './VhsProcessor.js';
import { VignetteProcessor } from './VignetteProcessor.js';
import { ChromaticAberrationProcessor } from './ChromaticAberrationProcessor.js';
import { PixelateProcessor } from './PixelateProcessor.js';
import { CrtProcessor } from './CrtProcessor.js';
import { PosterizeProcessor } from './PosterizeProcessor.js';
import { HalftoneProcessor } from './HalftoneProcessor.js';
import { EchoTrailProcessor } from './EchoTrailProcessor.js';
import { FilmGrainProcessor } from './FilmGrainProcessor.js';
import { KaleidoscopeProcessor } from './KaleidoscopeProcessor.js';
import { NeonEdgeProcessor } from './NeonEdgeProcessor.js';
import { DuotoneProcessor } from './DuotoneProcessor.js';
import { ZoomBlastProcessor } from './ZoomBlastProcessor.js';
import { StrobeProcessor } from './StrobeProcessor.js';
import { ShakeProcessor } from './ShakeProcessor.js';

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
  /** True for a built-in whose `process()` actually reads `params.palette` (see that processor's
   * own file) — gates whether `ModuleChainList.tsx`/`ProjectModuleChainList.tsx`'s `StepBody`
   * shows `ProcessorPaletteSection`'s "use this step's own palette" toggle at all. Not part of
   * `params`/`ParamSchema` itself, same reasoning as `aiCustom`'s font section not being a schema
   * field — it's a property of the implementation, not a tunable value. */
  usesPalette?: boolean;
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
  opacity: {
    label: { en: 'Opacity', ru: 'Непрозрачность' },
    params: {
      opacity: {
        type: 'number',
        label: { en: 'Opacity', ru: 'Непрозрачность' },
        default: 1,
        min: 0,
        max: 1,
        step: 0.05,
      },
    },
    ctor: OpacityProcessor,
    usesPalette: false,
  },
  blur: {
    label: { en: 'Blur', ru: 'Размытие' },
    params: {
      blurPx: {
        type: 'number',
        label: { en: 'Blur', ru: 'Размытие' },
        default: 0,
        min: 0,
        max: 64,
        step: 0.5,
      },
    },
    ctor: BlurProcessor,
    usesPalette: false,
  },
  colorGrade: {
    label: { en: 'Color Grade', ru: 'Цветокоррекция' },
    params: {
      brightness: {
        type: 'number',
        label: { en: 'Brightness', ru: 'Яркость' },
        default: 1,
        min: 0,
        max: 3,
        step: 0.05,
      },
      contrast: {
        type: 'number',
        label: { en: 'Contrast', ru: 'Контраст' },
        default: 1,
        min: 0,
        max: 3,
        step: 0.05,
      },
      saturation: {
        type: 'number',
        label: { en: 'Saturation', ru: 'Насыщенность' },
        default: 1,
        min: 0,
        max: 3,
        step: 0.05,
      },
      hueRotateDeg: {
        type: 'number',
        label: { en: 'Hue Rotate', ru: 'Поворот тона' },
        default: 0,
        min: -180,
        max: 180,
        step: 1,
      },
      grayscale: {
        type: 'number',
        label: { en: 'Grayscale', ru: 'Ч/Б' },
        default: 0,
        min: 0,
        max: 1,
        step: 0.01,
      },
      sepia: {
        type: 'number',
        label: { en: 'Sepia', ru: 'Сепия' },
        default: 0,
        min: 0,
        max: 1,
        step: 0.01,
      },
      invert: {
        type: 'number',
        label: { en: 'Invert', ru: 'Инверсия' },
        default: 0,
        min: 0,
        max: 1,
        step: 0.01,
      },
    },
    ctor: ColorGradeProcessor,
    usesPalette: false,
  },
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
    usesPalette: true,
  },
  vhs: {
    label: { en: 'VHS', ru: 'VHS' },
    params: intensityParam(0.5),
    ctor: VhsProcessor,
    usesPalette: false,
  },
  vignette: {
    label: { en: 'Vignette', ru: 'Виньетка' },
    params: intensityParam(0.6),
    ctor: VignetteProcessor,
    usesPalette: false,
  },
  chromaticAberration: {
    label: { en: 'Chromatic Aberration', ru: 'Хроматическая аберрация' },
    params: intensityParam(0.4),
    ctor: ChromaticAberrationProcessor,
    usesPalette: false,
  },
  pixelate: {
    label: { en: 'Pixelate', ru: 'Пикселизация' },
    params: intensityParam(0.5),
    ctor: PixelateProcessor,
    usesPalette: false,
  },
  crt: {
    label: { en: 'CRT', ru: 'Кинескоп' },
    params: intensityParam(0.5),
    ctor: CrtProcessor,
    usesPalette: false,
  },
  posterize: {
    label: { en: 'Posterize', ru: 'Постеризация' },
    params: {
      levels: {
        type: 'number',
        label: { en: 'Levels', ru: 'Уровни' },
        default: 4,
        min: 2,
        max: 16,
        step: 1,
      },
    },
    ctor: PosterizeProcessor,
    usesPalette: false,
  },
  halftone: {
    label: { en: 'Halftone', ru: 'Растр' },
    params: {
      intensity: {
        type: 'number',
        label: { en: 'Intensity', ru: 'Интенсивность' },
        default: 0.6,
        min: 0,
        max: 1,
        step: 0.05,
      },
      cells: {
        type: 'number',
        label: { en: 'Density', ru: 'Плотность' },
        default: 48,
        min: 8,
        max: 160,
        step: 1,
      },
      bgOpacity: {
        type: 'number',
        label: { en: 'Background opacity', ru: 'Непрозрачность фона' },
        default: 0,
        min: 0,
        max: 1,
        step: 0.05,
      },
    },
    ctor: HalftoneProcessor,
    usesPalette: false,
  },
  echoTrail: {
    label: { en: 'Echo Trail', ru: 'Эхо-след' },
    params: intensityParam(0.5),
    ctor: EchoTrailProcessor,
    usesPalette: false,
  },
  filmGrain: {
    label: { en: 'Film Grain', ru: 'Кинопленка' },
    params: intensityParam(0.5),
    ctor: FilmGrainProcessor,
    usesPalette: false,
  },
  kaleidoscope: {
    label: { en: 'Kaleidoscope', ru: 'Калейдоскоп' },
    params: {
      segments: {
        type: 'number',
        label: { en: 'Segments', ru: 'Сегменты' },
        default: 6,
        min: 2,
        max: 24,
        step: 1,
      },
      spinSpeed: {
        type: 'number',
        label: { en: 'Spin Speed', ru: 'Скорость вращения' },
        default: 6,
        min: -60,
        max: 60,
        step: 1,
      },
    },
    ctor: KaleidoscopeProcessor,
    usesPalette: false,
  },
  neonEdge: {
    label: { en: 'Neon Edge', ru: 'Неоновый контур' },
    params: {
      ...intensityParam(0.6),
      bgOpacity: {
        type: 'number',
        label: { en: 'Background opacity', ru: 'Непрозрачность фона' },
        default: 0,
        min: 0,
        max: 1,
        step: 0.05,
      },
    },
    ctor: NeonEdgeProcessor,
    usesPalette: true,
  },
  duotone: {
    label: { en: 'Duotone', ru: 'Дуотон' },
    params: {
      shadowColor: {
        type: 'color',
        label: { en: 'Shadow Color', ru: 'Цвет теней' },
        default: '#1a0b2e',
      },
      highlightColor: {
        type: 'color',
        label: { en: 'Highlight Color', ru: 'Цвет светов' },
        default: '#ffd166',
      },
      ...intensityParam(0.75),
    },
    ctor: DuotoneProcessor,
    usesPalette: false,
  },
  zoomBlast: {
    label: { en: 'Zoom Blast', ru: 'Зум-удар' },
    params: intensityParam(0.6),
    ctor: ZoomBlastProcessor,
    usesPalette: false,
  },
  strobe: {
    label: { en: 'Strobe', ru: 'Стробоскоп' },
    params: {
      color: {
        type: 'color',
        label: { en: 'Flash Color', ru: 'Цвет вспышки' },
        default: '#ffffff',
      },
      ...intensityParam(0.7),
    },
    ctor: StrobeProcessor,
    usesPalette: false,
  },
  shake: {
    label: { en: 'Shake', ru: 'Тряска' },
    params: {
      strength: {
        type: 'number',
        label: { en: 'Strength', ru: 'Сила' },
        default: 2.4,
        min: 0,
        max: 6,
        step: 0.1,
      },
    },
    ctor: ShakeProcessor,
    usesPalette: false,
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
