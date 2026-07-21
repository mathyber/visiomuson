import type { ParamSchema } from './effects/definitions.js';

/**
 * `shapeKind` stays a top-level `Layer` field (like `effect: EffectName`) — these schemas only
 * cover `Layer.shapeParams`, matching the effect/spectrum pattern (`shared/effects/registry.ts`,
 * `shared/spectrum/registry.ts`) of "type discriminator outside the bag, everything else inside".
 *
 * Split into four section schemas (style/geometry/distribution/pulse) instead of one, purely to
 * preserve the original editor's four titled `SidebarSection`s (`ShapeLayerEditor.tsx`) — a single
 * `SchemaParamsPanel` renders its whole schema under one title, so one merged schema would have
 * collapsed those into one section. `SHAPE_PARAMS_SCHEMA` (the merge of all four) exists for
 * consumers that don't care about grouping — `layerColorRemap.ts`'s generic color helpers, and
 * `getShapeParamDefaults()`.
 *
 * `width`/`height` are deliberately NOT declared in `SHAPE_GEOMETRY_SCHEMA` even though they live
 * in the same `shapeParams` bag: their edit control has aspect-lock cross-field coupling that the
 * declarative `visibleWhen`-based schema can't express, so they're edited by a small bespoke
 * control in `ShapeLayerEditor.tsx` instead of `SchemaParamsPanel`. `drawShape` (`./renderUtils.ts`)
 * still reads them from the same flat `shapeParams` bag as everything else.
 *
 * `shapeKind`/`showFill`/`showStroke`/`hasRepeat`/`showGridRepeat`/`showRadialRepeat` are hidden,
 * gating-only entries: `visibleWhen` can only test one field for equality, so compound conditions
 * (e.g. "fill controls show unless this is a line AND render mode is stroke-only") are expressed by
 * having the caller derive a single boolean and inject it into the `current` object passed to
 * `SchemaParamsPanel` — these keys are never real persisted params and must be stripped from
 * `SchemaParamsPanel`'s `onChange` result before writing back to `layer.shapeParams`. Each section
 * schema below declares only the gate keys its own `visibleWhen` rules reference, since a rule's
 * `field` must be a key of the same schema object passed to that `SchemaParamsPanel` instance.
 *
 * `distributionMode`/`autoFitToCanvas`/`jitter`/`seed` from the old `Layer.shapeRepeat` shape are
 * intentionally dropped, not carried over: `drawShape`/`buildShapeOffsets` never read them and the
 * old `ShapeLayerEditor` never exposed them — dead fields, confirmed before this migration.
 */

const HIDDEN_BOOL = { type: 'boolean' as const, label: { en: '', ru: '' }, default: false, hidden: true as const };

export const SHAPE_STYLE_SCHEMA: ParamSchema = {
  shapeKind: { type: 'select', label: { en: '', ru: '' }, default: 'rect', hidden: true, options: [] },
  showFill: { ...HIDDEN_BOOL, default: true },
  showStroke: { ...HIDDEN_BOOL, default: true },

  renderMode: {
    type: 'select',
    label: { en: 'Render Mode', ru: 'Режим отрисовки' },
    default: 'fill+stroke',
    options: [
      { value: 'fill', label: { en: 'Fill', ru: 'Заливка' } },
      { value: 'stroke', label: { en: 'Stroke', ru: 'Обводка' } },
      { value: 'fill+stroke', label: { en: 'Fill + Stroke', ru: 'Заливка + обводка' } },
    ],
  },
  fillColor: { type: 'color', label: { en: 'Fill Color', ru: 'Цвет заливки' }, default: '#ffffff', visibleWhen: { field: 'showFill', equals: true } },
  fillOpacity: { type: 'number', label: { en: 'Fill Opacity', ru: 'Непрозрачность заливки' }, default: 0.18, min: 0, max: 1, step: 0.05, visibleWhen: { field: 'showFill', equals: true } },
  strokeColor: { type: 'color', label: { en: 'Stroke Color', ru: 'Цвет обводки' }, default: '#ffffff', visibleWhen: { field: 'showStroke', equals: true } },
  strokeOpacity: { type: 'number', label: { en: 'Stroke Opacity', ru: 'Непрозрачность обводки' }, default: 1, min: 0, max: 1, step: 0.05, visibleWhen: { field: 'showStroke', equals: true } },
  strokeWidth: { type: 'number', label: { en: 'Stroke Width', ru: 'Толщина обводки' }, default: 4, min: 1, max: 60, step: 1, visibleWhen: { field: 'showStroke', equals: true } },
  strokeDash: {
    type: 'select',
    label: { en: 'Stroke Style', ru: 'Стиль обводки' },
    default: 'solid',
    visibleWhen: { field: 'showStroke', equals: true },
    options: [
      { value: 'solid', label: { en: 'Solid', ru: 'Сплошная' } },
      { value: 'dashed', label: { en: 'Dashed', ru: 'Пунктир' } },
      { value: 'dotted', label: { en: 'Dotted', ru: 'Точки' } },
      { value: 'dashDot', label: { en: 'Dash-dot', ru: 'Штрихпунктир' } },
    ],
  },
};

export const SHAPE_GEOMETRY_SCHEMA: ParamSchema = {
  shapeKind: { type: 'select', label: { en: '', ru: '' }, default: 'rect', hidden: true, options: [] },

  cornerRadius: { type: 'number', label: { en: 'Corner Radius', ru: 'Скругление' }, default: 0, min: 0, max: 100, step: 1, visibleWhen: { field: 'shapeKind', equals: 'rect' } },
  sides: { type: 'number', label: { en: 'Sides', ru: 'Стороны' }, default: 5, min: 3, max: 16, step: 1, visibleWhen: { field: 'shapeKind', equals: 'polygon' } },
  lineCap: {
    type: 'select',
    label: { en: 'Line Cap', ru: 'Окончание линии' },
    default: 'round',
    visibleWhen: { field: 'shapeKind', equals: 'line' },
    options: [
      { value: 'butt', label: { en: 'Butt', ru: 'Прямое' } },
      { value: 'round', label: { en: 'Round', ru: 'Круглое' } },
      { value: 'square', label: { en: 'Square', ru: 'Квадратное' } },
    ],
  },
};

export const SHAPE_DISTRIBUTION_SCHEMA: ParamSchema = {
  hasRepeat: { ...HIDDEN_BOOL },
  showGridRepeat: { ...HIDDEN_BOOL },
  showRadialRepeat: { ...HIDDEN_BOOL },

  repeatCount: { type: 'number', label: { en: 'Count', ru: 'Количество' }, default: 1, min: 1, max: 1000, step: 1, ui: 'input' },
  layout: {
    type: 'select',
    label: { en: 'Layout', ru: 'Схема' },
    default: 'grid',
    visibleWhen: { field: 'hasRepeat', equals: true },
    options: [
      { value: 'grid', label: { en: 'Grid', ru: 'Сетка' } },
      { value: 'radial', label: { en: 'Radial', ru: 'По кругу' } },
    ],
  },
  gapX: { type: 'number', label: { en: 'Gap X', ru: 'Шаг X' }, default: 12, min: 0, max: 200, step: 1, visibleWhen: { field: 'showGridRepeat', equals: true } },
  gapY: { type: 'number', label: { en: 'Gap Y', ru: 'Шаг Y' }, default: 12, min: 0, max: 200, step: 1, visibleWhen: { field: 'showGridRepeat', equals: true } },
  radialRadius: { type: 'number', label: { en: 'Radial Radius', ru: 'Радиус' }, default: 25, min: 0, max: 300, step: 1, visibleWhen: { field: 'showRadialRepeat', equals: true } },
  radialStartAngle: { type: 'number', label: { en: 'Start Angle', ru: 'Стартовый угол' }, default: 0, min: -360, max: 360, step: 1, visibleWhen: { field: 'showRadialRepeat', equals: true } },
};

export const SHAPE_PULSE_SCHEMA: ParamSchema = {
  pulseMode: {
    type: 'select',
    label: { en: 'Pulse Mode', ru: 'Режим пульса' },
    default: 'scale',
    options: [
      { value: 'none', label: { en: 'None', ru: 'Нет' } },
      { value: 'scale', label: { en: 'Scale', ru: 'Масштаб' } },
      { value: 'strokeWidth', label: { en: 'Stroke Width', ru: 'Толщина обводки' } },
      { value: 'fillOpacity', label: { en: 'Fill Opacity', ru: 'Непрозрачность заливки' } },
    ],
  },
  pulseAmount: { type: 'number', label: { en: 'Pulse Amount', ru: 'Сила пульса' }, default: 0.3, min: 0, max: 1, step: 0.05, visibleWhen: { field: 'pulseMode', equals: ['scale', 'strokeWidth', 'fillOpacity'] } },
};

/** Union of all four sections — for consumers that don't care about UI grouping. */
export const SHAPE_PARAMS_SCHEMA: ParamSchema = {
  ...SHAPE_STYLE_SCHEMA,
  ...SHAPE_GEOMETRY_SCHEMA,
  ...SHAPE_DISTRIBUTION_SCHEMA,
  ...SHAPE_PULSE_SCHEMA,
};

/** Every hidden gating key across all four section schemas — strip these before persisting. */
export const SHAPE_GATE_KEYS = ['shapeKind', 'showFill', 'showStroke', 'hasRepeat', 'showGridRepeat', 'showRadialRepeat'] as const;

/** Non-hidden defaults only — `width`/`height` (not in any section schema) are set separately by the caller. */
export function getShapeParamDefaults(): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(SHAPE_PARAMS_SCHEMA)
      .filter(([, def]) => !def.hidden)
      .map(([key, def]) => [key, def.default]),
  );
}
