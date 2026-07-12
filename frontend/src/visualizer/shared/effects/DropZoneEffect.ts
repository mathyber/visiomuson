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
 * Crossing-detector-triggered burst (like ShockwaveEffect) with a few extra layers:
 *  - Continuous "coil" rings whose tightness/speed track smoothed loudness (`energySmoothed`),
 *    not just the discrete trigger — gives a build-and-release feel around each hit.
 *  - The core's breathing scale tracks the raw crossing `level` for a continuous
 *    pulse, separate from the one-shot burst.
 *  - `kick`/`snare`/`hat` spawn layered ambient sparks alongside the crossing-triggered burst.
 */
export class DropZoneEffect extends BaseEffect {
  readonly name = 'Drop Zone';

  private phase = 0;
  private sparks: Spark[] = [];
  private rng = 0x9e3779b9;
  private prevActive = false;
  private hitCount = 0;
  /** Seconds since the last crossing trigger; Infinity = none yet this session. */
  private burstAge = Infinity;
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
    this.prevActive = false;
    this.hitCount = 0;
    this.burstAge = Infinity;
    this.prevKick = 0;
    this.prevSnare = 0;
    this.prevHat = 0;
  }

  private resolveParams(p: EffectParams) {
    return {
      sources: (p.crossingSources as number[] | undefined) ?? [],
      burstDecaySec: clamp(numParam(p, 'burstDecaySec', 0.8), 0.2, 3),
      coilAmount: clamp(numParam(p, 'coilAmount', 1), 0, 2),
      sparkDensity: clamp(numParam(p, 'sparkDensity', 1), 0, 2),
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
    crossingLevel: number,
  ): { burst: number; coil: number } {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);

    // Continuous coil: tightens/spins faster with smoothed loudness, independent of the trigger.
    const coil = clamp01(data.energySmoothed) * p.coilAmount;
    this.phase += dt * (0.25 + coil * 1.3);

    // Crossing-triggered burst — age-tracked locally (mirrors ShockwaveEffect's flash decay),
    // no dependency on any whole-track pre-analysis.
    if (crossingActive && !this.prevActive) {
      this.burstAge = 0;
      this.hitCount++;
      const count = Math.round(48 * p.sparkDensity * clamp01(0.5 + crossingLevel * 0.5));
      for (let i = 0; i < count; i++) {
        this.spawnSpark(width, height, 0.3 + this.rand() * 0.7, this.hitCount + Math.floor(this.rand() * 3), 0.006 + this.rand() * 0.012);
      }
    }
    this.prevActive = crossingActive;
    if (Number.isFinite(this.burstAge)) this.burstAge += dt;

    const burstDecayMs = p.burstDecaySec * 1000;
    const burst = Number.isFinite(this.burstAge) ? Math.exp(-(this.burstAge * 1000) / burstDecayMs) : 0;

    // Layered ambient sparks from narrow percussion bands.
    const kick = clamp01(data.kick);
    const snare = clamp01(data.snare);
    const hat = clamp01(data.hat);
    if (kick > 0.3 && kick > this.prevKick * 1.15) this.spawnSpark(width, height, 0.25 + kick * 0.3, this.hitCount, 0.014 + kick * 0.01);
    if (snare > 0.3 && snare > this.prevSnare * 1.15) this.spawnSpark(width, height, 0.45 + snare * 0.4, this.hitCount + 1, 0.008);
    if (hat > 0.35 && hat > this.prevHat * 1.2) this.spawnSpark(width, height, 0.7 + hat * 0.5, this.hitCount + 2, 0.003);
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

    return { burst, coil };
  }

  override tick(data: AudioData, width: number, height: number, _pal: string[], params: EffectParams = {}): void {
    const p = this.resolveParams(params);
    const { active, level } = resolveCrossings(data, p.sources);
    this.advance(data, width, height, p, active, level);
  }

  override getState(): EffectState {
    return {
      phase: this.phase,
      sparks: this.sparks.map(s => ({ ...s })),
      rng: this.rng,
      prevActive: this.prevActive,
      hitCount: this.hitCount,
      burstAge: this.burstAge,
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
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.hitCount === 'number') this.hitCount = state.hitCount;
    if (typeof state.burstAge === 'number') this.burstAge = state.burstAge;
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
    const { active: crossingActive, level: crossingLevel } = resolveCrossings(data, p.sources);
    const { burst, coil } = this.advance(data, width, height, p, crossingActive, crossingLevel);

    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const fallback = '#ff5fa8';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // ── Vignette: darkens with the coil, blows out white on the burst ──────────
    const vignette = ctx.createRadialGradient(cx, cy, 0, cx, cy, minDim * 0.75);
    vignette.addColorStop(0, toRgba('#ffffff', burst * 0.5));
    vignette.addColorStop(0.5, `rgba(0,0,0,${clamp01(coil * 0.35)})`);
    vignette.addColorStop(1, `rgba(0,0,0,${clamp01(0.2 + coil * 0.5)})`);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);

    // ── Coil rings: tighten/spin faster as smoothed loudness rises ─────────────
    const ringCount = 3;
    for (let i = 0; i < ringCount; i++) {
      if (coil <= 0.01) break;
      const t = i / ringCount;
      const radius = minDim * (0.42 - t * 0.1) * (1 - coil * 0.5);
      const color = paletteColor(palette, this.hitCount + i, fallback);
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, radius), this.phase + t * 2, this.phase + t * 2 + Math.PI * 1.6);
      ctx.strokeStyle = toRgba(color, clamp01(0.15 + coil * 0.55));
      ctx.lineWidth = minDim * (0.003 + coil * 0.004);
      ctx.stroke();
    }

    // ── Burst shockwave: expansion = 1 - burst, alpha = burst ───────────────────
    if (burst > 0.01) {
      const expansion = 1 - burst;
      const radius = minDim * (0.08 + expansion * 0.6);
      const color = paletteColor(palette, this.hitCount, fallback);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = toRgba(color, clamp01(burst));
      ctx.lineWidth = minDim * 0.012 * burst + 1;
      ctx.shadowBlur = minDim * 0.03 * burst;
      ctx.shadowColor = toRgba(color, burst);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // ── Core: smooth continuous breathing from raw crossing level, punched by burst ──
    const breathing = clamp01(crossingLevel);
    const coreColor = paletteColor(palette, this.hitCount, fallback);
    const coreR = minDim * (0.05 + breathing * 0.16 + burst * 0.14);
    const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, coreR));
    core.addColorStop(0, toRgba('#ffffff', 0.55 + breathing * 0.3 + burst * 0.15));
    core.addColorStop(0.55, toRgba(coreColor, 0.35 + breathing * 0.35 + burst * 0.4));
    core.addColorStop(1, toRgba(coreColor, 0));
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, coreR), 0, Math.PI * 2);
    ctx.fillStyle = core;
    ctx.fill();

    // ── Sparks: kick/snare/hat ambient layer + the burst explosion ─────────────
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
    burstDecaySec: {
      type: 'number',
      label: { en: 'Burst decay (s)', ru: 'Затухание взрыва (с)' },
      default: 0.8,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
    coilAmount: {
      type: 'number',
      label: { en: 'Coil amount', ru: 'Скручивание' },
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
  },
} satisfies EffectDefinition;
