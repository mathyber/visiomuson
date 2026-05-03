import type { ShapeKind } from '@shared/renderUtils.js';
import type { TranslationKey } from '../i18n/index.js';

/** i18n keys for each figure kind — shared by shape layer and image clip UI. */
export const SHAPE_KIND_LABEL_KEY: Record<ShapeKind, TranslationKey> = {
  rect: 'shapeRect',
  ellipse: 'shapeEllipse',
  line: 'shapeLine',
  polygon: 'shapePolygon',
  heart: 'shapeHeart',
  star: 'shapeStar',
};
