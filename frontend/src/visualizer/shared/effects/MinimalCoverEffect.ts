import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { CoverImageLoader } from './coverImageLoader.js';

// Matches TextLayerEditor/TextStyleControls' own default. `params.aiFont` is the same reserved
// key AI effects read their font-picker choice from (see EffectDefinition.usesFont / registry.ts's
// effectUsesFont) — falls back to this when the user hasn't picked one.
const DEFAULT_FONT_FAMILY = 'Roboto';

type Layout = 'top' | 'left' | 'right';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function textParam(p: EffectParams, key: string, def: string): string {
  const v = p[key];
  return typeof v === 'string' ? v : def;
}

// Shared range for coverSize/titleSize/artistSize/dateSize — same slider, only the default
// differs per field (see minimalCoverEffectDefinition's params: titleSize defaults bigger,
// dateSize smaller, so the size hierarchy comes purely from defaults, not from separate formulas).
function scaleParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0.3, 2.5) : def;
}

// Common font-size unit all three text fields scale from — see scaleParam's comment.
const BASE_TEXT_UNIT = 0.036;

/** The plain baseline of the 'trackinfo' category (see CoverRevealEffect/CaseFileCoverEffect for
 * the decorated ones): cover + track name + artist + date, no background fill, no audio-reactive
 * motion, no decoration — just the image and the text, with layout/size left to the user instead
 * of a fixed art-directed composition. */
export class MinimalCoverEffect extends BaseEffect {
  readonly name = 'Minimal Cover';

  private cover = new CoverImageLoader();

  private resolveParams(params: EffectParams) {
    const layout = params.layout;
    return {
      coverImage: typeof params.coverImage === 'string' ? params.coverImage : null,
      trackName: textParam(params, 'trackName', 'Track Name'),
      artistName: textParam(params, 'artistName', 'Artist Name'),
      releaseDate: textParam(params, 'releaseDate', '15.12.2026'),
      font: textParam(params, 'aiFont', DEFAULT_FONT_FAMILY),
      layout: (layout === 'left' || layout === 'right' ? layout : 'top') as Layout,
      coverScale: scaleParam(params, 'coverSize', 1),
      titleScale: scaleParam(params, 'titleSize', 1.4),
      artistScale: scaleParam(params, 'artistSize', 0.9),
      dateScale: scaleParam(params, 'dateSize', 0.6),
      spacingScale: scaleParam(params, 'textSpacing', 1),
    };
  }

  override dispose(): void {
    this.cover.dispose();
  }

  override async warmUp(params?: EffectParams): Promise<void> {
    const url = typeof params?.coverImage === 'string' ? params.coverImage : null;
    await this.cover.warmUp(url);
  }

  draw(
    ctx: Ctx2D,
    _data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const p = this.resolveParams(params);
    const margin = width * 0.08;
    const cover = this.cover.ensure(p.coverImage);

    ctx.save();

    const drawCover = (boxX: number, boxY: number, boxSize: number) => {
      if (cover && cover.width > 0 && cover.height > 0) {
        const ratio = cover.width / cover.height;
        let drawW = boxSize;
        let drawH = boxSize;
        if (ratio > 1) drawH = boxSize / ratio; else drawW = boxSize * ratio;
        const imgX = boxX + (boxSize - drawW) * 0.5;
        const imgY = boxY + (boxSize - drawH) * 0.5;
        ctx.drawImage(cover.bitmap, imgX, imgY, drawW, drawH);
      } else {
        ctx.fillStyle = palette[1] ?? '#888888';
        ctx.fillRect(boxX, boxY, boxSize, boxSize);
      }
    };

    const drawText = (x: number, align: 'left' | 'right' | 'center', centerY: number) => {
      ctx.textAlign = align;
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = palette[0] ?? '#ffffff';
      ctx.font = '700 ' + height * BASE_TEXT_UNIT * p.titleScale + 'px ' + p.font;
      ctx.fillText(p.trackName, x, centerY - height * 0.03 * p.spacingScale);

      ctx.fillStyle = palette[1] ?? '#cccccc';
      ctx.font = '400 ' + height * BASE_TEXT_UNIT * p.artistScale + 'px ' + p.font;
      ctx.fillText(p.artistName, x, centerY + height * 0.025 * p.spacingScale);

      ctx.fillStyle = palette[2] ?? '#999999';
      ctx.font = '400 ' + height * BASE_TEXT_UNIT * p.dateScale + 'px ' + p.font;
      ctx.fillText(p.releaseDate, x, centerY + height * 0.065 * p.spacingScale);
    };

    if (p.layout === 'left' || p.layout === 'right') {
      const boxSize = Math.min(width * 0.5 - margin * 1.5, height - margin * 2) * p.coverScale;
      const boxY = (height - boxSize) * 0.5;
      const boxX = p.layout === 'left' ? margin : width - margin - boxSize;
      drawCover(boxX, boxY, boxSize);
      const textX = p.layout === 'left' ? boxX + boxSize + margin * 0.6 : boxX - margin * 0.6;
      drawText(textX, p.layout === 'left' ? 'left' : 'right', height * 0.5);
    } else {
      const boxSize = Math.min(width - margin * 2, height * 0.6) * p.coverScale;
      const boxX = (width - boxSize) * 0.5;
      const boxY = height * 0.08;
      drawCover(boxX, boxY, boxSize);
      drawText(width * 0.5, 'center', boxY + boxSize + height * 0.13);
    }

    ctx.restore();
  }
}

export const minimalCoverEffectDefinition = {
  ctor: MinimalCoverEffect,
  icon: '📇',
  label: { en: 'Minimal Cover', ru: 'Минимальная обложка' },
  category: 'trackinfo',
  audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
  stateful: true,
  usesFont: true,
  defaultPalette: ['#ffffff', '#ffffff', '#ffffff', '#ffffff', '#ffffff'],
  params: {
    coverImage: {
      type: 'image',
      label: { en: 'Cover art', ru: 'Обложка' },
      default: null,
    },
    trackName: {
      type: 'text',
      label: { en: 'Track name', ru: 'Название трека' },
      default: 'Track Name',
    },
    artistName: {
      type: 'text',
      label: { en: 'Artist', ru: 'Исполнитель' },
      default: 'Artist Name',
    },
    releaseDate: {
      type: 'text',
      label: { en: 'Release date', ru: 'Дата релиза' },
      default: '15.12.2026',
    },
    layout: {
      type: 'select',
      label: { en: 'Layout', ru: 'Расположение' },
      default: 'top',
      options: [
        { value: 'top', label: { en: 'Image on top', ru: 'Картинка сверху' } },
        { value: 'left', label: { en: 'Image on left', ru: 'Картинка слева' } },
        { value: 'right', label: { en: 'Image on right', ru: 'Картинка справа' } },
      ],
    },
    coverSize: {
      type: 'number',
      label: { en: 'Cover size', ru: 'Размер обложки' },
      default: 1,
      min: 0.4,
      max: 1.5,
      step: 0.05,
    },
    titleSize: {
      type: 'number',
      label: { en: 'Title size', ru: 'Размер названия' },
      default: 1.4,
      min: 0.3,
      max: 2.5,
      step: 0.05,
    },
    artistSize: {
      type: 'number',
      label: { en: 'Artist size', ru: 'Размер исполнителя' },
      default: 0.9,
      min: 0.3,
      max: 2.5,
      step: 0.05,
    },
    dateSize: {
      type: 'number',
      label: { en: 'Date size', ru: 'Размер даты' },
      default: 0.6,
      min: 0.3,
      max: 2.5,
      step: 0.05,
    },
    textSpacing: {
      type: 'number',
      label: { en: 'Text spacing', ru: 'Расстояние между текстами' },
      default: 1,
      min: 0,
      max: 2.5,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
