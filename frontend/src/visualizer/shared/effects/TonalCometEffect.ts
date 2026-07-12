import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { toRgba } from '../renderUtils.js';

/**
 * A single glowing comet tracking the detected musical note — built on the
 * AudioData fields no other effect touches: pitch tracking (pitchHz/
 * pitchClass/pitchConfidence) and transient density (transientRate).
 * Never freezes: without a confident pitch lock it keeps drifting instead of
 * sitting still, so there's always motion to look at.
 */

const TWO_PI = Math.PI * 2;
const TICK_COUNT = 12;
const TRAIL_LENGTH = 26;
const RADIUS_MIN_FRAC = 0.3;
const RADIUS_MAX_FRAC = 0.66;

type TrailPoint = { angle: number; radius: number };
type Rgb = { r: number; g: number; b: number };

type ResolvedParams = {
  cometSize: number;
  confidenceThreshold: number;
  trailIntensity: number;
};

function resolveParams(params: EffectParams): ResolvedParams {
  return {
    cometSize: clamp(readNum(params, 'cometSize', 1), 0.5, 2.5),
    confidenceThreshold: clamp(readNum(params, 'confidenceThreshold', 0.35), 0.05, 0.9),
    trailIntensity: clamp(readNum(params, 'trailIntensity', 1), 0, 2),
  };
}

function readNum(params: EffectParams, key: string, fallback: number): number {
  const v = params[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function num(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

/** Shortest signed angular distance from `current` to `target`, in (-PI, PI]. */
function angleDiff(target: number, current: number): number {
  let d = (target - current) % TWO_PI;
  if (d > Math.PI) d -= TWO_PI;
  if (d < -Math.PI) d += TWO_PI;
  return d;
}

function parseHexColor(color: string): Rgb {
  const hex = color.trim().replace('#', '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
  if (full.length !== 6 || /[^0-9a-f]/i.test(full)) return { r: 255, g: 255, b: 255 };
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function rgbToCss(c: Rgb, alpha: number): string {
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${clamp(alpha, 0, 1)})`;
}

function getPaletteColor(palette: string[], index: number, fallback: string): string {
  if (palette.length === 0) return fallback;
  const i = ((Math.trunc(index) % palette.length) + palette.length) % palette.length;
  return palette[i];
}

export class TonalCometEffect extends BaseEffect {
  readonly name = 'Tonal Comet';

  private angle = -Math.PI / 2;
  private radiusFrac = 0.5;
  private targetRadiusFrac = 0.5;
  private lock = 0;
  private idlePhase = 0;
  private color: Rgb = { r: 255, g: 255, b: 255 };
  private trail: TrailPoint[] = [];
  private stateAdvancedInTick = false;

  override reseedFromLayerKey(_layerKey: string): void {
    this.trail = [];
  }

  tick(data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    this.advanceState(data, width, height, palette, params);
    this.stateAdvancedInTick = true;
  }

  getState(): EffectState {
    return {
      angle: this.angle,
      radiusFrac: this.radiusFrac,
      targetRadiusFrac: this.targetRadiusFrac,
      lock: this.lock,
      idlePhase: this.idlePhase,
      color: { ...this.color },
      trail: this.trail.map((t) => ({ ...t })),
    };
  }

  setState(state: EffectState): void {
    if (typeof state.angle === 'number') this.angle = state.angle;
    if (typeof state.radiusFrac === 'number') this.radiusFrac = state.radiusFrac;
    if (typeof state.targetRadiusFrac === 'number') this.targetRadiusFrac = state.targetRadiusFrac;
    if (typeof state.lock === 'number') this.lock = clamp01(state.lock);
    if (typeof state.idlePhase === 'number') this.idlePhase = state.idlePhase;
    const incomingColor = state.color as Rgb | undefined;
    if (incomingColor && typeof incomingColor.r === 'number') this.color = { ...incomingColor };
    const incomingTrail = state.trail as TrailPoint[] | undefined;
    if (Array.isArray(incomingTrail)) this.trail = incomingTrail.map((t) => ({ ...t }));
    this.stateAdvancedInTick = false;
  }

  private advanceState(data: AudioData, _width: number, _height: number, palette: string[], params: EffectParams): void {
    const dt = clamp(data.deltaTime ?? 1 / 30, 0, 0.2);
    const dtScale = dt * 60; // normalise to a 60fps baseline, like the other stateful effects

    const pitchClass = Math.round(num(data.pitchClass, -1));
    const pitchHz = num(data.pitchHz, 0);
    const pitchConfidence = clamp01(num(data.pitchConfidence));
    const settings = resolveParams(params);

    this.idlePhase += dtScale * 0.02;

    const confident = pitchClass >= 0 && pitchClass < TICK_COUNT && pitchConfidence >= settings.confidenceThreshold;
    if (confident) {
      // Locked onto a note: chase its position on the chromatic wheel.
      const noteAngle = -Math.PI / 2 + (pitchClass / TICK_COUNT) * TWO_PI;
      this.angle += angleDiff(noteAngle, this.angle) * clamp(0.16 * dtScale, 0, 1);
      if (pitchHz > 20) {
        const octaves = clamp01(Math.log2(pitchHz / 55) / 5);
        this.targetRadiusFrac = RADIUS_MIN_FRAC + octaves * (RADIUS_MAX_FRAC - RADIUS_MIN_FRAC);
      }
    } else {
      // No confident lock: keep drifting instead of freezing in place.
      this.angle += 0.01 * dtScale;
    }
    this.radiusFrac += (this.targetRadiusFrac - this.radiusFrac) * clamp(0.06 * dtScale, 0, 1);

    const lockTarget = confident ? 1 : 0.3 + pitchConfidence * 0.5;
    this.lock += (lockTarget - this.lock) * clamp(0.14 * dtScale, 0, 1);

    // Smoothly cross-fade toward the current note's palette color instead of hard-cutting.
    const targetHex = getPaletteColor(palette, pitchClass >= 0 ? pitchClass : 0, '#ffffff');
    const targetColor = parseHexColor(targetHex);
    const colorBlend = clamp(0.08 * dtScale, 0, 1);
    this.color = {
      r: this.color.r + (targetColor.r - this.color.r) * colorBlend,
      g: this.color.g + (targetColor.g - this.color.g) * colorBlend,
      b: this.color.b + (targetColor.b - this.color.b) * colorBlend,
    };

    // Trail: always record the head's path, so motion is visible even while idling.
    this.trail.push({ angle: this.angle, radius: this.radiusFrac });
    if (this.trail.length > TRAIL_LENGTH) this.trail.shift();
  }

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    if (!this.stateAdvancedInTick) {
      this.advanceState(data, width, height, palette, params);
    }
    this.stateAdvancedInTick = false;
    const settings = resolveParams(params);

    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const transientRate = clamp01(num(data.transientRate));

    ctx.fillStyle = '#00000000';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Tail: a tapering, fading streak through the comet's recent path.
    const trailAlpha = 0.5 * settings.trailIntensity;
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1];
      const b = this.trail[i];
      const t = i / this.trail.length;
      const ax = cx + Math.cos(a.angle) * a.radius * minDim;
      const ay = cy + Math.sin(a.angle) * a.radius * minDim;
      const bx = cx + Math.cos(b.angle) * b.radius * minDim;
      const by = cy + Math.sin(b.angle) * b.radius * minDim;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.strokeStyle = rgbToCss(this.color, t * t * trailAlpha);
      ctx.lineWidth = minDim * 0.018 * settings.cometSize * t;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Comet head: soft halo + bright core, always at least dimly visible.
    // Position matches the trail's last recorded point exactly (no extra wobble),
    // otherwise the tail visibly detaches from the head at small comet sizes.
    const headAngle = this.angle;
    const headRadius = this.radiusFrac * minDim;
    const headX = cx + Math.cos(headAngle) * headRadius;
    const headY = cy + Math.sin(headAngle) * headRadius;
    const breathe = 1 + Math.sin(this.idlePhase * 0.6) * 0.06;
    const brightness = 0.35 + this.lock * 0.65 + transientRate * 0.25;
    const coreSize = minDim * 0.02 * settings.cometSize * breathe * (1 + this.lock * 0.35 + transientRate * 0.25);

    const glowR = coreSize * 4.5;
    const glow = ctx.createRadialGradient(headX, headY, 0, headX, headY, glowR);
    glow.addColorStop(0, rgbToCss(this.color, 0.85 * brightness));
    glow.addColorStop(0.5, rgbToCss(this.color, 0.3 * brightness));
    glow.addColorStop(1, rgbToCss(this.color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(headX, headY, glowR, 0, TWO_PI);
    ctx.fill();
    ctx.restore();

    // Core is drawn with normal (non-additive) compositing so it actually occludes
    // the trail's tip instead of just adding brightness on top of it — otherwise the
    // trail shows through the core once the layer's own opacity is turned down.
    ctx.fillStyle = toRgba('#ffffff', 0.7 + brightness * 0.3);
    ctx.beginPath();
    ctx.arc(headX, headY, coreSize, 0, TWO_PI);
    ctx.fill();
  }
}

export const tonalCometEffectDefinition = {
  ctor: TonalCometEffect,
  icon: '☄',
  label: { en: 'Tonal Comet', ru: 'Тональная комета' },
  category: 'light',
  audioBias: { bassBoost: 0.3, trebleBoost: 0.8, speed: 0.6 },
  stateful: true,
  params: {
    cometSize: {
      type: 'number',
      label: { en: 'Comet Size', ru: 'Размер кометы' },
      default: 1,
      min: 0.5,
      max: 2.5,
      step: 0.1,
    },
    confidenceThreshold: {
      type: 'number',
      label: { en: 'Note Lock Threshold', ru: 'Порог захвата ноты' },
      default: 0.35,
      min: 0.05,
      max: 0.9,
      step: 0.05,
    },
    trailIntensity: {
      type: 'number',
      label: { en: 'Trail Length', ru: 'Длина шлейфа' },
      default: 1,
      min: 0,
      max: 2,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
