import type { GlobalAiEffect, Layer, SavedAiEffect } from '../api/client.js';
import type { ShapeKind } from '@shared/renderUtils.js';
import { DEFAULT_TEXT_FRAME } from '@shared/renderUtils.js';
import { getShapeParamDefaults } from '@shared/shapeSchema.js';
import { getTextParamDefaults } from '@shared/textSchema.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import { DEFAULT_SPECTRUM_STYLE, getSpectrumStyleCommonDefaults, type SpectrumStyle } from '@shared/spectrum/registry.js';
import { getEffectDefaultPalettePatch, getEffectSpectrumCommonDefaults, resolvePaletteSpec, type EffectName, type PaletteSpec } from '@shared/effects/registry.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import { aiSourceUsesSpectrum } from '@shared/effects/aiSandbox/hostAudioBridge.js';
import { DEFAULT_THREE_D_EFFECT, getThreeDEffectDefaults, type ThreeDEffectName } from '../visualizer/threeDEffects/registry.js';
import { makeGeneratorModule } from '@shared/modules/resolveGeneratorType.js';
import { CUSTOM_CODE_MARKER_KEY, CUSTOM_CODE_STARTER, CUSTOM_CODE_STARTER_SCHEMA } from '../components/layersSidebar/customCode.js';

export type LayerKind = 'effect' | 'spectrum' | 'image' | 'text' | 'shape' | 'subtitles' | '3d';

/** Centered bottom band sized for ~2 lines at the subtitles default font size/line-height (ref height 1080). */
const SUBTITLE_FONT_SIZE = 48;
const SUBTITLE_LINE_HEIGHT = 1.25;
const SUBTITLE_FRAME_W = 0.8;
const SUBTITLE_FRAME_H = (2 * SUBTITLE_FONT_SIZE * SUBTITLE_LINE_HEIGHT) / 1080;
const SUBTITLE_FRAME_BOTTOM_MARGIN = 0.05;
export const DEFAULT_SUBTITLE_FRAME = {
  x: (1 - SUBTITLE_FRAME_W) / 2,
  y: 1 - SUBTITLE_FRAME_H - SUBTITLE_FRAME_BOTTOM_MARGIN,
  w: SUBTITLE_FRAME_W,
  h: SUBTITLE_FRAME_H,
};

/** Defaults for image clip mask — aligned with new shape layers (geometry in 1080p units). */
export function defaultImageClipMaskPatch(imageClipShapeKind: ShapeKind): Pick<Layer,
  'imageClipMaskEnabled' | 'imageClipShapeKind' | 'imageClipGeometry' | 'imageClipStyle' | 'imageClipRepeat' | 'imageClipPanX' | 'imageClipPanY'
> {
  return {
    imageClipMaskEnabled: true,
    imageClipShapeKind,
    imageClipPanX: 0,
    imageClipPanY: 0,
    imageClipGeometry: {
      width: 200,
      height: 200,
      cornerRadius: 0,
      sides: 5,
      lineCap: 'round',
    },
    imageClipStyle: {
      renderMode: 'fill+stroke',
      fillColor: '#ffffff',
      fillOpacity: 0.18,
      strokeColor: '#ffffff',
      strokeOpacity: 1,
      strokeWidth: 4,
    },
    imageClipRepeat: {
      distributionMode: 'single',
      repeatCount: 1,
      layout: 'grid',
      gapX: 12,
      gapY: 12,
      radialRadius: 25,
      radialStartAngle: 0,
      jitter: 0,
      autoFitToCanvas: false,
      seed: 1,
    },
  };
}

/** New-project default layer's spectrum style — "Spectrum" ('bars'), not the shared fallback style used for legacy layers missing `spectrumStyle`. */
const NEW_PROJECT_DEFAULT_SPECTRUM_STYLE: SpectrumStyle = 'bars';

export function createDefaultSpectrumLayer(id = 'default'): Layer {
  return {
    id,
    modules: [makeGeneratorModule('spectrum')],
    spectrumStyle: NEW_PROJECT_DEFAULT_SPECTRUM_STYLE,
    spectrumCommon: getSpectrumStyleCommonDefaults(NEW_PROJECT_DEFAULT_SPECTRUM_STYLE),
    palette: 'neon',
    blendMode: 'source-over',
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
  };
}

/** True when `layers` is exactly the untouched single default layer a fresh/blank project starts with. */
export function isUntouchedDefaultLayerSet(layers: Layer[]): boolean {
  if (layers.length !== 1) return false;
  const [layer] = layers;
  return JSON.stringify(layer) === JSON.stringify(createDefaultSpectrumLayer(layer.id));
}

export function createLayerByType(type: LayerKind, variant?: EffectName | SpectrumStyle | ThreeDEffectName): Layer {
  const base = { id: crypto.randomUUID(), transform: { ...DEFAULT_TRANSFORM }, visible: true };
  if (type === 'spectrum') {
    const style = (variant as SpectrumStyle) ?? DEFAULT_SPECTRUM_STYLE;
    return {
      ...base,
      modules: [makeGeneratorModule('spectrum')],
      blendMode: 'source-over',
      spectrumStyle: style,
      spectrumCommon: getSpectrumStyleCommonDefaults(style),
      palette: 'neon',
    };
  }
  if (type === 'shape') {
    return {
      ...base,
      modules: [makeGeneratorModule('shape')],
      blendMode: 'source-over',
      shapeKind: 'rect',
      shapeParams: {
        ...getShapeParamDefaults(),
        width: 200,
        height: 200,
      },
    };
  }
  if (type === 'image') {
    return {
      ...base,
      modules: [makeGeneratorModule('image')],
      blendMode: 'source-over',
      imageParams: { fit: 'contain' },
      pulse: false,
      pulseIntensity: 0.3,
    };
  }
  if (type === 'text') {
    return {
      ...base,
      modules: [makeGeneratorModule('text')],
      blendMode: 'source-over',
      text: 'Text',
      textParams: { ...getTextParamDefaults() },
      textFrame: { ...DEFAULT_TEXT_FRAME },
      pulse: false,
      pulseIntensity: 0.3,
    };
  }
  if (type === '3d') {
    const threeDEffect = (variant as ThreeDEffectName) ?? DEFAULT_THREE_D_EFFECT;
    return {
      ...base,
      modules: [makeGeneratorModule('3d')],
      blendMode: 'source-over',
      threeDEffect,
      threeDParams: getThreeDEffectDefaults(threeDEffect),
      palette: 'neon',
    };
  }
  if (type === 'subtitles') {
    return {
      ...base,
      modules: [makeGeneratorModule('subtitles')],
      blendMode: 'source-over',
      cues: [],
      subtitleSource: 'manual',
      karaokeEnabled: false,
      karaokeHighlightColor: '#ffd23f',
      textParams: {
        ...getTextParamDefaults(),
        fontSize: SUBTITLE_FONT_SIZE,
        textStrokeEnabled: true,
        textStrokeColor: '#000000',
        textStrokeOpacity: 1,
        textStrokeWidth: 4,
      },
      textFrame: { ...DEFAULT_SUBTITLE_FRAME },
      pulse: false,
      pulseIntensity: 0.3,
    };
  }
  const effect = (variant as EffectName) ?? 'waveform';
  return {
    ...base,
    modules: [makeGeneratorModule('effect')],
    blendMode: 'source-over',
    effect,
    ...getEffectDefaultPalettePatch(effect),
  };
}

/** effectParams (+ tuned param values, baked as the schema's defaults at save time — see
 * AiEffectPromptSection.tsx's bakeParamSchema) for a layer instantiated from the personal AI
 * effects library (CLAUDE.md). Shared between creating a brand new layer and converting an
 * existing effect/spectrum/3d layer into one, via the two functions below. */
function savedAiEffectParams(effect: SavedAiEffect): Record<string, unknown> {
  const paramValues = Object.fromEntries(Object.entries(effect.paramSchema).map(([key, def]) => [key, def.default]));
  return {
    aiSource: effect.code,
    aiPrompt: effect.prompt,
    aiParamSchema: effect.paramSchema,
    aiSavedEffectId: effect.id,
    aiSavedEffectName: effect.name,
    ...paramValues,
  };
}

export function createSavedAiEffectLayer(effect: SavedAiEffect): Layer {
  return {
    id: crypto.randomUUID(),
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
    modules: [makeGeneratorModule('effect')],
    blendMode: 'source-over',
    effect: 'aicustom',
    ...resolvePaletteSpec(effect.defaultPalette),
    effectSpectrumCommon: aiSourceUsesSpectrum(effect.code) ? getEffectSpectrumCommonDefaults('aicustom') : undefined,
    effectParams: savedAiEffectParams(effect),
  };
}

/** Patch for converting an EXISTING effect/spectrum/3d layer in place into a saved AI effect —
 * used by EffectLayerPanel/SpectrumLayerPanel/ThreeDLayerPanel's "change effect" modal. Always
 * carries this effect's own palette fields (like getEffectDefaultPalettePatch) — the caller decides
 * whether to actually apply them, based on whether the layer was still on its previous default (see
 * EffectLayerPanel.tsx's onSelectSavedEffect). */
export function savedAiEffectLayerPatch(effect: SavedAiEffect): Partial<Layer> {
  return {
    modules: [makeGeneratorModule('effect')],
    effect: 'aicustom',
    ...resolvePaletteSpec(effect.defaultPalette),
    effectSpectrumCommon: aiSourceUsesSpectrum(effect.code) ? getEffectSpectrumCommonDefaults('aicustom') : undefined,
    effectParams: savedAiEffectParams(effect),
  };
}

/** Same as savedAiEffectParams, but for an admin-curated GlobalAiEffect (CLAUDE.md) — no `prompt`
 * to carry (end users never see one was involved) and marked via `aiGlobalEffectId` instead of
 * `aiSavedEffectId`/`aiSavedEffectName`, so AiEffectLayerPanel/layerPresentation.tsx can tell the
 * two apart (a global effect's display name is its own, with no "AI effect" branding at all). */
function globalAiEffectParams(effect: GlobalAiEffect): Record<string, unknown> {
  const paramValues = Object.fromEntries(Object.entries(effect.paramSchema).map(([key, def]) => [key, def.default]));
  return {
    aiSource: effect.code,
    aiParamSchema: effect.paramSchema,
    aiGlobalEffectId: effect.id,
    aiGlobalEffectName: effect.name,
    ...paramValues,
  };
}

/** Quick Create (see CLAUDE.md-adjacent quickCreate/ dir): a layer built directly from a raw
 * generate/refine response rather than from the personal/global effect library — there's no saved
 * effect id yet, just `code`+`paramSchema` plus values the user already supplied up front (cover
 * image, artist/track name). `aiQuickCreate: true` is the only marker distinguishing this from an
 * ordinary hand-authored 'aicustom' layer (see quickCreate/QuickEffectSections.tsx's check). */
export function createQuickAiEffectLayer(
  id: string,
  code: string,
  prompt: string,
  paramSchema: ParamSchema,
  paramOverrides: Record<string, unknown>,
  palette?: PaletteSpec,
  hadImage = false,
): Layer {
  const paramValues = Object.fromEntries(Object.entries(paramSchema).map(([key, def]) => [key, def.default]));
  return {
    id,
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
    modules: [makeGeneratorModule('effect')],
    blendMode: 'source-over',
    effect: 'aicustom',
    ...resolvePaletteSpec(palette),
    effectSpectrumCommon: aiSourceUsesSpectrum(code) ? getEffectSpectrumCommonDefaults('aicustom') : undefined,
    effectParams: {
      aiSource: code,
      aiPrompt: prompt,
      aiParamSchema: paramSchema,
      aiQuickCreate: true,
      aiPromptHadImage: hadImage,
      ...paramValues,
      ...paramOverrides,
    },
  };
}

export function createGlobalAiEffectLayer(effect: GlobalAiEffect): Layer {
  return {
    id: crypto.randomUUID(),
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
    modules: [makeGeneratorModule('effect')],
    blendMode: 'source-over',
    effect: 'aicustom',
    ...resolvePaletteSpec(effect.defaultPalette),
    effectSpectrumCommon: aiSourceUsesSpectrum(effect.code) ? getEffectSpectrumCommonDefaults('aicustom') : undefined,
    effectParams: globalAiEffectParams(effect),
  };
}

/** Patch for converting an EXISTING effect/spectrum/3d layer in place into an admin-curated
 * global AI effect — used by EffectLayerPanel/SpectrumLayerPanel/ThreeDLayerPanel's "change
 * effect" modal. Always carries this effect's own palette fields — see savedAiEffectLayerPatch's
 * doc comment. */
export function globalAiEffectLayerPatch(effect: GlobalAiEffect): Partial<Layer> {
  return {
    modules: [makeGeneratorModule('effect')],
    effect: 'aicustom',
    ...resolvePaletteSpec(effect.defaultPalette),
    effectSpectrumCommon: aiSourceUsesSpectrum(effect.code) ? getEffectSpectrumCommonDefaults('aicustom') : undefined,
    effectParams: globalAiEffectParams(effect),
  };
}

/**
 * Admin-only "own code" layer (customCode.ts): an ordinary `'aicustom'` effect layer whose source
 * is hand-written in the editor instead of generated — `aiManualCode` is the only marker, so
 * rendering/export/thumbnails need no branch of their own. Seeded with the starter effect so a
 * fresh layer draws something before the first Apply.
 */
export function createCustomCodeEffectLayer(): Layer {
  return {
    id: crypto.randomUUID(),
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
    modules: [makeGeneratorModule('effect')],
    blendMode: 'source-over',
    effect: 'aicustom',
    ...getEffectDefaultPalettePatch('aicustom'),
    effectParams: {
      [CUSTOM_CODE_MARKER_KEY]: true,
      aiSource: CUSTOM_CODE_STARTER,
      aiParamSchema: CUSTOM_CODE_STARTER_SCHEMA,
      ...Object.fromEntries(Object.entries(CUSTOM_CODE_STARTER_SCHEMA).map(([key, def]) => [key, def.default])),
    },
  };
}
