import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';
import { createOffscreenCanvas, type CanvasLike } from '../canvasFactory.js';
import { layerKeyToSeed32 } from './layerInstanceSeed.js';

// Metaballs via additive radial-gradient falloffs + alpha thresholding, all on a small
// offscreen field canvas (not per-pixel field summation in JS, and not ctx.filter='blur()'
// — that isn't guaranteed to exist on every canvas backend this app renders through).
// Each blob draws a soft gradient circle with 'lighter' compositing so overlapping edges
// literally add up; thresholding the summed alpha turns that soft additive glow into the
// classic sharp gooey blob silhouette with smooth "neck" bridges where blobs touch.
//
// Fully seeded (no Math.random() anywhere, matching CloudsEffect's convention) so preview,
// recording and export all reproduce the same layout and motion for a given layer/seed —
// including the ongoing wander drift, which is a deterministic sine sweep around a fixed
// per-blob heading rather than a per-frame random walk.
type Blob = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  sizeT: number; // 0..1 random size variance, independent of the blobSize param —
                  // resolved against the CURRENT param every frame in draw(), so
                  // adjusting blobSize live updates size immediately (no respawn needed).
  breathePhase: number;
  breatheSpeed: number;
  wanderBaseAngle: number; // fixed preferred heading, set at spawn
  wanderPhase: number;     // accumulates deterministically; steers around wanderBaseAngle
  wanderSpeed: number;
  colorSeed: number;
};

const TWO_PI = Math.PI * 2;
const DRIFT_SPEED_BASE = 26; // px/sec at 1080p reference, driftSpeed=1, no audio boost
const WANDER_ACCEL = 14;
const WANDER_SWING = 1.3; // radians either side of wanderBaseAngle
const BREATHE_AMOUNT = 0.16;
const BASE_BLOB_R = 26; // "1080p units" — actual radius is this * blobSize param * sizeT
const FIELD_EXTENT_MULT = 2.2; // gradient total radius = blob radius * this
const THRESHOLD = 0.5;

function lcg(s: number): number {
  return (1664525 * (s >>> 0) + 1013904223) >>> 0;
}

function lcgf(s: number): { v: number; s: number } {
  const n = lcg(s);
  return { v: n / 0x100000000, s: n };
}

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

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i] ?? fallback;
}

function spawnBlob(seed: number, width: number, height: number): Blob {
  let s = seed;
  let r = lcgf(s); s = r.s; const x = r.v * width;
  r = lcgf(s); s = r.s; const y = r.v * height;
  r = lcgf(s); s = r.s; const angle = r.v * TWO_PI;
  r = lcgf(s); s = r.s; const speed = r.v * DRIFT_SPEED_BASE * 0.6;
  r = lcgf(s); s = r.s; const sizeT = 0.65 + r.v * 0.7;
  r = lcgf(s); s = r.s; const breathePhase = r.v * TWO_PI;
  r = lcgf(s); s = r.s; const breatheSpeed = 0.15 + r.v * 0.25;
  r = lcgf(s); s = r.s; const wanderBaseAngle = r.v * TWO_PI;
  r = lcgf(s); s = r.s; const wanderSpeed = 0.25 + r.v * 0.35;
  r = lcgf(s); s = r.s; const colorSeed = Math.floor(r.v * 1000);
  return {
    x, y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    sizeT,
    breathePhase,
    breatheSpeed,
    wanderBaseAngle,
    wanderPhase: 0,
    wanderSpeed,
    colorSeed,
  };
}

export class LiquidBlobEffect extends BaseEffect {
  readonly name = 'Liquid Blob';

  private blobs: Blob[] = [];
  private lastW = 0;
  private lastH = 0;
  private prevActive = false;
  private pulse = 0; // decaying crossing-triggered size kick, 0..1
  private baseSeed = 0x5E1D8A2C;
  private spawnCount = 0;
  private lastEffectiveSeed: number | null = null;

  private field: CanvasLike | null = null;
  private fw = 0;
  private fh = 0;

  override reseedFromLayerKey(key: string): void {
    this.baseSeed = layerKeyToSeed32(key);
  }

  private resolveParams(params: EffectParams) {
    const userSeed = clamp(Math.round(numParam(params, 'seed', 0)), 0, 999999) >>> 0;
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      effectiveSeed: userSeed === 0 ? this.baseSeed : (this.baseSeed ^ userSeed) >>> 0,
      blobCount: clamp(Math.round(numParam(params, 'blobCount', 6)), 2, 14),
      blobSize: clamp(numParam(params, 'blobSize', 1), 0.4, 2.5),
      driftSpeed: clamp(numParam(params, 'driftSpeed', 1), 0.2, 3),
      audioSizeBoost: clamp(numParam(params, 'audioSizeBoost', 0.5), 0, 2),
      mergeSoftness: clamp(numParam(params, 'mergeSoftness', 1), 0.3, 2),
      pulseOnHits: typeof params.pulseOnHits === 'boolean' ? params.pulseOnHits : true,
      pulseStrength: clamp01(numParam(params, 'pulseStrength', 0.35)),
    };
  }

  private ensureBlobCount(width: number, height: number, target: number, effectiveSeed: number): void {
    // ensureBlobCount only ever ADDS/REMOVES blobs to match `target` — it never re-examines
    // already-spawned blobs. Without this check, changing the "Seed" param while blobCount stays
    // the same left every existing blob untouched (only a fresh blob added by a blobCount bump
    // would ever pick up the new seed), so the visible layout never changed until something else
    // (like a full page reload, which recreates the effect instance from scratch) forced a respawn.
    if (this.lastEffectiveSeed !== null && this.lastEffectiveSeed !== effectiveSeed) {
      this.blobs = [];
      this.spawnCount = 0;
    }
    this.lastEffectiveSeed = effectiveSeed;

    if (this.lastW !== width || this.lastH !== height) {
      if (this.lastW > 0 && this.lastH > 0 && this.blobs.length > 0) {
        const sx = width / this.lastW;
        const sy = height / this.lastH;
        for (const b of this.blobs) {
          b.x *= sx;
          b.y *= sy;
        }
      }
      this.lastW = width;
      this.lastH = height;
    }
    while (this.blobs.length < target) {
      const seed = lcg((effectiveSeed ^ (this.spawnCount * 2654435761 + 97)) >>> 0);
      this.spawnCount++;
      this.blobs.push(spawnBlob(seed, width, height));
    }
    while (this.blobs.length > target) this.blobs.pop();
  }

  private step(dt: number, data: AudioData, width: number, height: number, p: ReturnType<LiquidBlobEffect['resolveParams']>): void {
    const heightScale = height / 1080;
    this.ensureBlobCount(width, height, p.blobCount, p.effectiveSeed);

    const { active } = resolveCrossings(data, p.sources);
    if (p.pulseOnHits && active && !this.prevActive) this.pulse = 1;
    this.prevActive = active;
    this.pulse *= Math.exp(-2.5 * dt);

    const maxSpeed = DRIFT_SPEED_BASE * p.driftSpeed * heightScale;
    const margin = Math.min(width, height) * 0.1;

    for (const b of this.blobs) {
      b.wanderPhase += dt * b.wanderSpeed;
      const wanderDir = b.wanderBaseAngle + Math.sin(b.wanderPhase) * WANDER_SWING;
      b.vx += Math.cos(wanderDir) * WANDER_ACCEL * heightScale * dt;
      b.vy += Math.sin(wanderDir) * WANDER_ACCEL * heightScale * dt;

      if (b.x < margin) b.vx += (margin - b.x) * 0.02;
      else if (b.x > width - margin) b.vx += (width - margin - b.x) * 0.02;
      if (b.y < margin) b.vy += (margin - b.y) * 0.02;
      else if (b.y > height - margin) b.vy += (height - margin - b.y) * 0.02;

      const speed = Math.hypot(b.vx, b.vy);
      if (speed > maxSpeed) {
        b.vx = (b.vx / speed) * maxSpeed;
        b.vy = (b.vy / speed) * maxSpeed;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.x = clamp(b.x, -margin, width + margin);
      b.y = clamp(b.y, -margin, height + margin);
      b.breathePhase += dt * b.breatheSpeed;
    }
  }

  override tick(data: AudioData, width: number, height: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, width, height, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      blobs: this.blobs.map((b) => ({ ...b })),
      lastW: this.lastW,
      lastH: this.lastH,
      prevActive: this.prevActive,
      pulse: this.pulse,
      baseSeed: this.baseSeed,
      spawnCount: this.spawnCount,
      lastEffectiveSeed: this.lastEffectiveSeed,
    };
  }

  override setState(state: EffectState): void {
    const raw = state.blobs;
    if (Array.isArray(raw)) {
      this.blobs = raw.flatMap((item) => {
        if (!item || typeof item !== 'object') return [];
        const o = item as Record<string, unknown>;
        return [{
          x: typeof o.x === 'number' ? o.x : 0,
          y: typeof o.y === 'number' ? o.y : 0,
          vx: typeof o.vx === 'number' ? o.vx : 0,
          vy: typeof o.vy === 'number' ? o.vy : 0,
          sizeT: typeof o.sizeT === 'number' ? clamp(o.sizeT, 0.1, 3) : 1,
          breathePhase: typeof o.breathePhase === 'number' ? o.breathePhase : 0,
          breatheSpeed: typeof o.breatheSpeed === 'number' ? clamp(o.breatheSpeed, 0.05, 1) : 0.2,
          wanderBaseAngle: typeof o.wanderBaseAngle === 'number' ? o.wanderBaseAngle : 0,
          wanderPhase: typeof o.wanderPhase === 'number' ? o.wanderPhase : 0,
          wanderSpeed: typeof o.wanderSpeed === 'number' ? clamp(o.wanderSpeed, 0.05, 1) : 0.3,
          colorSeed: typeof o.colorSeed === 'number' ? o.colorSeed : 0,
        }];
      });
    }
    if (typeof state.lastW === 'number') this.lastW = state.lastW;
    if (typeof state.lastH === 'number') this.lastH = state.lastH;
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.pulse === 'number') this.pulse = clamp01(state.pulse);
    if (typeof state.baseSeed === 'number') this.baseSeed = state.baseSeed;
    if (typeof state.spawnCount === 'number') this.spawnCount = state.spawnCount;
    if (typeof state.lastEffectiveSeed === 'number') this.lastEffectiveSeed = state.lastEffectiveSeed;
  }

  private ensureField(width: number, height: number): { fw: number; fh: number; ctx: any } {
    const fw = Math.max(64, Math.floor(width / 10));
    const fh = Math.max(36, Math.floor(height / 10));
    if (!this.field || this.fw !== fw || this.fh !== fh) {
      this.field = createOffscreenCanvas(fw, fh);
      this.fw = fw;
      this.fh = fh;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { fw, fh, ctx: this.field.getContext('2d') as any };
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const p = this.resolveParams(params);
    this.step(dt, data, width, height, p);
    if (this.blobs.length === 0) return;

    // ensureField sizes its internal metaball working canvas as a fraction of the REAL device
    // buffer (not the logical 1080p-equivalent width/height draw() otherwise receives) so field
    // detail keeps scaling up on higher real export resolutions — __resScale (injected by the
    // engines' generator dispatch) recovers the real dimensions; falls back to 1 (treat width/
    // height as real) for any caller that doesn't go through that dispatch.
    const resScaleForField = typeof params.__resScale === 'number' ? params.__resScale : 1;
    const { fw, fh, ctx: fctx } = this.ensureField(width * resScaleForField, height * resScaleForField);
    const scaleX = fw / width, scaleY = fh / height;
    const energy = clamp01(data.energySmoothed ?? 0);
    const sizeMul = 1 + energy * p.audioSizeBoost + this.pulse * p.pulseStrength;
    const extentMult = FIELD_EXTENT_MULT * p.mergeSoftness;
    const fallback = '#7fd6c8';
    // BASE_BLOB_R is documented as "1080p units" but step()'s heightScale (used for motion) never
    // reached here — resolve it again and apply it to the radius so blob size actually matches
    // that documented reference instead of staying a flat 26px at any resolution.
    const resScale = Math.min(width, height) / 1080;

    fctx.clearRect(0, 0, fw, fh);
    fctx.globalCompositeOperation = 'lighter';

    for (const b of this.blobs) {
      const displayR = BASE_BLOB_R * resScale * p.blobSize * b.sizeT * (1 + Math.sin(b.breathePhase) * BREATHE_AMOUNT) * sizeMul;
      const gx = b.x * scaleX, gy = b.y * scaleY;
      const gr = Math.max(0.6, displayR * ((scaleX + scaleY) / 2) * extentMult);
      if (gr < 0.6) continue;

      const color = getPaletteColor(palette, b.colorSeed, fallback);
      const grad = fctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      grad.addColorStop(0, toRgba(color, 1));
      grad.addColorStop(0.5, toRgba(color, 0.55));
      grad.addColorStop(1, toRgba(color, 0));
      fctx.beginPath();
      fctx.arc(gx, gy, gr, 0, TWO_PI);
      fctx.fillStyle = grad;
      fctx.fill();
    }

    fctx.globalCompositeOperation = 'source-over';

    const imageData = fctx.getImageData(0, 0, fw, fh);
    const buf = imageData.data as Uint8ClampedArray;
    const edge = 0.16;
    for (let i = 3; i < buf.length; i += 4) {
      const a = buf[i] / 255;
      let out: number;
      if (a <= THRESHOLD - edge) out = 0;
      else if (a >= THRESHOLD + edge) out = 1;
      else {
        const t = (a - (THRESHOLD - edge)) / (2 * edge);
        out = t * t * (3 - 2 * t);
      }
      buf[i] = Math.round(out * 255);
    }
    fctx.putImageData(imageData, 0, 0);

    (ctx as any).imageSmoothingEnabled = true;
    (ctx as any).imageSmoothingQuality = 'high';
    ctx.drawImage(this.field as any, 0, 0, width, height);
  }
}

export const liquidBlobEffectDefinition = {
  ctor: LiquidBlobEffect,
  icon: '🫠',
  label: { en: 'Liquid Blob', ru: 'Жидкие кляксы' },
  category: 'particles',
  fullscreen: true,
  audioBias: { bassBoost: 1.3, trebleBoost: 0.4, speed: 0.6 },
  stateful: true,
  params: {
    seed: {
      type: 'number',
      label: { en: 'Seed', ru: 'Сид' },
      default: 0,
      min: 0,
      max: 999999,
      step: 1,
      ui: 'input',
    },
    blobCount: {
      type: 'number',
      label: { en: 'Blobs', ru: 'Клякс' },
      default: 9,
      min: 2,
      max: 14,
      step: 1,
    },
    blobSize: {
      type: 'number',
      label: { en: 'Blob size', ru: 'Размер клякс' },
      default: 1.3,
      min: 0.4,
      max: 2.5,
      step: 0.05,
    },
    driftSpeed: {
      type: 'number',
      label: { en: 'Drift speed', ru: 'Скорость дрейфа' },
      default: 3,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
    audioSizeBoost: {
      type: 'number',
      label: { en: 'Size (audio)', ru: 'Размер (аудио)' },
      default: 1.6,
      min: 0,
      max: 2,
      step: 0.05,
    },
    mergeSoftness: {
      type: 'number',
      label: { en: 'Merge softness', ru: 'Мягкость слияния' },
      default: 2,
      min: 0.3,
      max: 2,
      step: 0.05,
    },
    pulseOnHits: {
      type: 'boolean',
      label: { en: 'Swell on hits', ru: 'Разбухание на ударах' },
      default: true,
    },
    pulseStrength: {
      type: 'number',
      label: { en: 'Swell strength', ru: 'Сила разбухания' },
      default: 0.35,
      min: 0,
      max: 1,
      step: 0.02,
    },
  },
} satisfies EffectDefinition;
