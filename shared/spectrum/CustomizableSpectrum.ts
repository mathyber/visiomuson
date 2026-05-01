import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

// ─── helpers ────────────────────────────────────────────────────────────────

function sampleSpectrum(spectrum: Float32Array, t: number): number {
  const scaled = Math.max(0, Math.min(1, t)) * Math.max(0, spectrum.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;
  return (spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function blendColors(c1: string, c2: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(c1.startsWith('#') ? c1 : '#888888');
  const [r2, g2, b2] = hexToRgb(c2.startsWith('#') ? c2 : '#ffffff');
  return `rgb(${Math.round(lerp(r1, r2, t))},${Math.round(lerp(g1, g2, t))},${Math.round(lerp(b1, b2, t))})`;
}

// ─── renderer ───────────────────────────────────────────────────────────────

export class CustomizableSpectrum extends BaseSpectrumRenderer {
  readonly name = 'Customizable Spectrum';

  // Smoothed band values for inertia
  private smoothed: Float32Array = new Float32Array(0);

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: SpectrumParams = {},
  ): void {
    // ── read params ──────────────────────────────────────────────────────────
    const renderMode   = typeof params.renderMode  === 'string'  ? params.renderMode  : 'bars';
    const barCount     = typeof params.barCount    === 'number'  ? params.barCount    : 32;
    const barGap       = typeof params.barGap      === 'number'  ? params.barGap      : 3;
    const cornerRadius = typeof params.cornerRadius=== 'number'  ? params.cornerRadius: 4;
    const inertia      = typeof params.inertia     === 'number'  ? params.inertia     : 0.72;
    const mirror       = typeof params.mirror      === 'boolean' ? params.mirror      : false;
    const colorMode    = typeof params.colorMode   === 'string'  ? params.colorMode   : 'palette';
    const gradientAngle= typeof params.gradientAngle==='number'  ? params.gradientAngle: 90;
    const glowStrength = typeof params.glowStrength=== 'number'  ? params.glowStrength: 0;
    const peakHold     = typeof params.peakHold    === 'boolean' ? params.peakHold    : false;
    const peakDecay    = typeof params.peakDecay   === 'number'  ? params.peakDecay   : 0.003;
    const lineWidth    = typeof params.lineWidth   === 'number'  ? params.lineWidth   : 3;
    const fillOpacity  = typeof params.fillOpacity === 'number'  ? params.fillOpacity : 0.3;
    const dotSize      = typeof params.dotSize     === 'number'  ? params.dotSize     : 6;
    const anchor       = typeof params.anchor      === 'string'  ? params.anchor      : 'bottom';
    const beatReact    = typeof params.beatReact   === 'number'  ? params.beatReact   : 0.15;

    const spectrum = data.octaveBands;
    // sampleSpectrum интерполирует по t ∈ [0,1], поэтому N = barCount для всех режимов
    const N = barCount;

    // ── smooth ───────────────────────────────────────────────────────────────
    if (this.smoothed.length !== N) {
      this.smoothed = new Float32Array(N);
    }
    // Peak hold state stored on instance
    if (!this._peaks || this._peaks.length !== N) {
      this._peaks = new Float32Array(N);
    }

    for (let i = 0; i < N; i++) {
      const raw = sampleSpectrum(spectrum, i / Math.max(1, N - 1));
      this.smoothed[i] = lerp(raw, this.smoothed[i]!, inertia);

      // beat reactivity: briefly boost amplitude on beat
      const val = this.smoothed[i]! + (data.isBeat ? data.beatStrength * beatReact : 0);
      this.smoothed[i] = Math.min(1, val);

      // peak hold
      if (peakHold) {
        if (this.smoothed[i]! >= this._peaks[i]!) {
          this._peaks[i] = this.smoothed[i]!;
        } else {
          this._peaks[i] = Math.max(0, this._peaks[i]! - peakDecay);
        }
      }
    }

    // ── color helper ─────────────────────────────────────────────────────────
    const color1 = palette[0] ?? '#ffffff';
    const color2 = palette[1] ?? color1;

    // Проекция позиции элемента на ось градиента с учётом угла.
    // t — горизонтальная позиция [0,1], v — амплитуда [0,1].
    const angleRad = (gradientAngle * Math.PI) / 180;
    const cosA = Math.cos(angleRad);
    const sinA = Math.sin(angleRad);
    const getGradientT = (t: number, v: number): number => {
      const nx = t - 0.5;   // горизонталь [-0.5, 0.5]
      const ny = 0.5 - v;   // вертикаль: v=1 → верх, v=0 → низ
      const projected = nx * cosA + ny * sinA;
      return Math.max(0, Math.min(1, projected + 0.5));
    };

    const getColor = (t: number, v: number): string => {
      switch (colorMode) {
        case 'gradient-h':
        case 'gradient-v': return blendColors(color1, color2, getGradientT(t, v));
        case 'energy':     return blendColors(color1, color2, data.energySmoothed);
        case 'spectral': {
          // Весь спектр единого тона, который меняется со временем по centroid.
          // centroid низкий (бас) → color1, высокий (треблы) → color2.
          // Яркость каждого элемента зависит от его амплитуды v.
          const centroidT = Math.max(0, Math.min(1, data.spectralCentroid));
          const [r1, g1, b1] = hexToRgb(color1.startsWith('#') ? color1 : '#888888');
          const [r2, g2, b2] = hexToRgb(color2.startsWith('#') ? color2 : '#ffffff');
          const r = Math.round(lerp(r1, r2, centroidT));
          const g = Math.round(lerp(g1, g2, centroidT));
          const b = Math.round(lerp(b1, b2, centroidT));
          // v затемняет тихие элементы чтобы форма спектра читалась
          const brightness = 0.3 + v * 0.7;
          return `rgb(${Math.round(r * brightness)},${Math.round(g * brightness)},${Math.round(b * brightness)})`;
        }
        default:           return color1; // 'palette'
      }
    };

    // glow
    if (glowStrength > 0) {
      ctx.shadowBlur = glowStrength * 24;
      ctx.shadowColor = color1;
    } else {
      ctx.shadowBlur = 0;
    }

    // ── draw modes ───────────────────────────────────────────────────────────
    switch (renderMode) {
      case 'bars':  this._drawBars(ctx, width, height, N, barGap, cornerRadius, anchor, mirror, getColor, peakHold, color2); break;
      case 'line':  this._drawLine(ctx, width, height, N, lineWidth, anchor, mirror, color1, color2, gradientAngle, colorMode); break;
      case 'fill':  this._drawFill(ctx, width, height, N, fillOpacity, anchor, mirror, color1, color2, gradientAngle, colorMode); break;
      case 'dots':  this._drawDots(ctx, width, height, N, dotSize, anchor, mirror, getColor); break;
      default:      this._drawBars(ctx, width, height, N, barGap, cornerRadius, anchor, mirror, getColor, peakHold, color2);
    }

    ctx.shadowBlur = 0;
  }

  // ── bars ─────────────────────────────────────────────────────────────────

  private _drawBars(
    ctx: Ctx2D,
    width: number,
    height: number,
    N: number,
    gap: number,
    radius: number,
    anchor: string,
    mirror: boolean,
    getColor: (t: number, v: number) => string,
    peakHold: boolean,
    peakColor: string,
  ): void {
    const drawHeight = mirror ? height / 2 : height;
    const centerY    = mirror ? height / 2 : (anchor === 'top' ? 0 : height);
    const direction  = (anchor === 'top' && !mirror) ? 1 : -1;

    const totalGap = gap * (N - 1);
    const barW = Math.max(1, (width - totalGap) / N);

    for (let i = 0; i < N; i++) {
      const t  = N > 1 ? i / (N - 1) : 0;
      const v  = this.smoothed[i]!;
      const bH = v * drawHeight;
      const x  = i * (barW + gap);
      const y  = direction === -1 ? centerY - bH : centerY;

      ctx.fillStyle = getColor(t, v);
      this._roundRect(ctx, x, y, barW, bH, radius);

      if (mirror) {
        ctx.fillStyle = getColor(t, v);
        this._roundRect(ctx, x, centerY, barW, bH, radius);
      }

      // peak tick
      if (peakHold && this._peaks) {
        const pv = this._peaks[i]!;
        const py = direction === -1 ? centerY - pv * drawHeight - 2 : centerY + pv * drawHeight + 2;
        ctx.fillStyle = peakColor;
        ctx.fillRect(x, py, barW, 2);
      }
    }
  }

  private _roundRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
    const clampedR = Math.min(r, w / 2, Math.abs(h) / 2);
    const actualH = h < 0 ? h : h; // h always positive here but keep for safety
    ctx.beginPath();
    if (clampedR > 0 && Math.abs(actualH) > clampedR * 2) {
      ctx.roundRect(x, y, w, actualH, clampedR);
    } else {
      ctx.rect(x, y, w, actualH);
    }
    ctx.fill();
  }

  // ── line / area ──────────────────────────────────────────────────────────

  private _drawLine(
    ctx: Ctx2D,
    width: number,
    height: number,
    N: number,
    lineW: number,
    anchor: string,
    mirror: boolean,
    color1: string,
    color2: string,
    gradientAngle: number,
    colorMode: string,
  ): void {
    const drawHeight = mirror ? height / 2 : height;
    const baseY = anchor === 'top' ? 0 : (mirror ? height / 2 : height);

    // gradient stroke
    const angleRad = (gradientAngle * Math.PI) / 180;
    const gx1 = width / 2 - Math.cos(angleRad) * width / 2;
    const gy1 = height / 2 - Math.sin(angleRad) * height / 2;
    const gx2 = width / 2 + Math.cos(angleRad) * width / 2;
    const gy2 = height / 2 + Math.sin(angleRad) * height / 2;

    let strokeStyle: string | CanvasGradient = color1;
    if (colorMode === 'gradient-h' || colorMode === 'gradient-v') {
      const grad = ctx.createLinearGradient(gx1, gy1, gx2, gy2);
      grad.addColorStop(0, color1);
      grad.addColorStop(1, color2);
      strokeStyle = grad;
    }

    const buildPath = (ySign: number): void => {
      ctx.beginPath();
      for (let i = 0; i < N; i++) {
        const x = (i / Math.max(1, N - 1)) * width;
        const v = this.smoothed[i]!;
        const y = baseY + ySign * v * drawHeight * (anchor === 'top' ? 1 : -1);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    };

    // stroke only — заливка вынесена в отдельный режим 'fill'
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineW;
    ctx.lineJoin = 'round';
    buildPath(1);
    ctx.stroke();

    if (mirror) {
      // зеркальная линия симметрична относительно baseY
      const buildMirrorPath = (): void => {
        ctx.beginPath();
        for (let i = 0; i < N; i++) {
          const x = (i / Math.max(1, N - 1)) * width;
          const v = this.smoothed[i]!;
          const y = baseY + v * drawHeight * (anchor === 'top' ? 1 : -1);
          const yMirrored = 2 * baseY - y;
          if (i === 0) ctx.moveTo(x, yMirrored);
          else ctx.lineTo(x, yMirrored);
        }
      };
      buildMirrorPath();
      ctx.stroke();
    }
  }

  // ── fill / area ──────────────────────────────────────────────────────────

  private _drawFill(
    ctx: Ctx2D,
    width: number,
    height: number,
    N: number,
    fillOpacity: number,
    anchor: string,
    mirror: boolean,
    color1: string,
    color2: string,
    gradientAngle: number,
    colorMode: string,
  ): void {
    const drawHeight = mirror ? height / 2 : height;
    const baseY = anchor === 'top' ? 0 : (mirror ? height / 2 : height);
    const dir = anchor === 'top' ? 1 : -1;

    const angleRad = (gradientAngle * Math.PI) / 180;
    const gx1 = width / 2 - Math.cos(angleRad) * width / 2;
    const gy1 = height / 2 - Math.sin(angleRad) * height / 2;
    const gx2 = width / 2 + Math.cos(angleRad) * width / 2;
    const gy2 = height / 2 + Math.sin(angleRad) * height / 2;

    let fillStyle: string | CanvasGradient = color1;
    if (colorMode === 'gradient-h' || colorMode === 'gradient-v') {
      const grad = ctx.createLinearGradient(gx1, gy1, gx2, gy2);
      grad.addColorStop(0, color1);
      grad.addColorStop(1, color2);
      fillStyle = grad;
    }

    const buildAreaPath = (ySign: number): void => {
      ctx.beginPath();
      ctx.moveTo(0, baseY);
      for (let i = 0; i < N; i++) {
        const x = (i / Math.max(1, N - 1)) * width;
        const v = this.smoothed[i]!;
        const y = baseY + ySign * dir * v * drawHeight;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(width, baseY);
      ctx.closePath();
    };

    ctx.save();
    ctx.globalAlpha = fillOpacity;
    ctx.fillStyle = fillStyle;

    buildAreaPath(1);
    ctx.fill();

    if (mirror) {
      buildAreaPath(-1);
      ctx.fill();
    }

    ctx.restore();
  }

  // ── dots ─────────────────────────────────────────────────────────────────

  private _drawDots(
    ctx: Ctx2D,
    width: number,
    height: number,
    N: number,
    dotR: number,
    anchor: string,
    mirror: boolean,
    getColor: (t: number, v: number) => string,
  ): void {
    const drawHeight = mirror ? height / 2 : height;
    const baseY = anchor === 'top' ? 0 : (mirror ? height / 2 : height);
    const dir = anchor === 'top' ? 1 : -1;

    for (let i = 0; i < N; i++) {
      const t = N > 1 ? i / (N - 1) : 0;
      const v = this.smoothed[i]!;
      const x = t * width;
      const y = baseY + dir * v * drawHeight;

      ctx.fillStyle = getColor(t, v);
      ctx.beginPath();
      ctx.arc(x, y, dotR * (0.5 + v * 0.5), 0, Math.PI * 2);
      ctx.fill();

      if (mirror) {
        // зеркало симметрично относительно baseY
        const yMirrored = 2 * baseY - y;
        ctx.beginPath();
        ctx.arc(x, yMirrored, dotR * (0.5 + v * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // ── internal state ────────────────────────────────────────────────────────
  private _peaks: Float32Array | null = null;
}

// ─── definition ──────────────────────────────────────────────────────────────

export const customizableSpectrumDefinition = {
  ctor: CustomizableSpectrum,
  icon: '≋',
  label: { en: 'Customizable Spectrum', ru: 'Настраиваемый спектр' },
  audioBias: { bassBoost: 1.0, trebleBoost: 1.0, speed: 1.0 },
  spectrumCommonDefaults: {
    floorCut: 0.45,
    power: 2.0,
    amplitude: 1,
  },
  params: {
    // ── layout ────────────────────────────────────────────────────────────
    renderMode: {
      type: 'select',
      label: { en: 'Render Mode', ru: 'Режим отрисовки' },
      default: 'bars',
      options: [
        { value: 'bars', label: { en: 'Bars',  ru: 'Столбцы' } },
        { value: 'line', label: { en: 'Line',  ru: 'Линия'   } },
        { value: 'fill', label: { en: 'Fill',  ru: 'Заливка' } },
        { value: 'dots', label: { en: 'Dots',  ru: 'Точки'   } },
      ],
    },
    anchor: {
      type: 'select',
      label: { en: 'Anchor', ru: 'Привязка' },
      default: 'bottom',
      options: [
        { value: 'bottom', label: { en: 'Bottom', ru: 'Снизу' } },
        { value: 'top',    label: { en: 'Top',    ru: 'Сверху' } },
      ],
    },
    mirror: {
      type: 'boolean',
      label: { en: 'Mirror', ru: 'Зеркало' },
      default: false,
    },

    // ── bars ──────────────────────────────────────────────────────────────
    barCount: {
      type: 'number',
      label: { en: 'Count', ru: 'Количество' },
      default: 32,
      min: 4,
      max: 128,
      step: 1,
      visibleWhen: { field: 'renderMode', equals: ['bars', 'line', 'fill', 'dots'] },
    },
    barGap: {
      type: 'number',
      label: { en: 'Gap', ru: 'Отступ' },
      default: 3,
      min: 0,
      max: 24,
      step: 0.5,
      visibleWhen: { field: 'renderMode', equals: 'bars' },
    },
    cornerRadius: {
      type: 'number',
      label: { en: 'Corner Radius', ru: 'Скругление углов' },
      default: 4,
      min: 0,
      max: 32,
      step: 1,
      visibleWhen: { field: 'renderMode', equals: 'bars' },
    },
    peakHold: {
      type: 'boolean',
      label: { en: 'Peak Hold', ru: 'Удержание пиков' },
      default: false,
      visibleWhen: { field: 'renderMode', equals: 'bars' },
    },
    peakDecay: {
      type: 'number',
      label: { en: 'Peak Decay', ru: 'Спад пиков' },
      default: 0.003,
      min: 0.0005,
      max: 0.05,
      step: 0.0005,
      visibleWhen: { field: 'peakHold', equals: true },
    },

    // ── line ──────────────────────────────────────────────────────────────
    lineWidth: {
      type: 'number',
      label: { en: 'Line Width', ru: 'Толщина линии' },
      default: 3,
      min: 1,
      max: 20,
      step: 0.5,
      visibleWhen: { field: 'renderMode', equals: 'line' },
    },
    fillOpacity: {
      type: 'number',
      label: { en: 'Fill Opacity', ru: 'Прозрачность заливки' },
      default: 0.3,
      min: 0,
      max: 1,
      step: 0.01,
      visibleWhen: { field: 'renderMode', equals: 'fill' },
    },

    // ── dots ──────────────────────────────────────────────────────────────
    dotSize: {
      type: 'number',
      label: { en: 'Dot Size', ru: 'Размер точек' },
      default: 6,
      min: 1,
      max: 32,
      step: 0.5,
      visibleWhen: { field: 'renderMode', equals: 'dots' },
    },

    // ── animation ─────────────────────────────────────────────────────────
    inertia: {
      type: 'number',
      label: { en: 'Inertia', ru: 'Инерция' },
      default: 0.72,
      min: 0,
      max: 0.98,
      step: 0.01,
    },
    beatReact: {
      type: 'number',
      label: { en: 'Beat Reactivity', ru: 'Реакция на бит' },
      default: 0.15,
      min: 0,
      max: 1,
      step: 0.01,
    },

    // ── color ─────────────────────────────────────────────────────────────
    colorMode: {
      type: 'select',
      label: { en: 'Color Mode', ru: 'Режим цвета' },
      default: 'palette',
      options: [
        { value: 'palette',    label: { en: 'Palette',           ru: 'Палитра'           } },
        { value: 'gradient-h', label: { en: 'Gradient (H)',      ru: 'Градиент (Гор)'    } },
        { value: 'gradient-v', label: { en: 'Gradient (V)',      ru: 'Градиент (Верт)'   } },
        { value: 'energy',     label: { en: 'Energy',            ru: 'Энергия'           } },
        { value: 'spectral',   label: { en: 'Spectral Centroid', ru: 'Спектр. центроид'  } },
      ],
    },
    gradientAngle: {
      type: 'number',
      label: { en: 'Gradient Angle', ru: 'Угол градиента' },
      default: 90,
      min: 0,
      max: 360,
      step: 1,
      visibleWhen: { field: 'colorMode', equals: ['gradient-h', 'gradient-v'] },
    },
    glowStrength: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 0,
      min: 0,
      max: 1,
      step: 0.01,
    },
  },
} satisfies SpectrumDefinition;