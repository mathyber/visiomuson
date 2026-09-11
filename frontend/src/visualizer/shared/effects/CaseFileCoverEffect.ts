import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';
import { CoverImageLoader } from './coverImageLoader.js';

// Matches TextLayerEditor/TextStyleControls' own default. `params.aiFont` is the same reserved
// key AI effects read their font-picker choice from (see EffectDefinition.usesFont / registry.ts's
// effectUsesFont) — falls back to this when the user hasn't picked one.
const DEFAULT_FONT_FAMILY = 'Roboto';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function textParam(p: EffectParams, key: string, def: string): string {
  const v = p[key];
  return typeof v === 'string' ? v : def;
}

export class CaseFileCoverEffect extends BaseEffect {
  readonly name = 'Case File';

  private elapsed = 0;
  private cover = new CoverImageLoader();

  private resolveParams(params: EffectParams) {
    return {
      coverImage: typeof params.coverImage === 'string' ? params.coverImage : null,
      trackName: textParam(params, 'trackName', 'Track Name'),
      artistName: textParam(params, 'artistName', 'Artist Name'),
      releaseDate: textParam(params, 'releaseDate', '15.12.2026'),
      font: textParam(params, 'aiFont', DEFAULT_FONT_FAMILY),
    };
  }

  override dispose(): void {
    this.cover.dispose();
  }

  /** Pre-decodes the cover before local export's frame loop starts, so the first exported frames
   * don't bake in the placeholder gradient while the real decode is still in flight (see
   * BaseEffect.warmUp's doc comment — live preview tolerates that transient gap instead). */
  override async warmUp(params?: EffectParams): Promise<void> {
    const url = typeof params?.coverImage === 'string' ? params.coverImage : null;
    await this.cover.warmUp(url);
  }

  override tick(data: AudioData): void {
    this.elapsed += clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
  }

  override getState(): EffectState {
    return { elapsed: this.elapsed };
  }

  override setState(state: EffectState): void {
    if (typeof state.elapsed === 'number') this.elapsed = state.elapsed;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    this.elapsed += clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params);

    const time = this.elapsed;
    const energy = data.energySmoothed || data.energy || 0;
    const bass = data.bass || 0;
    const mid = data.mid || 0;
    const treble = data.treble || 0;
    const cross = resolveCrossings(data, []);
    const crossingLevel = cross.level || 0;
    const crossingActive = cross.active ? 1 : 0;
    const minSize = Math.min(width, height);
    const margin = width * 0.075;
    const coverSize = Math.min(width * 0.82, height * 0.455);
    const coverX = (width - coverSize) * 0.5;
    const coverY = height * 0.075;
    const textX = margin;

    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, palette[3]);
    bg.addColorStop(0.48, palette[2]);
    bg.addColorStop(1, palette[3]);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.globalAlpha = 0.12 + energy * 0.08;
    ctx.strokeStyle = palette[1];
    ctx.lineWidth = height * 0.0012;
    for (let grid = -8; grid < 18; grid++) {
      const gx = grid * width * 0.14 + Math.sin(time * 0.12 + grid) * width * 0.012;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx + width * 0.52, height);
      ctx.stroke();
    }
    for (let horizontal = 0; horizontal < 18; horizontal++) {
      const hy = height * horizontal / 17;
      ctx.beginPath();
      ctx.moveTo(0, hy);
      ctx.lineTo(width, hy + Math.sin(horizontal * 1.7) * height * 0.004);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.18 + crossingLevel * 0.18;
    ctx.strokeStyle = palette[1];
    ctx.lineWidth = height * 0.002;
    ctx.setLineDash([width * 0.025, width * 0.035]);
    ctx.lineDashOffset = -time * width * 0.04;
    ctx.strokeRect(margin * 0.58, margin * 0.6, width - margin * 1.16, height - margin * 1.2);
    ctx.setLineDash([]);
    ctx.restore();

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = minSize * 0.035;
    ctx.fillStyle = palette[3];
    ctx.fillRect(coverX - width * 0.026, coverY - width * 0.026, coverSize + width * 0.052, coverSize + width * 0.052);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = palette[1];
    ctx.lineWidth = height * 0.004;
    ctx.strokeRect(coverX - width * 0.016, coverY - width * 0.016, coverSize + width * 0.032, coverSize + width * 0.032);
    ctx.strokeStyle = palette[0];
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = height * 0.001;
    ctx.strokeRect(coverX - width * 0.03, coverY - width * 0.03, coverSize + width * 0.06, coverSize + width * 0.06);
    ctx.restore();

    const cover = this.cover.ensure(p.coverImage);
    if (cover && cover.width > 0 && cover.height > 0) {
      const imageRatio = cover.width / cover.height;
      let drawWidth = coverSize;
      let drawHeight = coverSize;
      if (imageRatio > 1) {
        drawHeight = coverSize / imageRatio;
      } else {
        drawWidth = coverSize * imageRatio;
      }
      const imageX = coverX + (coverSize - drawWidth) * 0.5;
      const imageY = coverY + (coverSize - drawHeight) * 0.5;
      ctx.save();
      ctx.globalAlpha = 0.78 + energy * 0.22;
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = minSize * 0.018;
      ctx.drawImage(cover.bitmap, imageX, imageY, drawWidth, drawHeight);
      ctx.restore();
    } else {
      ctx.save();
      ctx.fillStyle = palette[2];
      ctx.fillRect(coverX, coverY, coverSize, coverSize);
      ctx.globalAlpha = 0.22;
      ctx.strokeStyle = palette[0];
      ctx.lineWidth = height * 0.001;
      for (let paperLine = 0; paperLine < 24; paperLine++) {
        const py = coverY + coverSize * paperLine / 24;
        ctx.beginPath();
        ctx.moveTo(coverX, py);
        ctx.lineTo(coverX + coverSize, py + Math.sin(paperLine * 2.3) * height * 0.004);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = 0.28 + energy * 0.2;
    ctx.strokeStyle = palette[0];
    ctx.lineWidth = height * 0.0015;
    for (let ray = 0; ray < 18; ray++) {
      const angle = ray * Math.PI * 2 / 18 + time * 0.025;
      const cx = coverX + coverSize * 0.5;
      const cy = coverY + coverSize * 0.5;
      const radius = minSize * (0.27 + ray % 9 * 0.012) + bass * height * 0.018;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * radius * 0.72, cy + Math.sin(angle) * radius * 0.72);
      ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    let titleSize = height * 0.065;
    const titleText = p.trackName || '';
    ctx.font = titleSize + 'px ' + p.font;
    const titleWidth = ctx.measureText(titleText).width;
    if (titleWidth > width - margin * 2 && titleWidth > 0) {
      titleSize = titleSize * (width - margin * 2) / titleWidth;
      ctx.font = titleSize + 'px ' + p.font;
    }
    ctx.globalAlpha = 0.96;
    ctx.fillStyle = palette[0];
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = minSize * 0.012;
    ctx.fillText(titleText, textX, height * 0.66);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.72;
    ctx.font = height * 0.029 + 'px ' + p.font;
    ctx.fillStyle = palette[4];
    ctx.fillText(p.artistName || '', textX, height * 0.715);
    ctx.globalAlpha = 0.58;
    ctx.font = height * 0.019 + 'px ' + p.font;
    ctx.fillStyle = palette[0];
    ctx.fillText(p.releaseDate || '', textX, height * 0.755);
    ctx.globalAlpha = 0.48;
    ctx.fillRect(textX, height * 0.79, width - margin * 2, height * 0.0015);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.45 + crossingLevel * 0.35;
    ctx.strokeStyle = palette[0];
    ctx.lineWidth = height * (0.0015 + treble * 0.002);
    ctx.beginPath();
    for (let wave = 0; wave < 64; wave++) {
      const wx = margin + (width - margin * 2) * wave / 63;
      const band = data.octaveBands && data.octaveBands[wave % 30] ? data.octaveBands[wave % 30] : 0;
      const wy = height * 0.855 + Math.sin(wave * 0.55 + time * 2.4) * height * (0.012 + mid * 0.025) + band * height * 0.06;
      if (wave === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
    }
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.18 + energy * 0.2 + crossingActive * 0.18;
    ctx.strokeStyle = palette[4];
    ctx.lineWidth = height * 0.002;
    ctx.beginPath();
    ctx.arc(width * 0.78, height * 0.84, minSize * (0.09 + energy * 0.012), -Math.PI * 0.7, Math.PI * 0.72);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(width * 0.78, height * 0.84, minSize * 0.065, Math.PI * 0.15, Math.PI * 1.42);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    for (let dust = 0; dust < 90; dust++) {
      const seed = Math.sin(dust * 91.731) * 43758.5453;
      const unit = seed - Math.floor(seed);
      const seedY = Math.sin(dust * 47.219 + 8.4) * 43758.5453;
      const unitY = seedY - Math.floor(seedY);
      const dx = unit * width;
      const dy = unitY * height;
      const drift = Math.sin(time * (0.2 + unit * 0.5) + dust) * width * 0.002;
      ctx.globalAlpha = 0.08 + unit * 0.16;
      ctx.fillStyle = palette[dust % palette.length];
      ctx.fillRect(dx + drift, dy, minSize * (0.0008 + unit * 0.002), minSize * (0.0008 + unit * 0.002));
    }
    ctx.restore();

    const vignette = ctx.createRadialGradient(width * 0.5, height * 0.48, minSize * 0.22, width * 0.5, height * 0.48, minSize * 0.78);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.64)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }
}

export const caseFileCoverEffectDefinition = {
  ctor: CaseFileCoverEffect,
  icon: '🗂️',
  label: { en: 'Case File', ru: 'Досье' },
  category: 'trackinfo',
  audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
  fullscreen: true,
  stateful: true,
  usesFont: true,
  defaultPalette: ['#d6b27a', '#9b6a3c', '#5b3824', '#2b211b', '#c7d0b0'],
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
  },
} satisfies EffectDefinition;
