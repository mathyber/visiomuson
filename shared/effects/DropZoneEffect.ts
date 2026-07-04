import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';
import { layerKeyToSeed32 } from './layerInstanceSeed.js';

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  colorIndex: number;
};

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
function paletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i] ?? fallback;
}

/**
 * Built around the offline structure pre-pass (shared/audioStructure.ts):
 *  - `data.riserIntensity`  — inward-coiling tension rings while a build-up is in progress.
 *  - `data.timeSinceLastDropMs` — drives the release shockwave/flash directly (no local age
 *    tracking needed: burst envelope = exp(-timeSinceLastDropMs / decay), expansion = 1 - burst).
 *  - `data.sectionIndex`   — steps the palette offset on every new section instead of drifting.
 * Also demonstrates the smoothed crossing envelope (`levelSmoothed`) for the core's continuous
 * "breathing" scale, separate from the one-shot drop burst, plus `tonalRatio`/`noiseRatio` for
 * ring jitter (tonal = smooth arcs, noisy = ragged) and `kick`/`snare`/`hat` for layered sparks.
 */
export class DropZoneEffect extends BaseEffect {
  readonly name = 'Drop Zone';

  private phase = 0;
  private sparks: Spark[] = [];
  private rng = 0x9e3779b9;
  private lastSectionIndex = -1;
  private paletteOffset = 0;
  private prevKick = 0;
  private prevSnare = 0;
  private prevHat = 0;

  private rand(): number {
    this.rng = (1664525 * this.rng + 1013904223) % 0x100000000;
    return this.rng / 0x100000000;
  }

  override reseedFromLayerKey(layerKey: string): void {
    this.rng = layerKeyToSeed32(`dropzone:${layerKey}`);
    this.phase = 0;
    this.sparks = [];
    this.lastSectionIndex = -1;
    this.paletteOffset = 0;
    this.prevKick = 0;
    this.prevSnare = 0;
    this.prevHat = 0;
  }

  private resolveParams(p: EffectParams) {
    return {
      sources: (p.crossingSources as number[] | undefined) ?? [],
      dropDecaySec: clamp(numParam(p, 'dropDecaySec', 1.2), 0.3, 4),
      riserTension: clamp(numParam(p, 'riserTension', 1), 0, 2),
      sparkDensity: clamp(numParam(p, 'sparkDensity', 1), 0, 2),
      timbreReactive: typeof p.timbreReactive === 'boolean' ? p.timbreReactive : true,
    };
  }

  private spawnSpark(width: number, height: number, speed: number, colorIndex: number, size: number): void {
    if (this.sparks.length >= 240) return;
    const cx = width / 2;
    const cy = height / 2;
    const a = this.rand() * Math.PI * 2;
    const minDim = Math.min(width, height);
    this.sparks.push({
      x: cx,
      y: cy,
      vx: Math.cos(a) * speed * minDim,
      vy: Math.sin(a) * speed * minDim,
      life: 1,
      size: minDim * size,
      colorIndex,
    });
  }

  private advance(
    data: AudioData,
    width: number,
    height: number,
    p: ReturnType<DropZoneEffect['resolveParams']>,
    crossingActive: boolean,
  ): { burst: number; tension: number } {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    const tension = clamp01(data.riserIntensity) * p.riserTension;

    // Rotation speeds up as the riser builds tension.
    this.phase += dt * (0.25 + tension * 1.3);

    // Section change → step the palette offset (a cut, not a drift).
    if (data.sectionIndex !== this.lastSectionIndex) {
      if (this.lastSectionIndex !== -1) this.paletteOffset++;
      this.lastSectionIndex = data.sectionIndex;
    }

    // Drop burst envelope driven directly by timeSinceLastDropMs — no local age tracking.
    const dropDecayMs = p.dropDecaySec * 1000;
    const burst = Number.isFinite(data.timeSinceLastDropMs)
      ? Math.exp(-data.timeSinceLastDropMs / dropDecayMs)
      : 0;
    const justDropped = Number.isFinite(data.timeSinceLastDropMs) && data.timeSinceLastDropMs < dt * 1000 * 1.5;
    if (justDropped) {
      const count = Math.round(48 * p.sparkDensity);
      for (let i = 0; i < count; i++) {
        this.spawnSpark(width, height, 0.3 + this.rand() * 0.7, this.paletteOffset + Math.floor(this.rand() * 3), 0.006 + this.rand() * 0.012);
      }
    }

    // Layered ambient sparks from narrow percussion bands + generic crossing trigger.
    const kick = clamp01(data.kick);
    const snare = clamp01(data.snare);
    const hat = clamp01(data.hat);
    if (kick > 0.3 && kick > this.prevKick * 1.15) this.spawnSpark(width, height, 0.25 + kick * 0.3, this.paletteOffset, 0.014 + kick * 0.01);
    if (snare > 0.3 && snare > this.prevSnare * 1.15) this.spawnSpark(width, height, 0.45 + snare * 0.4, this.paletteOffset + 1, 0.008);
    if (hat > 0.35 && hat > this.prevHat * 1.2) this.spawnSpark(width, height, 0.7 + hat * 0.5, this.paletteOffset + 2, 0.003);
    if (crossingActive) this.spawnSpark(width, height, 0.5, this.paletteOffset, 0.007);
    this.prevKick = kick;
    this.prevSnare = snare;
    this.prevHat = hat;

    const decay = (0.5 + clamp01(data.energySmoothed) * 0.6) * dt;
    for (const s of this.sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.life -= decay;
    }
    this.sparks = this.sparks.filter(s => s.life > 0);

    return { burst, tension };
  }

  override tick(data: AudioData, width: number, height: number, _pal: string[], params: EffectParams = {}): void {
    const p = this.resolveParams(params);
    const { active } = resolveCrossings(data, p.sources);
    this.advance(data, width, height, p, active);
  }

  override getState(): EffectState {
    return {
      phase: this.phase,
      sparks: this.sparks.map(s => ({ ...s })),
      rng: this.rng,
      lastSectionIndex: this.lastSectionIndex,
      paletteOffset: this.paletteOffset,
      prevKick: this.prevKick,
      prevSnare: this.prevSnare,
      prevHat: this.prevHat,
    };
  }

  override setState(state: EffectState): void {
    if (typeof state.phase === 'number') this.phase = state.phase;
    const incoming = state.sparks as Spark[] | undefined;
    if (Array.isArray(incoming)) this.sparks = incoming.map(s => ({ ...s }));
    if (typeof state.rng === 'number') this.rng = state.rng;
    if (typeof state.lastSectionIndex === 'number') this.lastSectionIndex = state.lastSectionIndex;
    if (typeof state.paletteOffset === 'number') this.paletteOffset = state.paletteOffset;
    if (typeof state.prevKick === 'number') this.prevKick = state.prevKick;
    if (typeof state.prevSnare === 'number') this.prevSnare = state.prevSnare;
    if (typeof state.prevHat === 'number') this.prevHat = state.prevHat;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const p = this.resolveParams(params);
    const { active: crossingActive, levelSmoothed } = resolveCrossings(data, p.sources);
    const { burst, tension } = this.advance(data, width, height, p, crossingActive);

    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const fallback = '#ff5fa8';

    // Tonal passages jitter less (smooth arcs); noisy/percussive passages jitter more (ragged).
    const jitter = p.timbreReactive ? clamp01(data.noiseRatio) : 0;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // ── Vignette: darkens through the riser, blows out white on the drop ──────
    const vignette = ctx.createRadialGradient(cx, cy, 0, cx, cy, minDim * 0.75);
    vignette.addColorStop(0, toRgba('#ffffff', burst * 0.5));
    vignette.addColorStop(0.5, `rgba(0,0,0,${clamp01(tension * 0.35)})`);
    vignette.addColorStop(1, `rgba(0,0,0,${clamp01(0.2 + tension * 0.5)})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    // ── Riser tension rings: coil inward as riserIntensity climbs to 1 ─────────
    const ringCount = 3;
    for (let i = 0; i < ringCount; i++) {
      if (tension <= 0.01) break;
      const t = i / ringCount;
      const jitterAngle = (this.rand() - 0.5) * jitter * 0.15;
      const radius = minDim * (0.42 - t * 0.1) * (1 - tension * 0.5);
      const color = paletteColor(palette, this.paletteOffset + i, fallback);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, radius), this.phase + t * 2 + jitterAngle, this.phase + t * 2 + jitterAngle + Math.PI * 1.6);
      ctx.strokeStyle = toRgba(color, clamp01(0.15 + tension * 0.55));
      ctx.lineWidth = minDim * (0.003 + tension * 0.004);
      ctx.stroke();
    }

    // ── Drop shockwave: expansion = 1 - burst, alpha = burst — no age tracking ──
    if (burst > 0.01) {
      const expansion = 1 - burst;
      const radius = minDim * (0.08 + expansion * 0.6);
      const color = paletteColor(palette, this.paletteOffset, fallback);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = toRgba(color, clamp01(burst));
      ctx.lineWidth = minDim * 0.012 * burst + 1;
      ctx.shadowBlur = minDim * 0.03 * burst;
      ctx.shadowColor = toRgba(color, burst);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // ── Core: smooth continuous breathing from levelSmoothed, punched by burst ──
    const coreColor = paletteColor(palette, this.paletteOffset, fallback);
    const coreR = minDim * (0.05 + clamp01(levelSmoothed) * 0.05 + burst * 0.14);
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, coreR));
    core.addColorStop(0, toRgba('#ffffff', 0.85 + burst * 0.15));
    core.addColorStop(0.55, toRgba(coreColor, 0.6 + burst * 0.4));
    core.addColorStop(1, toRgba(coreColor, 0));
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, coreR), 0, Math.PI * 2);
    ctx.fillStyle = core;
    ctx.fill();

    // ── Sparks: kick/snare/hat ambient layer + the big burst explosion ─────────
    for (const s of this.sparks) {
      const color = paletteColor(palette, s.colorIndex, fallback);
      ctx.globalAlpha = clamp01(s.life);
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(0.5, s.size), 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }
}

export const dropZoneEffectDefinition = {
  ctor: DropZoneEffect,
  icon: '💥',
  label: { en: 'Drop Zone', ru: 'Дроп-зона' },
  category: 'beat',
  audioBias: { bassBoost: 1.3, trebleBoost: 0.7, speed: 1.0 },
  stateful: true,
  params: {
    dropDecaySec: {
      type: 'number',
      label: { en: 'Drop decay (s)', ru: 'Затухание дропа (с)' },
      default: 1.2,
      min: 0.3,
      max: 4,
      step: 0.1,
    },
    riserTension: {
      type: 'number',
      label: { en: 'Riser tension', ru: 'Нагнетание' },
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
    },
    sparkDensity: {
      type: 'number',
      label: { en: 'Spark density', ru: 'Плотность искр' },
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
    },
    timbreReactive: {
      type: 'boolean',
      label: { en: 'Timbre reactive jitter', ru: 'Джиттер по тембру' },
      default: true,
    },
  },
} satisfies EffectDefinition;
