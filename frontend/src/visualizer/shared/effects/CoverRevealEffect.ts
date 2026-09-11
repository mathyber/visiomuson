import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings } from '../renderUtils.js';

// Matches TextLayerEditor/TextStyleControls' own default (same font the AI-sandbox version of
// this effect got via the always-present `params.font`).
const FONT_FAMILY = 'Roboto';

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function numParam(p: EffectParams, key: string, def: number): number {
  const v = p[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : def;
}

function textParam(p: EffectParams, key: string, def: string): string {
  const v = p[key];
  return typeof v === 'string' ? v : def;
}

type DecodedCover = { bitmap: ImageBitmap; width: number; height: number };

/** `fetch` + `createImageBitmap` — same decode path AiSandboxRunner's `loadImageBitmap` uses for
 * AI-effect image params; a built-in effect has no host bridge to do this for it, so it owns the
 * decode+cache itself (see CLAUDE.md's Case A image note). */
async function loadImageBitmap(url: string): Promise<ImageBitmap> {
  const blob = await (await fetch(url)).blob();
  return createImageBitmap(blob);
}

export class CoverRevealEffect extends BaseEffect {
  readonly name = 'Cover Reveal';

  private elapsed = 0;
  private coverUrl: string | null = null;
  private cover: DecodedCover | 'loading' | 'error' | null = null;

  private resolveParams(params: EffectParams) {
    return {
      coverImage: typeof params.coverImage === 'string' ? params.coverImage : null,
      trackName: textParam(params, 'trackName', 'Wasted Prime'),
      artistName: textParam(params, 'artistName', 'Laritovski'),
      releaseDate: textParam(params, 'releaseDate', '26/09/2026'),
      filaments: numParam(params, 'filaments', 30),
      airflow: numParam(params, 'airflow', 1.5),
    };
  }

  /** Kicks off a decode when `url` changes and returns the cover once ready, or null while
   * loading/absent/failed — callers fall back to the placeholder gradient in all those cases,
   * same as the AI-sandbox version falling back when `coverImage` isn't set yet. */
  private ensureCover(url: string | null): DecodedCover | null {
    if (url !== this.coverUrl) {
      this.coverUrl = url;
      if (this.cover && this.cover !== 'loading' && this.cover !== 'error') this.cover.bitmap.close();
      this.cover = null;
      if (url) {
        this.cover = 'loading';
        loadImageBitmap(url)
          .then((bitmap) => {
            if (this.coverUrl === url) this.cover = { bitmap, width: bitmap.width, height: bitmap.height };
          })
          .catch(() => {
            if (this.coverUrl === url) this.cover = 'error';
          });
      }
    }
    return this.cover && this.cover !== 'loading' && this.cover !== 'error' ? this.cover : null;
  }

  override dispose(): void {
    if (this.cover && this.cover !== 'loading' && this.cover !== 'error') this.cover.bitmap.close();
    this.cover = null;
    this.coverUrl = null;
  }

  /** Pre-decodes the cover before local export's frame loop starts, so the first exported frames
   * don't bake in the placeholder gradient while the real decode is still in flight (see
   * BaseEffect.warmUp's doc comment — live preview tolerates that transient gap instead). */
  override async warmUp(params?: EffectParams): Promise<void> {
    const url = typeof params?.coverImage === 'string' ? params.coverImage : null;
    if (!url) return;
    this.coverUrl = url;
    this.cover = 'loading';
    try {
      const bitmap = await loadImageBitmap(url);
      if (this.coverUrl === url) this.cover = { bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      if (this.coverUrl === url) this.cover = 'error';
    }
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

    const t = this.elapsed * p.airflow;
    const unit = Math.min(width, height);
    const bass = clamp01(data.bass);
    const energy = clamp01(data.energySmoothed);
    const treble = clamp01(data.treble);
    const cross = resolveCrossings(data, []);
    const beat = cross.active ? 1 : clamp01(cross.level) * 0.35;
    const count = Math.min(30, Math.max(12, Math.round(p.filaments)));
    const ink = palette[0];
    const aqua = palette[1 % palette.length];
    const mint = palette[2 % palette.length];
    const light = palette[3 % palette.length];
    const lime = palette[4 % palette.length];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const atmosphere = ctx.createLinearGradient(width * 0.1, height, width * 0.85, height * 0.05);
    atmosphere.addColorStop(0, ink);
    atmosphere.addColorStop(0.55, ink);
    atmosphere.addColorStop(1, aqua);
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = atmosphere;
    ctx.fillRect(width * 0, height * 0, width, height);

    const haze = ctx.createRadialGradient(width * 0.28, height * 0.43, unit * 0.01, width * 0.28, height * 0.43, width * 0.56);
    haze.addColorStop(0, mint);
    haze.addColorStop(0.4, aqua);
    haze.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.16 + energy * 0.08;
    ctx.fillStyle = haze;
    ctx.fillRect(width * 0, height * 0, width, height);

    const streams = ctx.createLinearGradient(width * 0, height * 0.5, width, height * 0.5);
    streams.addColorStop(0, aqua);
    streams.addColorStop(0.4, mint);
    streams.addColorStop(0.73, light);
    streams.addColorStop(1, lime);
    for (let bank = 0; bank < 2; bank++) {
      for (let i = 0; i < count; i++) {
        const q = i / Math.max(1, count - 1);
        const phase = t * 0.3 + q * 3.4 + bank * 2.1;
        const band = clamp01(data.octaveBands[(i * 7 + bank * 9) % 30] || 0);
        const ripple = Math.sin(phase) * 0.025 + band * 0.022;
        const y0 = bank === 0 ? -0.14 + q * 0.24 : 0.88 + q * 0.24;
        const ym = bank === 0 ? 0.03 + q * 0.16 + ripple : 0.83 + q * 0.15 - ripple;
        const y1 = bank === 0 ? -0.17 + q * 0.3 : 0.93 + q * 0.24;
        ctx.strokeStyle = streams;
        ctx.globalAlpha = (0.09 + 0.22 * Math.sin(q * Math.PI) + band * 0.18) * (0.8 + beat * 0.2);
        ctx.lineWidth = unit * (i % 6 === 0 ? 0.0022 : 0.0008);
        ctx.beginPath();
        ctx.moveTo(-width * 0.06, height * y0);
        ctx.bezierCurveTo(width * 0.15, height * (y0 + ripple), width * 0.24, height * (ym + (bank === 0 ? 0.085 : -0.04)), width * 0.49, height * ym);
        ctx.bezierCurveTo(width * 0.7, height * (ym - ripple * 2), width * 0.81, height * (y1 - ripple), width * 1.06, height * y1);
        ctx.stroke();
      }
    }

    for (let group = 0; group < 3; group++) {
      ctx.fillStyle = group === 0 ? mint : group === 1 ? light : lime;
      ctx.globalAlpha = 0.2 + group * 0.12 + treble * 0.16;
      ctx.beginPath();
      for (let i = 0; i < 24; i++) {
        const id = i + group * 24;
        const a = Math.sin(id * 127.1 + 19.7) * 43758.5453;
        const b = Math.sin(id * 311.7 + 53.1) * 19341.718;
        const r1 = a - Math.floor(a);
        const r2 = b - Math.floor(b);
        const x = ((r1 + t * (0.008 + r2 * 0.009)) % 1) * width;
        const edge = id % 2 === 0 ? 0.1 : 0.9;
        const y = height * (edge + Math.sin(t * 0.4 + r1 * 11) * 0.025 + (r2 - 0.5) * 0.18);
        const radius = unit * (0.0008 + r2 * 0.0015 + treble * 0.0005);
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    const boxW = width * 0.335;
    const boxH = height * 0.65;
    let artW = Math.min(boxW, boxH);
    let artH = artW;
    const cover = this.ensureCover(p.coverImage);
    if (cover && cover.width > 0 && cover.height > 0) {
      const ratio = cover.width / cover.height;
      artW = Math.min(boxW, boxH * ratio);
      artH = artW / ratio;
    }
    const cx = width * 0.263;
    const cy = height * 0.47;
    const ax = cx - artW * 0.5;
    const ay = cy - artH * 0.5;
    const pad = unit * 0.016;
    const halo = ctx.createRadialGradient(cx, cy, unit * 0.08, cx, cy, unit * 0.53);
    halo.addColorStop(0, aqua);
    halo.addColorStop(0.65, mint);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.14 + bass * 0.12 + beat * 0.09;
    ctx.fillStyle = halo;
    ctx.fillRect(cx - unit * 0.53, cy - unit * 0.53, unit * 1.06, unit * 1.06);
    ctx.globalAlpha = 0.65;
    ctx.fillStyle = ink;
    ctx.fillRect(ax + pad, ay + pad * 1.5, artW, artH);
    ctx.globalAlpha = 1;
    if (cover && cover.width > 0 && cover.height > 0) {
      ctx.drawImage(cover.bitmap, ax, ay, artW, artH);
    } else {
      const placeholder = ctx.createLinearGradient(ax, ay + artH, ax + artW, ay);
      placeholder.addColorStop(0, ink);
      placeholder.addColorStop(0.6, aqua);
      placeholder.addColorStop(1, mint);
      ctx.fillStyle = placeholder;
      ctx.fillRect(ax, ay, artW, artH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(ax, ay, artW, artH);
      ctx.clip();
      ctx.strokeStyle = light;
      ctx.globalAlpha = 0.3;
      ctx.lineWidth = unit * 0.001;
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const q = i / 19;
        ctx.moveTo(ax - artW * 0.1, ay + artH * (0.2 + q));
        ctx.bezierCurveTo(ax + artW * 0.2, ay + artH * (-0.3 + q), ax + artW * 0.65, ay + artH * (1.2 - q * 0.4), ax + artW * 1.1, ay + artH * q * 0.7);
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 0.4 + beat * 0.4;
    ctx.strokeStyle = light;
    ctx.lineWidth = unit * 0.001;
    ctx.strokeRect(ax, ay, artW, artH);
    ctx.strokeStyle = mint;
    ctx.lineWidth = unit * 0.002;
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const sx = i % 2 === 0 ? -1 : 1;
      const sy = i < 2 ? -1 : 1;
      const x = cx + sx * (artW * 0.5 + pad);
      const y = cy + sy * (artH * 0.5 + pad);
      ctx.moveTo(x - sx * unit * 0.035, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y - sy * unit * 0.035);
    }
    ctx.stroke();

    const tx = width * 0.505;
    const textW = width * 0.435;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = mint;
    ctx.globalAlpha = 0.95;
    let artistSize = height * 0.039;
    ctx.font = '500 ' + artistSize + 'px ' + FONT_FAMILY;
    const artistWidth = ctx.measureText(p.artistName).width;
    if (artistWidth > textW) {
      artistSize *= textW / artistWidth;
      ctx.font = '500 ' + artistSize + 'px ' + FONT_FAMILY;
    }
    ctx.fillText(p.artistName, tx, height * 0.285);

    const title = p.trackName;
    let titleSize = height * 0.108;
    ctx.font = '600 ' + titleSize + 'px ' + FONT_FAMILY;
    let lines = [title];
    if (ctx.measureText(title).width > textW && title.indexOf(' ') >= 0) {
      const words = title.split(' ');
      let split = 1;
      let best = title.length;
      for (let i = 1; i < Math.min(words.length, 64); i++) {
        const difference = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
        if (difference < best) { best = difference; split = i; }
      }
      lines = [words.slice(0, split).join(' '), words.slice(split).join(' ')];
    }
    let widest = 0;
    for (let i = 0; i < lines.length; i++) widest = Math.max(widest, ctx.measureText(lines[i]).width);
    if (widest > textW) titleSize *= textW / widest;
    ctx.font = '600 ' + titleSize + 'px ' + FONT_FAMILY;
    ctx.fillStyle = light;
    ctx.globalAlpha = 1;
    for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], tx, height * 0.445 + (i - (lines.length - 1) * 0.5) * titleSize * 1.12);

    ctx.globalAlpha = 0.75;
    ctx.fillStyle = mint;
    let dateSize = height * 0.025;
    ctx.font = '400 ' + dateSize + 'px ' + FONT_FAMILY;
    const dateWidth = ctx.measureText(p.releaseDate).width;
    if (dateWidth > textW) {
      dateSize *= textW / dateWidth;
      ctx.font = '400 ' + dateSize + 'px ' + FONT_FAMILY;
    }
    ctx.fillText(p.releaseDate, tx, height * 0.612);

    ctx.strokeStyle = mint;
    ctx.lineWidth = unit * 0.001;
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.moveTo(tx, height * 0.685);
    ctx.lineTo(width * 0.938, height * 0.685);
    ctx.stroke();

    const barW = textW / 48;
    for (let group = 0; group < 3; group++) {
      ctx.fillStyle = group === 0 ? aqua : group === 1 ? mint : lime;
      ctx.globalAlpha = 0.55 + beat * 0.25;
      ctx.beginPath();
      for (let i = group * 12; i < group * 12 + 12; i++) {
        const f = clamp01(data.frequencies[Math.floor(Math.pow(i / 35, 1.9) * 1700)] || 0);
        const bh = height * (0.003 + f * 0.065 + beat * 0.007 * (1 - i / 40));
        const x = tx + i * textW / 36;
        ctx.rect(x, height * 0.758 - bh, barW * 0.47, bh);
      }
      ctx.fill();
    }

    ctx.restore();
  }
}

export const coverRevealEffectDefinition = {
  ctor: CoverRevealEffect,
  icon: '🖼️',
  label: { en: 'Air Cover', ru: 'Воздушная обложка' },
  category: 'trackinfo',
  audioBias: { bassBoost: 1, trebleBoost: 1, speed: 1 },
  fullscreen: true,
  stateful: true,
  defaultPalette: ['#042a29', '#20bcd2', '#72e9c4', '#e5fff1', '#c0ee77'],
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
      default: '26/09/2027',
    },
    filaments: {
      type: 'number',
      label: { en: 'Air filaments', ru: 'Воздушные нити' },
      default: 30,
      min: 12,
      max: 30,
      step: 1,
    },
    airflow: {
      type: 'number',
      label: { en: 'Airflow speed', ru: 'Скорость воздушного потока' },
      default: 1.5,
      min: 0.1,
      max: 1.5,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
