import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

const TWO_PI = Math.PI * 2;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function clamp01(v: number): number {
  return clamp(v, 0, 1);
}
function readNum(p: EffectParams, k: string, d: number): number {
  const v = p[k];
  return typeof v === 'number' && Number.isFinite(v) ? v : d;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '').padEnd(6, '0');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function paletteColor(palette: string[], t: number): [number, number, number] {
  const p = palette.length > 0 ? palette : ['#ff4488', '#4488ff', '#44ff88'];
  if (p.length === 1) return hexToRgb(p[0] ?? '#ffffff');
  const u = ((t % 1) + 1) % 1;
  const s = u * (p.length - 1);
  const i = Math.floor(s);
  const f = s - i;
  const a = hexToRgb(p[i] ?? '#ffffff');
  const b = hexToRgb(p[Math.min(i + 1, p.length - 1)] ?? '#ffffff');
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

type ResolvedP = {
  folds: number;
  reactivity: number;
  speed: number;
  thickness: number;
  brightness: number;
};

function resolve(p: EffectParams): ResolvedP {
  return {
    folds: clamp(Math.round(readNum(p, 'folds', 6)), 3, 12),
    reactivity: clamp(readNum(p, 'reactivity', 1.0), 0, 2),
    speed: clamp(readNum(p, 'speed', 0.5), 0, 2),
    thickness: clamp(readNum(p, 'thickness', 1.0), 0.3, 3),
    brightness: clamp(readNum(p, 'brightness', 1.0), 0.2, 2),
  };
}

export class MandalaEffect extends BaseEffect {
  readonly name = 'Mandala';

  private phase = 0;
  private advancedInTick = false;

  tick(data: AudioData, _w: number, _h: number, _pal: string[], params: EffectParams = {}): void {
    this.advance(data, resolve(params));
    this.advancedInTick = true;
  }

  getState(): EffectState {
    return { phase: this.phase };
  }

  setState(s: EffectState): void {
    if (typeof s.phase === 'number' && Number.isFinite(s.phase)) this.phase = s.phase;
    this.advancedInTick = false;
  }

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: EffectParams = {},
  ): void {
    const p = resolve(params);
    if (!this.advancedInTick) this.advance(data, p);
    this.advancedInTick = false;

    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const maxR = minDim * 0.46;

    const folds = p.folds;
    const foldAngle = TWO_PI / folds;

    const bands = data.octaveBands;
    const wf = data.waveform;
    const energy = clamp01(data.energySmoothed);
    const beat =
      clamp01(data.beatStrength) * Math.exp(-clamp(data.timeSinceLastBeat, 0, 5000) / 200);
    const kick = clamp01(data.kick);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';

    // ── Layer 1: Spectrum rings ───────────────────────────────────────────────
    // Each of the 30 octave bands becomes a concentric arc rotated `folds` times.
    const nBands = bands.length;
    for (let bi = 0; bi < nBands; bi++) {
      const t = bi / (nBands - 1);
      const amp = clamp01(bands[bi] ?? 0);
      if (amp < 0.025) continue;

      const r = maxR * (0.16 + t * 0.80) * (1 + beat * 0.07);
      const [r0, g0, b0] = paletteColor(palette, t);
      const alpha = clamp01((amp * 0.38 + beat * 0.10) * p.brightness);
      const lw = minDim * (0.0012 + amp * 0.005 * p.thickness);

      ctx.lineWidth = lw;

      for (let fi = 0; fi < folds; fi++) {
        const baseAngle = fi * foldAngle + this.phase;
        // Each arc covers slightly less than one full sector so the gaps between
        // sectors remain visible, giving the mandala its segmented look.
        const arcHalf = foldAngle * 0.46;

        ctx.beginPath();
        ctx.arc(0, 0, r, baseAngle - arcHalf, baseAngle + arcHalf);
        ctx.strokeStyle = `rgba(${r0},${g0},${b0},${alpha})`;
        ctx.stroke();
      }
    }

    // ── Layer 2: Waveform petals ──────────────────────────────────────────────
    // The full waveform is distributed across all folds. Each fold gets its own
    // slice of audio, mirrored on alternate folds so adjacent petals connect
    // smoothly — the classic kaleidoscope seam effect.
    const SAMPLES = 80;
    const baseR = maxR * (0.22 + kick * 0.06 + beat * 0.05);
    const deviation = maxR * 0.22 * p.reactivity;
    const [wr, wg, wb] = paletteColor(palette, (0.08 + energy * 0.28) % 1);
    const wAlpha = clamp01((0.12 + energy * 0.22 + beat * 0.18) * p.brightness);
    const wLW = minDim * (0.0018 + kick * 0.003 * p.thickness);

    for (let fi = 0; fi < folds; fi++) {
      // Each fold maps a distinct section of the waveform.
      const wfSliceStart = Math.floor((fi / folds) * wf.length);
      const wfSliceLen = Math.floor(wf.length / folds);

      ctx.save();
      // Slightly different angular speed from the spectrum rings creates a
      // slow, organic "breathing" feel as the two layers drift relative to each other.
      ctx.rotate(fi * foldAngle + this.phase * 0.93);
      if (fi % 2 === 1) ctx.scale(1, -1);

      ctx.beginPath();
      for (let si = 0; si <= SAMPLES; si++) {
        const angle = (si / SAMPLES - 0.5) * foldAngle;
        const wIdx = wfSliceStart + Math.round((si / SAMPLES) * (wfSliceLen - 1));
        const r = baseR + (wf[wIdx] ?? 0) * deviation;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (si === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.strokeStyle = `rgba(${wr},${wg},${wb},${wAlpha})`;
      ctx.lineWidth = wLW;
      ctx.stroke();
      ctx.restore();
    }

    // ── Layer 3: Centre glow ──────────────────────────────────────────────────
    const coreAmp = clamp01(data.bass + beat * 0.4);
    if (coreAmp > 0.04) {
      const cR = maxR * (0.07 + coreAmp * 0.07);
      const [cr, cg, cb] = paletteColor(palette, 0);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, cR);
      g.addColorStop(0, `rgba(${cr},${cg},${cb},${clamp01(coreAmp * 0.55 * p.brightness)})`);
      g.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, cR, 0, TWO_PI);
      ctx.fill();
    }

    ctx.restore();
  }

  private advance(data: AudioData, p: ResolvedP): void {
    const dt = clamp(data.deltaTime ?? 1 / 60, 0.001, 0.1);
    const e = clamp01(data.energySmoothed);
    const beat =
      clamp01(data.beatStrength) * Math.exp(-clamp(data.timeSinceLastBeat, 0, 5000) / 300);
    this.phase += dt * p.speed * (0.07 + e * 0.13 + beat * 0.20);
  }
}

export const mandalaEffectDefinition = {
  ctor: MandalaEffect,
  icon: '❋',
  label: { en: 'Mandala', ru: 'Мандала' },
  audioBias: { bassBoost: 1.05, trebleBoost: 0.95, speed: 0.75 },
  stateful: true,
  usesSpectrum: true,
  spectrumCommonDefaults: {
    floorCut: 0.4,
    power: 1.6,
    amplitude: 1.1,
  },
  params: {
    folds: {
      type: 'number',
      label: { en: 'Symmetry folds', ru: 'Осей симметрии' },
      default: 6,
      min: 3,
      max: 12,
      step: 1,
    },
    reactivity: {
      type: 'number',
      label: { en: 'Reactivity', ru: 'Реактивность' },
      default: 1.0,
      min: 0,
      max: 2,
      step: 0.05,
    },
    speed: {
      type: 'number',
      label: { en: 'Rotation speed', ru: 'Скорость вращения' },
      default: 0.5,
      min: 0,
      max: 2,
      step: 0.05,
    },
    thickness: {
      type: 'number',
      label: { en: 'Line thickness', ru: 'Толщина линий' },
      default: 1.0,
      min: 0.3,
      max: 3,
      step: 0.1,
    },
    brightness: {
      type: 'number',
      label: { en: 'Brightness', ru: 'Яркость' },
      default: 1.0,
      min: 0.2,
      max: 2,
      step: 0.05,
    },
  },
} satisfies EffectDefinition;
