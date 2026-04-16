import { BaseEffect } from './BaseEffect.js';
import type { EffectDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

// A ring that expands outward from the center on each sub-bass kick.
interface Ring {
  phase: number;    // 0-1 (0 = just born, 1 = fully expanded and gone)
  strength: number; // kick strength at spawn time
}

/**
 * Demonstrates every field added in the extended AudioData interface:
 *   subBass, presence, air, spectralCentroid, spectralFlux,
 *   energySmoothed, beatStrength, timeSinceLastBeat, beatPhase
 *
 * Visual zones:
 *   BG colour      ← spectralCentroid  (blue=bass-heavy, yellow=bright)
 *   BG brightness  ← energySmoothed
 *   Border flash   ← spectralFlux      (sharp attacks)
 *   White flash    ← beatStrength × exp(-timeSinceLastBeat/180)
 *   Expanding rings← subBass           (kick drum body)
 *   Centre orb     ← energySmoothed
 *   Clockface arc  ← beatPhase         (0→360° per beat, resets on beat)
 *   Side bars      ← presence          (2-5 kHz — vocals / guitar)
 *   Top sparkles   ← air               (10 kHz+)
 *   Left labels    ← live numeric readout of all new fields
 */
export class AudioFieldsDemoEffect extends BaseEffect {
  readonly name = 'Audio Fields Demo';

  private rings: Ring[] = [];
  private prevSubBass = 0;
  private frame = 0;

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
  ): void {
    const {
      subBass         = 0,
      presence        = 0,
      air             = 0,
      spectralCentroid = 0.5,
      spectralFlux    = 0,
      energySmoothed  = 0,
      beatStrength    = 0,
      timeSinceLastBeat = 999999,
      beatPhase       = 0,
      bpm             = 120,
      isBeat          = false,
    } = data;

    this.frame++;
    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);

    // ── 1. BACKGROUND ────────────────────────────────────────────
    // Hue: 240 (blue, bass-heavy) → 60 (yellow, bright/treble-heavy)
    const hue = 240 - spectralCentroid * 180;
    const bgLightness = 4 + energySmoothed * 18;
    ctx.fillStyle = `hsl(${hue}, 75%, ${bgLightness}%)`;
    ctx.fillRect(0, 0, width, height);

    // ── 2. SPECTRAL FLUX BORDER ───────────────────────────────────
    // Flashes white on sharp spectral attacks (snare, hi-hat, transients)
    if (spectralFlux > 0.06) {
      const a = Math.min(1, (spectralFlux - 0.06) / 0.3);
      ctx.strokeStyle = `rgba(255,255,255,${a * 0.85})`;
      ctx.lineWidth = 4 + spectralFlux * 24;
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.stroke();
    }

    // ── 3. BEAT DECAY FLASH ───────────────────────────────────────
    // White overlay that fades exponentially after each beat
    const beatDecay = beatStrength * Math.exp(-timeSinceLastBeat / 180);
    if (beatDecay > 0.005) {
      ctx.fillStyle = `rgba(255,255,255,${beatDecay * 0.45})`;
      ctx.fillRect(0, 0, width, height);
    }

    // ── 4. SUB-BASS EXPANDING RINGS ───────────────────────────────
    // Spawn a ring whenever the sub-bass energy spikes (kick drum body)
    if (subBass > 0.25 && subBass > this.prevSubBass * 1.25) {
      this.rings.push({ phase: 0, strength: subBass });
    }
    this.prevSubBass = subBass;

    this.rings = this.rings.filter(r => r.phase < 1);
    for (const ring of this.rings) {
      ring.phase += 0.022;
      const radius = minDim * 0.08 + ring.phase * minDim * 0.52;
      const alpha = (1 - ring.phase) * ring.strength * 0.9;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${hue + 50}, 100%, 72%, ${alpha})`;
      ctx.lineWidth = Math.max(1, 4 * (1 - ring.phase) * ring.strength);
      ctx.stroke();
    }

    // ── 5. ENERGY ORB ─────────────────────────────────────────────
    // Smooth central glow whose radius tracks energySmoothed
    const orbR = minDim * (0.04 + energySmoothed * 0.16);
    const orbGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, orbR);
    orbGrad.addColorStop(0,   `hsla(${hue + 30}, 100%, 92%, 0.95)`);
    orbGrad.addColorStop(0.5, `hsla(${hue + 30}, 100%, 65%, 0.55)`);
    orbGrad.addColorStop(1,   `hsla(${hue + 30}, 100%, 40%, 0)`);
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
    ctx.fill();

    // ── 6. BEAT PHASE ARC (clockface) ────────────────────────────
    // Sweeps 0→360° inside the current beat period and resets on each beat
    const arcR = minDim * 0.27;
    // Ghost track
    ctx.beginPath();
    ctx.arc(cx, cy, arcR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 3 + beatDecay * 5;
    ctx.stroke();
    // Live arc
    if (beatPhase > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, arcR, -Math.PI / 2, -Math.PI / 2 + beatPhase * Math.PI * 2);
      ctx.strokeStyle = palette[0] ?? `hsl(${hue + 120}, 100%, 70%)`;
      ctx.lineWidth = 3 + beatDecay * 5;
      ctx.stroke();
    }
    // Dot at current phase position
    const dotAngle = -Math.PI / 2 + beatPhase * Math.PI * 2;
    const dotX = cx + Math.cos(dotAngle) * arcR;
    const dotY = cy + Math.sin(dotAngle) * arcR;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 5 + beatDecay * 6, 0, Math.PI * 2);
    ctx.fillStyle = palette[0] ?? 'white';
    ctx.fill();

    // ── 7. PRESENCE SIDE BARS ────────────────────────────────────
    // Left/right vertical bars driven by vocals / guitar energy (2–5 kHz)
    const presenceH = presence * height * 0.55;
    const barW = Math.max(6, width * 0.022);
    ctx.fillStyle = `hsla(${hue + 90}, 85%, 65%, 0.75)`;
    ctx.fillRect(width * 0.05,        cy - presenceH / 2, barW, presenceH);
    ctx.fillRect(width * 0.95 - barW, cy - presenceH / 2, barW, presenceH);

    // ── 8. AIR SPARKLES ──────────────────────────────────────────
    // Deterministic dots along the top — density/brightness driven by 10 kHz+
    const sparkleCount = Math.floor(air * 80);
    for (let s = 0; s < sparkleCount; s++) {
      // Golden-ratio scatter + slow drift so sparkles move over time
      const x = ((s * 137.508 + this.frame * 1.7) % width + width) % width;
      const y = ((s * 97.3   + this.frame * 0.9) % (height * 0.14)) + height * 0.01;
      ctx.beginPath();
      ctx.arc(x, y, 1 + air * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${air * 0.85})`;
      ctx.fill();
    }

    // ── 9. LABELS / LIVE VALUE BARS ──────────────────────────────
    const fontSize = Math.max(9, Math.round(minDim * 0.020));
    ctx.font = `${fontSize}px monospace`;
    ctx.textBaseline = 'top';
    const lineH = fontSize * 1.55;

    const labels: Array<[string, number, boolean]> = [
      // [label, value, invertForBar]
      ['bpm             ', bpm,               false],
      ['subBass         ', subBass,           false],
      ['presence        ', presence,          false],
      ['air             ', air,               false],
      ['spectralCentroid', spectralCentroid,  false],
      ['spectralFlux    ', spectralFlux,      false],
      ['energySmoothed  ', energySmoothed,    false],
      ['beatStrength    ', beatStrength,      false],
      ['beatPhase       ', beatPhase,         false],
      ['isBeat          ', isBeat ? 1 : 0,    false],
      ['timeSinceBeat ms', Math.min(9999, timeSinceLastBeat), true],
    ];

    const barMaxW = width * 0.22;
    labels.forEach(([label, value, invert], idx) => {
      const y = 8 + idx * lineH;
      const normVal = invert
        ? Math.max(0, 1 - value / 1000)  // 0 ms → full bar; 1000 ms → empty
        : Math.min(1, value);

      // Bar background
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.fillRect(8, y, barMaxW, lineH - 2);
      // Bar fill
      ctx.fillStyle = `hsla(${hue + idx * 22}, 90%, 65%, 0.55)`;
      ctx.fillRect(8, y, barMaxW * normVal, lineH - 2);
      // Label text
      ctx.fillStyle = 'rgba(255,255,255,0.80)';
      const display = invert
        ? `${Math.round(value)} ms`
        : value.toFixed(3);
      ctx.fillText(`${label} ${display}`, 12, y + 1);
    });
  }
}

export const audioFieldsDemoEffectDefinition = {
  ctor: AudioFieldsDemoEffect,
  icon: '\u{1F4CA}',
  label: { en: 'Audio Fields Demo', ru: '\u0410\u0443\u0434\u0438\u043e-\u043f\u043e\u043b\u044f (\u0434\u0435\u043c\u043e)' },
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  adminOnly: true,
} satisfies EffectDefinition;
