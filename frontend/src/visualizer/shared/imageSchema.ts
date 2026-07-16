import type { ParamSchema } from './effects/definitions.js';

/**
 * `Layer.imageParams` holds `imageDataUrl`/`imageName`/`isAnimatedGif`/`fit`. Only `fit` is
 * declared here — `imageDataUrl` is a large blob set by the upload flow (no `ParamDef` type fits
 * "file"), `imageName` is a derived display string, `isAnimatedGif` is auto-detected from the
 * uploaded file's MIME type, not a user-facing toggle. Same pattern as `shapeSchema.ts`'s
 * `width`/`height`: present in the bag, absent from the schema, edited by bespoke UI
 * (`ImageLayerEditor.tsx`'s upload button, not `SchemaParamsPanel`).
 */
export const IMAGE_PARAMS_SCHEMA: ParamSchema = {
  fit: {
    type: 'select',
    label: { en: 'Fit', ru: 'Вписывание' },
    default: 'contain',
    options: [
      { value: 'contain', label: { en: 'Contain', ru: 'Вписать' } },
      { value: 'cover', label: { en: 'Cover', ru: 'Заполнить' } },
      { value: 'fill', label: { en: 'Fill', ru: 'Растянуть' } },
      { value: 'none', label: { en: 'None', ru: 'Как есть' } },
    ],
  },
};
