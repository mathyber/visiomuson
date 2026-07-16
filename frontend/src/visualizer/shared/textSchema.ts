import type { ParamSchema } from './effects/definitions.js';

/**
 * `Layer.textParams` — shared by `layerType: 'text'` AND `layerType: 'subtitles'`, which is why
 * this migration (originally planned as two separate phases, text then subtitles) had to merge the
 * style-field half: `TextStyleControls.tsx` is explicitly one component rendered by both layer
 * types' editors, reading/writing the same field names — there was never a clean way to migrate
 * one without the other for these fields specifically.
 *
 * Unlike `shapeSchema.ts`, this schema is NOT rendered via `SchemaParamsPanel` — `TextStyleControls`
 * has real custom UI (a font picker with library/upload, compact bold/italic/underline/strikethrough
 * button rows, alignment buttons) that a generic vertical field-list would visibly regress. This
 * schema exists for the same reasons `EFFECT_REGISTRY`/`SPECTRUM_REGISTRY` params schemas are useful
 * beyond their own UI: `layerColorRemap.ts`'s generic color helpers, `getTextParamDefaults()` for
 * layer creation, and eventual `MODULE_REGISTRY` federation (migration phase 2/7) — the editor itself
 * stays bespoke, referenced as a `customEditor` in registry terms.
 *
 * `text` (content) and `textFrame` (position/size box) are deliberately NOT here: `text` isn't
 * expressible by any `ParamDef` (free-form string, no such param type), and `textFrame` is edited
 * by a canvas drag-resize overlay (`LayerOverlay.tsx`, 15+ read/write call sites) — moving it here
 * would be a large, risky edit for zero benefit, since it was never going to be schema-rendered
 * either way. Both stay top-level `Layer` fields, same bucket as `transform`/`warp` (positioning
 * concerns, not draw-style choices, and — like those — always exactly one, no per-module ordering).
 */
export const TEXT_STYLE_SCHEMA: ParamSchema = {
  fontFamily: { type: 'select', label: { en: 'Font', ru: 'Шрифт' }, default: 'Roboto', options: [] },
  fontSize: { type: 'number', label: { en: 'Size', ru: 'Размер' }, default: 64, min: 8, max: 300, step: 1 },
  fontWeight: {
    type: 'select',
    label: { en: 'Weight', ru: 'Начертание' },
    default: 'normal',
    options: [
      { value: 'normal', label: { en: 'Normal', ru: 'Обычное' } },
      { value: 'bold', label: { en: 'Bold', ru: 'Жирное' } },
    ],
  },
  fontStyle: {
    type: 'select',
    label: { en: 'Style', ru: 'Стиль' },
    default: 'normal',
    options: [
      { value: 'normal', label: { en: 'Normal', ru: 'Обычный' } },
      { value: 'italic', label: { en: 'Italic', ru: 'Курсив' } },
    ],
  },
  textColor: { type: 'color', label: { en: 'Text Color', ru: 'Цвет текста' }, default: '#ffffff' },
  textDecoration: {
    type: 'select',
    label: { en: 'Decoration', ru: 'Оформление' },
    default: 'none',
    options: [
      { value: 'none', label: { en: 'None', ru: 'Нет' } },
      { value: 'underline', label: { en: 'Underline', ru: 'Подчёркнутый' } },
      { value: 'line-through', label: { en: 'Strikethrough', ru: 'Зачёркнутый' } },
    ],
  },
  textStrokeEnabled: { type: 'boolean', label: { en: 'Stroke', ru: 'Обводка' }, default: false },
  textStrokeColor: { type: 'color', label: { en: 'Stroke Color', ru: 'Цвет обводки' }, default: '#000000', visibleWhen: { field: 'textStrokeEnabled', equals: true } },
  textStrokeOpacity: { type: 'number', label: { en: 'Stroke Opacity', ru: 'Непрозрачность обводки' }, default: 1, min: 0, max: 1, step: 0.05, visibleWhen: { field: 'textStrokeEnabled', equals: true } },
  textStrokeWidth: { type: 'number', label: { en: 'Stroke Width', ru: 'Толщина обводки' }, default: 3, min: 1, max: 30, step: 1, visibleWhen: { field: 'textStrokeEnabled', equals: true } },
  textAlign: {
    type: 'select',
    label: { en: 'Align', ru: 'Выравнивание' },
    default: 'center',
    options: [
      { value: 'left', label: { en: 'Left', ru: 'Слева' } },
      { value: 'center', label: { en: 'Center', ru: 'По центру' } },
      { value: 'right', label: { en: 'Right', ru: 'Справа' } },
    ],
  },
  textLineHeight: { type: 'number', label: { en: 'Line Height', ru: 'Межстрочный интервал' }, default: 1.25, min: 1, max: 3, step: 0.05 },
};

export function getTextParamDefaults(): Record<string, unknown> {
  return Object.fromEntries(Object.entries(TEXT_STYLE_SCHEMA).map(([key, def]) => [key, def.default]));
}
