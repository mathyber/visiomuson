import { BaseEffect, type EffectParams, type EffectState } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import { resolveCrossings, toRgba } from '../renderUtils.js';

const TWO_PI = Math.PI * 2;
const BASE_ROT_SPEED = TWO_PI / 1.8; // rad/sec at rotationSpeed=1 (~33⅓ RPM feel)
const ARM_HALF_SWEEP_SEC = 70; // seconds for the needle to creep from outer edge to label
// Pivot position and arm length, as a fraction of diskR. A real tonearm has a FIXED
// length and swings around a fixed pivot — the needle traces an arc, it doesn't slide
// in and out on a stick. See armSwingDelta() for how the sweep angles are derived.
// Chosen so the pivot-to-origin distance is slightly more than ARM_LENGTH: swinging the
// arm all the way to delta=0 brings the needle almost exactly to the disk centre, and
// distance-from-centre increases *monotonically* as delta grows from there — no risk of
// bulging past the target radius partway through a sweep (see armSwingDelta's docs).
const ARM_PIVOT_X = 1.3;
const ARM_PIVOT_Y = -0.2;
const ARM_LENGTH = 1.3;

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

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '').padEnd(6, '0');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return rgbToHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

/**
 * How far (in radians, 0..PI) the arm must swing away from pointing straight at the
 * disk centre so its tip lands at `targetR` from the centre. Law-of-cosines solve with
 * a single unsigned answer — distance-from-centre is strictly increasing as this delta
 * grows from 0 to PI, so linearly interpolating delta between two target radii can never
 * overshoot past either one (unlike solving for the absolute angle, which has two
 * branches and no guarantee the "wrong" one isn't picked partway through a sweep).
 */
function armSwingDelta(pivotDist: number, armLength: number, targetR: number): number {
  const cosVal = clamp(
    (pivotDist * pivotDist + armLength * armLength - targetR * targetR) / (2 * pivotDist * armLength),
    -1, 1,
  );
  return Math.acos(cosVal);
}

export class VinylTurntableEffect extends BaseEffect {
  readonly name = 'Vinyl Turntable';

  private rotation = 0;
  private wobblePhase = 0;
  private wobbleEnergy = 0; // decaying scratch kick, 0..1
  private prevActive = false;
  private shinePhase = 0;
  private playElapsed = 0;

  private resolveParams(params: EffectParams) {
    return {
      sources: (params.crossingSources as number[] | undefined) ?? [],
      rotationSpeed: clamp(numParam(params, 'rotationSpeed', 1), 0.2, 3),
      audioSpeedBoost: clamp(numParam(params, 'audioSpeedBoost', 0.4), 0, 2),
      grooveCount: clamp(Math.round(numParam(params, 'grooveCount', 46)), 20, 80),
      labelSize: clamp(numParam(params, 'labelSize', 0.28), 0.15, 0.4),
      wobbleOnHits: typeof params.wobbleOnHits === 'boolean' ? params.wobbleOnHits : true,
      wobbleStrength: clamp01(numParam(params, 'wobbleStrength', 0.4)),
      shineGlow: clamp(numParam(params, 'shineGlow', 1), 0, 2),
      vinylTint: clamp01(numParam(params, 'vinylTint', 0.15)),
      showTonearm: typeof params.showTonearm === 'boolean' ? params.showTonearm : true,
    };
  }

  private step(dt: number, data: AudioData, p: ReturnType<VinylTurntableEffect['resolveParams']>): void {
    const { active } = resolveCrossings(data, p.sources);
    if (p.wobbleOnHits && active && !this.prevActive) {
      this.wobbleEnergy = 1;
      this.wobblePhase = 0;
    }
    this.prevActive = active;
    this.wobbleEnergy *= Math.exp(-6 * dt);
    this.wobblePhase += dt * 14;

    const energy = clamp01(data.energySmoothed ?? 0);
    this.rotation += dt * BASE_ROT_SPEED * p.rotationSpeed * (1 + energy * p.audioSpeedBoost);
    this.shinePhase += dt * 0.15;
    this.playElapsed += dt;
  }

  override tick(data: AudioData, _w: number, _h: number, _pal: string[], params?: EffectParams): void {
    const dt = clamp(data.deltaTime || 1 / 30, 1 / 240, 0.2);
    this.step(dt, data, this.resolveParams(params ?? {}));
  }

  override getState(): EffectState {
    return {
      rotation: this.rotation,
      wobblePhase: this.wobblePhase,
      wobbleEnergy: this.wobbleEnergy,
      prevActive: this.prevActive,
      shinePhase: this.shinePhase,
      playElapsed: this.playElapsed,
    };
  }

  override setState(state: EffectState): void {
    if (typeof state.rotation === 'number') this.rotation = state.rotation;
    if (typeof state.wobblePhase === 'number') this.wobblePhase = state.wobblePhase;
    if (typeof state.wobbleEnergy === 'number') this.wobbleEnergy = clamp01(state.wobbleEnergy);
    if (typeof state.prevActive === 'boolean') this.prevActive = state.prevActive;
    if (typeof state.shinePhase === 'number') this.shinePhase = state.shinePhase;
    if (typeof state.playElapsed === 'number') this.playElapsed = state.playElapsed;
  }

  private drawTonearm(
    ctx: Ctx2D,
    diskR: number,
    minDim: number,
    data: AudioData,
    p: ReturnType<VinylTurntableEffect['resolveParams']>,
  ): void {
    const pivot = { x: diskR * ARM_PIVOT_X, y: diskR * ARM_PIVOT_Y };
    const armLength = diskR * ARM_LENGTH;
    const pivotDist = Math.hypot(pivot.x, pivot.y);
    const baseAngle = Math.atan2(-pivot.y, -pivot.x); // direction from the pivot straight at the disk centre
    // Comfortably inside the grooved band (which is drawn out to diskR*0.94) — resting
    // exactly on the groove edge left no margin, so small rendering offsets (headshell
    // overhang, jitter) could make the needle look like it's sitting past the last groove.
    const deltaOuter = armSwingDelta(pivotDist, armLength, diskR * 0.85);
    const deltaInner = armSwingDelta(pivotDist, armLength, diskR * p.labelSize * 1.15);

    const creepT = (1 - Math.cos((this.playElapsed * TWO_PI) / (2 * ARM_HALF_SWEEP_SEC))) / 2;
    const bassJitter = clamp01(data.bass ?? 0) * 0.02;
    const jitterAngle = Math.sin(this.playElapsed * 23) * bassJitter + Math.sin(this.wobblePhase) * this.wobbleEnergy * 0.06;
    const delta = deltaOuter + (deltaInner - deltaOuter) * creepT;
    const angle = baseAngle + delta + jitterAngle;
    const contact = { x: pivot.x + Math.cos(angle) * armLength, y: pivot.y + Math.sin(angle) * armLength };

    const armColor = '#d8d8dc';
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.strokeStyle = toRgba(armColor, 0.9);
    ctx.lineWidth = Math.max(1.5, minDim * 0.005);
    ctx.beginPath();
    ctx.moveTo(pivot.x, pivot.y);
    ctx.lineTo(contact.x, contact.y);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(pivot.x, pivot.y, minDim * 0.018, 0, TWO_PI);
    ctx.fillStyle = toRgba(armColor, 0.95);
    ctx.fill();

    const dirX = contact.x - pivot.x, dirY = contact.y - pivot.y;
    const headAngle = Math.atan2(dirY, dirX);
    const headLen = minDim * 0.03, headW = minDim * 0.013;
    ctx.save();
    ctx.translate(contact.x, contact.y);
    ctx.rotate(headAngle);
    // Stylus (the actual playing tip) sits exactly at `contact` — the headshell body
    // trails backward toward the pivot, so nothing visually overshoots past the target radius.
    ctx.fillStyle = toRgba('#161616', 0.95);
    ctx.fillRect(-headLen, -headW / 2, headLen, headW);
    ctx.restore();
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
    this.step(dt, data, p);

    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const diskR = minDim * 0.42;

    const labelColor = getPaletteColor(palette, 0, '#e0455c');
    const tickColor = getPaletteColor(palette, 1, '#ffffff');
    const diskColor = mixHex('#050505', labelColor, p.vinylTint * 0.6);
    const wobbleOffset = Math.sin(this.wobblePhase) * this.wobbleEnergy * p.wobbleStrength * 0.35;
    const renderRotation = this.rotation + wobbleOffset;

    ctx.save();
    ctx.translate(cx, cy);

    ctx.beginPath();
    ctx.arc(0, 0, diskR, 0, TWO_PI);
    ctx.fillStyle = diskColor;
    ctx.fill();

    ctx.save();
    ctx.rotate(renderRotation);

    const labelR = diskR * p.labelSize;
    const grooveInner = labelR * 1.1;
    for (let i = 0; i < p.grooveCount; i++) {
      const t = i / Math.max(1, p.grooveCount - 1);
      const r = grooveInner + t * (diskR * 0.94 - grooveInner);
      const shade = 0.05 + 0.045 * ((i % 4) / 3);
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TWO_PI);
      ctx.strokeStyle = toRgba('#ffffff', shade);
      ctx.lineWidth = Math.max(0.4, minDim * 0.0006);
      ctx.stroke();
    }

    const labelGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, labelR);
    labelGrad.addColorStop(0, mixHex(labelColor, '#ffffff', 0.25));
    labelGrad.addColorStop(1, labelColor);
    ctx.beginPath();
    ctx.arc(0, 0, labelR, 0, TWO_PI);
    ctx.fillStyle = labelGrad;
    ctx.fill();

    const tickCount = 20;
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * TWO_PI;
      const r0 = labelR * 0.78, r1 = labelR * 0.92;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.strokeStyle = toRgba(tickColor, 0.5);
      ctx.lineWidth = Math.max(0.5, minDim * 0.0012);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(0, 0, diskR * 0.018, 0, TWO_PI);
    ctx.fillStyle = '#000000';
    ctx.fill();

    ctx.restore(); // undo disk rotation

    if (p.shineGlow > 0) {
      ctx.save();
      ctx.rotate(this.shinePhase + wobbleOffset);
      ctx.globalCompositeOperation = 'lighter';
      const shineGrad = ctx.createLinearGradient(-diskR, 0, diskR, 0);
      shineGrad.addColorStop(0, 'rgba(255,255,255,0)');
      shineGrad.addColorStop(0.47, 'rgba(255,255,255,0)');
      shineGrad.addColorStop(0.5, `rgba(255,255,255,${(0.12 * p.shineGlow).toFixed(3)})`);
      shineGrad.addColorStop(0.53, 'rgba(255,255,255,0)');
      shineGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.beginPath();
      ctx.arc(0, 0, diskR, 0, TWO_PI);
      ctx.fillStyle = shineGrad;
      ctx.fill();
      ctx.restore();
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    ctx.arc(0, 0, diskR, 0, TWO_PI);
    ctx.strokeStyle = toRgba('#ffffff', 0.08);
    ctx.lineWidth = Math.max(1, minDim * 0.002);
    ctx.stroke();

    if (p.showTonearm) this.drawTonearm(ctx, diskR, minDim, data, p);

    ctx.restore();
  }
}

export const vinylTurntableEffectDefinition = {
  ctor: VinylTurntableEffect,
  icon: '💿',
  label: { en: 'Vinyl Turntable', ru: 'Виниловый проигрыватель' },
  category: 'geometry',
  audioBias: { bassBoost: 1.1, trebleBoost: 0.6, speed: 0.9 },
  stateful: true,
  params: {
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation speed', ru: 'Скорость вращения' },
      default: 1,
      min: 0.2,
      max: 3,
      step: 0.05,
    },
    audioSpeedBoost: {
      type: 'number',
      label: { en: 'Speed (audio)', ru: 'Скорость (аудио)' },
      default: 0.4,
      min: 0,
      max: 2,
      step: 0.05,
    },
    grooveCount: {
      type: 'number',
      label: { en: 'Grooves', ru: 'Бороздок' },
      default: 46,
      min: 20,
      max: 80,
      step: 2,
    },
    labelSize: {
      type: 'number',
      label: { en: 'Label size', ru: 'Размер лейбла' },
      default: 0.28,
      min: 0.15,
      max: 0.4,
      step: 0.01,
    },
    wobbleOnHits: {
      type: 'boolean',
      label: { en: 'Scratch on hits', ru: 'Скретч на ударах' },
      default: true,
    },
    wobbleStrength: {
      type: 'number',
      label: { en: 'Scratch strength', ru: 'Сила скретча' },
      default: 0.4,
      min: 0,
      max: 1,
      step: 0.02,
    },
    shineGlow: {
      type: 'number',
      label: { en: 'Vinyl shine', ru: 'Блеск винила' },
      default: 1,
      min: 0,
      max: 2,
      step: 0.05,
    },
    vinylTint: {
      type: 'number',
      label: { en: 'Colored vinyl tint', ru: 'Оттенок винила' },
      default: 0.15,
      min: 0,
      max: 1,
      step: 0.02,
    },
    showTonearm: {
      type: 'boolean',
      label: { en: 'Show tonearm', ru: 'Показывать тонарм' },
      default: true,
    },
  },
} satisfies EffectDefinition;
