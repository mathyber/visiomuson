import { BaseEffect, type EffectParams } from './BaseEffect.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';
import type { EffectDefinition } from './definitions.js';

const FALL_SPEED = 0.5;
const BRANCH_COUNT = 6;

type BranchDir = { cosA: number; sinA: number; cosPlus: number; sinPlus: number; cosMinus: number; sinMinus: number };

/** Unit direction vectors for each of the 6 branches (main tip + both ±15° side-tick
 * directions), computed once at module load — every flake's branches point the same way,
 * only `size` differs, so there's no reason to re-derive these with Math.cos/sin per flake.
 * The ±15° directions come from the angle-sum identity instead of a second trig call. */
const BRANCH_DIRS: BranchDir[] = Array.from({ length: BRANCH_COUNT }, (_, br) => {
  const angle = (br * Math.PI) / 3;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const cos15 = Math.cos(Math.PI / 12);
  const sin15 = Math.sin(Math.PI / 12);
  return {
    cosA,
    sinA,
    cosPlus: cosA * cos15 - sinA * sin15,
    sinPlus: sinA * cos15 + cosA * sin15,
    cosMinus: cosA * cos15 + sinA * sin15,
    sinMinus: sinA * cos15 - cosA * sin15,
  };
});

function randSeed(seed: number): number {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.substring(0, 2), 16) || 0,
    g: parseInt(clean.substring(2, 4), 16) || 0,
    b: parseInt(clean.substring(4, 6), 16) || 0,
  };
}

export class FrostWebEffect extends BaseEffect {
  readonly name = 'Frost Web';

  private elapsedSec = 0;

  draw(ctx: Ctx2D, data: AudioData, width: number, height: number, palette: string[], params: EffectParams = {}): void {
    const snowflakeCount = typeof params.snowflakeCount === 'number' ? params.snowflakeCount : 500;
    const maxSize = (typeof params.maxSize === 'number' ? params.maxSize : 20) * (Math.min(width, height) / 1080);
    const rotationSpeed = typeof params.rotationSpeed === 'number' ? params.rotationSpeed : 1;

    const { r, g, b } = hexToRgb(palette[0] ?? '#ffffff');
    // shadowColor never varies within a frame (fixed r/g/b, constant 0.7 alpha) — build the
    // string once instead of re-templating it for every flake.
    const shadowColorStr = `rgba(${r},${g},${b},0.7)`;

    this.elapsedSec += Math.max(1 / 240, Math.min(0.1, data.deltaTime || 1 / 30));
    const time = this.elapsedSec;

    // Any point farther than the canvas diagonal from wherever a flake's origin is will be off
    // -canvas no matter the direction, so this is a hard, exact ceiling — clamping to it can't
    // change a single visible pixel. It exists because `branchLength` below grows with size² (a
    // quirk of the original formula, kept as-is), which sends the branch side-ticks' endpoint
    // coordinates into the thousands at large `maxSize` — still invisible past the edge, but the
    // shadow/stroke rasterizer still has to chew through that inflated bounding box every frame
    // for every flake unless it's capped here.
    const overflowCap = Math.hypot(width, height);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = shadowColorStr;

    for (let i = 0; i < snowflakeCount; i++) {
      // Each snowflake gets stable-per-index pseudo-randomness via a sine-based hash of its seed.
      const seed = i * 123.456 + time;
      const x = randSeed(seed) * width;
      const y = ((randSeed(seed + 1) + time * FALL_SPEED * (0.5 + randSeed(seed + 2))) * height) % height;
      const size = (0.5 + randSeed(seed + 3)) * maxSize;
      const rotation = (time * rotationSpeed * (0.5 + randSeed(seed + 4))) % (2 * Math.PI);

      // setTransform replaces save()+translate()+rotate()+...+restore() — same resulting matrix
      // for this flake's local coordinates, but skips snapshotting/restoring the entire canvas
      // state (fillStyle, shadow, clip, etc.) 500 times a frame just to isolate a transform.
      const cr = Math.cos(rotation);
      const sr = Math.sin(rotation);
      ctx.setTransform(cr, sr, -sr, cr, x, y);

      ctx.lineWidth = Math.max(1, size * 0.07);
      ctx.strokeStyle = `rgba(${r},${g},${b},${0.7 + 0.3 * Math.sin(seed + time)})`;
      ctx.fillStyle = `rgba(${r},${g},${b},${0.15 + 0.25 * Math.cos(seed + time * 1.3)})`;
      ctx.shadowBlur = size * 0.5;

      // 6-branch snowflake, each branch with two side ticks. Direction vectors come from the
      // BRANCH_DIRS cache — only the size-derived radii below are computed per flake, so this
      // loop does zero Math.cos/sin calls (was 10 per branch before).
      const branchLength = size * 0.3;
      const rTip = size;
      const rInner1 = size * 0.3;
      const rOuter1 = Math.min(size * (0.3 + branchLength), overflowCap);
      const rInner2 = size * 0.5;
      const rOuter2 = Math.min(size * (0.5 + branchLength), overflowCap);
      ctx.beginPath();
      for (let br = 0; br < BRANCH_COUNT; br++) {
        const { cosA, sinA, cosPlus, sinPlus, cosMinus, sinMinus } = BRANCH_DIRS[br];
        ctx.moveTo(0, 0);
        ctx.lineTo(rTip * cosA, rTip * sinA);

        ctx.moveTo(rInner1 * cosA, rInner1 * sinA);
        ctx.lineTo(rOuter1 * cosPlus, rOuter1 * sinPlus);
        ctx.moveTo(rInner2 * cosA, rInner2 * sinA);
        ctx.lineTo(rOuter2 * cosMinus, rOuter2 * sinMinus);
      }
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, size * 0.15, 0, 2 * Math.PI);
      ctx.fill();
    }

    ctx.restore();
  }
}

export const frostWebEffectDefinition = {
  ctor: FrostWebEffect,
  icon: '❄',
  label: { en: 'Frost Web', ru: 'Морозная паутина' },
  category: 'weather',
  fullscreen: true,
  adminOnly: true, // parked — not yet a convincing "snow" effect, revisit later
  audioBias: { bassBoost: 0.5, trebleBoost: 0.5, speed: 1.0 },
  defaultPalette: ['#ffffff'],
  params: {
    snowflakeCount: {
      type: 'number',
      label: { en: 'Snowflake Count', ru: 'Количество снежинок' },
      default: 500,
      min: 50,
      max: 500,
      step: 10,
    },
    maxSize: {
      type: 'number',
      label: { en: 'Max Size', ru: 'Максимальный размер' },
      default: 20,
      min: 5,
      max: 50,
      step: 1,
    },
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation Speed', ru: 'Скорость вращения' },
      default: 1,
      min: 0,
      max: 10,
      step: 0.1,
    },
  },
} satisfies EffectDefinition;
