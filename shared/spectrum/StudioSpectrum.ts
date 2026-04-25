import { BaseSpectrumRenderer, type SpectrumParams } from './BaseSpectrumRenderer.js';
import type { SpectrumDefinition } from './definitions.js';
import type { Ctx2D } from '../canvas.js';
import type { AudioData } from '../audioData.js';

type ResolvedParams = {
  layout: 'cartesian' | 'radial';
  renderMode: 'bars' | 'line' | 'area' | 'dots' | 'bars+line';
  verticalAlign: 'bottom' | 'center' | 'top';
  radialDirection: 'out' | 'in' | 'both';
  sampleCount: number;
  mirror: boolean;
  closeShape: boolean;
  rotate: boolean;
  rotationSpeed: number;
  startAngleDeg: number;
  arcSpanDeg: number;
  radiusRatio: number;
  amplitudeRatio: number;
  yOffsetRatio: number;
  lineWidth: number;
  dotSize: number;
  barWidthRatio: number;
  gapRatio: number;
  cornerRadius: number;
  opacity: number;
  glow: number;
  fillOpacity: number;
  strokeOpacity: number;
  colorOffset: number;
  colorRange: number;
  colorMirror: boolean;
  sampleSmoothing: number;
  minValue: number;
  beatBoost: number;
  taper: number;
};

type Point = { x: number; y: number; value: number; t: number };

const TWO_PI = Math.PI * 2;

export class StudioSpectrum extends BaseSpectrumRenderer {
  readonly name = 'Studio Spectrum';
  private rotation = 0;

  draw(
    ctx: Ctx2D,
    data: AudioData,
    width: number,
    height: number,
    palette: string[],
    params: SpectrumParams = {},
  ): void {
    const p = resolveParams(params);
    const spectrum = data.octaveBands;
    if (spectrum.length === 0) return;

    if (p.rotate) {
      this.rotation += (data.isBeat ? 0.01 : 0.0035) * p.rotationSpeed;
    } else {
      this.rotation = 0;
    }

    const rawValues = buildValues(
      spectrum,
      p.sampleCount,
      p.sampleSmoothing,
      p.minValue,
      p.beatBoost,
      data.isBeat,
    );
    const values = p.mirror ? mirrorValues(rawValues) : rawValues;

    ctx.save();
    ctx.globalAlpha = p.opacity;

    if (p.glow > 0) {
      ctx.shadowBlur = p.glow * Math.min(width, height) * 0.04;
      ctx.shadowColor = this.colorAt(palette, 0.5, p.colorOffset, p.colorRange, p.colorMirror);
    }

    if (p.layout === 'cartesian') {
      this.drawCartesian(ctx, values, width, height, palette, p);
    } else {
      this.drawRadial(ctx, values, width, height, palette, p);
    }

    ctx.restore();
  }

  private drawCartesian(
    ctx: Ctx2D,
    values: number[],
    width: number,
    height: number,
    palette: string[],
    p: ResolvedParams,
  ): void {
    const step = width / values.length;
    const barWidth = step * p.barWidthRatio;
    const gapOffset = (step - barWidth) * 0.5;
    const centerY = height * (0.5 + p.yOffsetRatio);
    const points: Point[] = [];

    for (let i = 0; i < values.length; i++) {
      const t = values.length <= 1 ? 0 : i / (values.length - 1);
      const raw = values[i];
      const value = applyTaper(raw, t, p.taper);
      const amp = value * height * p.amplitudeRatio;
      const x = i * step + step * 0.5;
      const color = this.colorAt(palette, t, p.colorOffset, p.colorRange, p.colorMirror);

      let topY = height - amp;
      let bottomY = height;
      if (p.verticalAlign === 'top') {
        topY = 0;
        bottomY = amp;
      } else if (p.verticalAlign === 'center') {
        topY = centerY - amp * 0.5;
        bottomY = centerY + amp * 0.5;
      }

      points.push({ x, y: topY, value, t });

      if (p.renderMode === 'bars' || p.renderMode === 'bars+line') {
        const gradient = ctx.createLinearGradient(x, topY, x, bottomY);
        gradient.addColorStop(0, withAlpha(color, p.strokeOpacity));
        gradient.addColorStop(1, withAlpha(this.dim(color, 0.3), Math.max(0.15, p.strokeOpacity * 0.65)));
        ctx.fillStyle = gradient;
        this.roundedRect(
          ctx,
          x - barWidth * 0.5 + gapOffset * p.gapRatio,
          topY,
          Math.max(1, barWidth * (1 - p.gapRatio)),
          Math.max(1, bottomY - topY),
          p.cornerRadius,
        );
        ctx.fill();
        if (p.mirror && p.verticalAlign !== 'center') {
          const mirroredTop = p.verticalAlign === 'bottom'
            ? centerY - (bottomY - topY) * 0.5
            : centerY;
          const mirroredBottom = p.verticalAlign === 'bottom'
            ? centerY
            : centerY + (bottomY - topY) * 0.5;
          this.roundedRect(
            ctx,
            x - barWidth * 0.5 + gapOffset * p.gapRatio,
            mirroredTop,
            Math.max(1, barWidth * (1 - p.gapRatio)),
            Math.max(1, mirroredBottom - mirroredTop),
            p.cornerRadius,
          );
          ctx.fill();
        }
      }

      if (p.renderMode === 'dots') {
        ctx.fillStyle = withAlpha(color, p.strokeOpacity);
        ctx.beginPath();
        ctx.arc(x, topY, Math.max(1, p.dotSize * (0.4 + value)), 0, TWO_PI);
        ctx.fill();
        if (p.mirror) {
          ctx.beginPath();
          ctx.arc(x, mirrorY(topY, centerY), Math.max(1, p.dotSize * (0.4 + value)), 0, TWO_PI);
          ctx.fill();
        }
      }
    }

    if (p.renderMode === 'line' || p.renderMode === 'area' || p.renderMode === 'bars+line') {
      this.strokePolyline(ctx, points, palette, width, height, p, false);
      if (p.renderMode === 'area') {
        this.fillPolylineArea(ctx, points, palette, height, p);
      }
      if (p.mirror) {
        const mirrored = points.map((point) => ({ ...point, y: mirrorY(point.y, centerY) }));
        this.strokePolyline(ctx, mirrored, palette, width, height, p, false);
        if (p.renderMode === 'area') {
          this.fillPolylineArea(ctx, mirrored, palette, height, p);
        }
      }
    }
  }

  private drawRadial(
    ctx: Ctx2D,
    values: number[],
    width: number,
    height: number,
    palette: string[],
    p: ResolvedParams,
  ): void {
    const cx = width / 2;
    const cy = height / 2;
    const minDim = Math.min(width, height);
    const baseRadius = minDim * p.radiusRatio;
    const amplitude = minDim * p.amplitudeRatio;
    const startAngle = (p.startAngleDeg * Math.PI) / 180 + this.rotation;
    const arcSpan = (Math.max(15, Math.min(360, p.arcSpanDeg)) * Math.PI) / 180;
    const pointsOut: Point[] = [];
    const pointsIn: Point[] = [];

    ctx.save();
    ctx.translate(cx, cy);

    for (let i = 0; i < values.length; i++) {
      const t = values.length <= 1 ? 0 : i / (values.length - 1);
      const angle = startAngle + t * arcSpan;
      const value = applyTaper(values[i], t, p.taper);
      const radiusDelta = value * amplitude;
      const outer = baseRadius + radiusDelta;
      const inner = Math.max(8, baseRadius - radiusDelta);
      const color = this.colorAt(palette, t, p.colorOffset, p.colorRange, p.colorMirror);

      pointsOut.push({
        x: Math.cos(angle) * outer,
        y: Math.sin(angle) * outer,
        value,
        t,
      });
      pointsIn.push({
        x: Math.cos(angle) * inner,
        y: Math.sin(angle) * inner,
        value,
        t,
      });

      if (p.renderMode === 'bars' || p.renderMode === 'bars+line') {
        const angularStep = values.length <= 1 ? arcSpan : arcSpan / values.length;
        const barThickness = Math.max(1, baseRadius * angularStep * p.barWidthRatio * (1 - p.gapRatio));

        if (p.radialDirection === 'out' || p.radialDirection === 'both') {
          this.drawRadialBar(ctx, angle, baseRadius, outer, barThickness, p.cornerRadius, color, p);
        }
        if (p.radialDirection === 'in' || p.radialDirection === 'both') {
          this.drawRadialBar(ctx, angle, baseRadius, inner, barThickness, p.cornerRadius, color, p);
        }
      }

      if (p.renderMode === 'dots') {
        ctx.fillStyle = withAlpha(color, p.strokeOpacity);
        if (p.radialDirection === 'out' || p.radialDirection === 'both') {
          ctx.beginPath();
          ctx.arc(Math.cos(angle) * outer, Math.sin(angle) * outer, Math.max(1, p.dotSize * (0.45 + value)), 0, TWO_PI);
          ctx.fill();
        }
        if (p.radialDirection === 'in' || p.radialDirection === 'both') {
          ctx.beginPath();
          ctx.arc(Math.cos(angle) * inner, Math.sin(angle) * inner, Math.max(1, p.dotSize * (0.35 + value)), 0, TWO_PI);
          ctx.fill();
        }
      }
    }

    if (p.renderMode === 'line' || p.renderMode === 'area' || p.renderMode === 'bars+line') {
      if (p.radialDirection === 'out' || p.radialDirection === 'both') {
        this.strokeRadialPath(ctx, pointsOut, palette, p);
        if (p.renderMode === 'area') this.fillRadialBand(ctx, pointsOut, baseRadius, palette, p);
      }
      if (p.radialDirection === 'in' || p.radialDirection === 'both') {
        this.strokeRadialPath(ctx, pointsIn, palette, p);
        if (p.renderMode === 'area') this.fillRadialBand(ctx, pointsIn, baseRadius, palette, p);
      }
    }

    if (p.closeShape) {
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius, 0, TWO_PI);
      ctx.strokeStyle = withAlpha(this.colorAt(palette, 0.5, p.colorOffset, p.colorRange, p.colorMirror), p.strokeOpacity * 0.35);
      ctx.lineWidth = Math.max(1, p.lineWidth * 0.5);
      ctx.stroke();
    }

    ctx.restore();
  }

  private strokePolyline(
    ctx: Ctx2D,
    points: Point[],
    palette: string[],
    width: number,
    height: number,
    p: ResolvedParams,
    closed: boolean,
  ): void {
    if (points.length < 2) return;
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    for (let i = 0; i < Math.max(2, palette.length); i++) {
      const t = Math.max(0, Math.min(1, i / Math.max(1, palette.length - 1)));
      gradient.addColorStop(t, withAlpha(this.colorAt(palette, t, p.colorOffset, p.colorRange, p.colorMirror), p.strokeOpacity));
    }

    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    if (closed) ctx.closePath();
    ctx.strokeStyle = gradient;
    ctx.lineWidth = p.lineWidth;
    ctx.stroke();
  }

  private fillPolylineArea(
    ctx: Ctx2D,
    points: Point[],
    palette: string[],
    height: number,
    p: ResolvedParams,
  ): void {
    if (points.length < 2) return;
    const baseline = p.verticalAlign === 'top' ? 0 : p.verticalAlign === 'center' ? height * (0.5 + p.yOffsetRatio) : height;
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, withAlpha(this.colorAt(palette, 0.25, p.colorOffset, p.colorRange, p.colorMirror), p.fillOpacity));
    gradient.addColorStop(1, withAlpha(this.dim(this.colorAt(palette, 0.75, p.colorOffset, p.colorRange, p.colorMirror), 0.35), p.fillOpacity * 0.2));

    ctx.beginPath();
    ctx.moveTo(points[0].x, baseline);
    for (const point of points) ctx.lineTo(point.x, point.y);
    ctx.lineTo(points[points.length - 1].x, baseline);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
  }

  private strokeRadialPath(ctx: Ctx2D, points: Point[], palette: string[], p: ResolvedParams): void {
    if (points.length < 2) return;
    const gradient = ctx.createLinearGradient(
      points[0].x,
      points[0].y,
      points[Math.floor(points.length / 2)].x,
      points[Math.floor(points.length / 2)].y,
    );
    for (let i = 0; i < Math.max(2, palette.length); i++) {
      const t = Math.max(0, Math.min(1, i / Math.max(1, palette.length - 1)));
      gradient.addColorStop(t, withAlpha(this.colorAt(palette, t, p.colorOffset, p.colorRange, p.colorMirror), p.strokeOpacity));
    }
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    if (p.closeShape) ctx.closePath();
    ctx.strokeStyle = gradient;
    ctx.lineWidth = p.lineWidth;
    ctx.stroke();
  }

  private fillRadialBand(
    ctx: Ctx2D,
    points: Point[],
    baseRadius: number,
    palette: string[],
    p: ResolvedParams,
  ): void {
    if (points.length < 2) return;
    const gradient = ctx.createRadialGradient(0, 0, Math.max(1, baseRadius * 0.35), 0, 0, baseRadius * 1.8);
    gradient.addColorStop(0, withAlpha(this.dim(this.colorAt(palette, 0.5, p.colorOffset, p.colorRange, p.colorMirror), 0.25), p.fillOpacity * 0.15));
    gradient.addColorStop(1, withAlpha(this.colorAt(palette, 0.5, p.colorOffset, p.colorRange, p.colorMirror), p.fillOpacity));

    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      if (i === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    }
    for (let i = points.length - 1; i >= 0; i--) {
      const point = points[i];
      const angle = Math.atan2(point.y, point.x);
      ctx.lineTo(Math.cos(angle) * baseRadius, Math.sin(angle) * baseRadius);
    }
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
  }

  private drawRadialBar(
    ctx: Ctx2D,
    angle: number,
    fromRadius: number,
    toRadius: number,
    thickness: number,
    cornerRadius: number,
    color: string,
    p: ResolvedParams,
  ): void {
    const x = Math.min(fromRadius, toRadius);
    const width = Math.max(1, Math.abs(toRadius - fromRadius));
    const radius = Math.min(cornerRadius, thickness * 0.5, width * 0.5);

    ctx.save();
    ctx.rotate(angle);

    const gradient = ctx.createLinearGradient(fromRadius, 0, toRadius, 0);
    gradient.addColorStop(0, withAlpha(this.dim(color, 0.3), p.strokeOpacity * 0.5));
    gradient.addColorStop(1, withAlpha(color, p.strokeOpacity));
    ctx.fillStyle = gradient;

    this.roundedRect(ctx, x, -thickness * 0.5, width, thickness, radius);
    ctx.fill();
    ctx.restore();
  }

  private roundedRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number): void {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  private colorAt(palette: string[], t: number, offset: number, range: number, mirror: boolean): string {
    if (palette.length === 0) return '#ffffff';
    if (palette.length === 1) return palette[0];
    const normalizedT = mirror ? (t <= 0.5 ? t * 2 : (1 - t) * 2) : t;
    const mapped = normalize01(offset + normalizedT * range);
    const scaled = mapped * (palette.length - 1);
    const idx = Math.floor(scaled);
    const frac = scaled - idx;
    const c1 = hexToRgb(palette[Math.min(idx, palette.length - 1)]);
    const c2 = hexToRgb(palette[Math.min(idx + 1, palette.length - 1)]);
    const r = Math.round(c1.r + (c2.r - c1.r) * frac);
    const g = Math.round(c1.g + (c2.g - c1.g) * frac);
    const b = Math.round(c1.b + (c2.b - c1.b) * frac);
    return `rgb(${r},${g},${b})`;
  }

  private dim(color: string, factor: number): string {
    const m = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
    if (!m) return color;
    return `rgb(${Math.round(+m[1] * factor)},${Math.round(+m[2] * factor)},${Math.round(+m[3] * factor)})`;
  }
}

function resolveParams(params: SpectrumParams): ResolvedParams {
  return {
    layout: readSelect(params, 'layout', ['cartesian', 'radial'], 'cartesian'),
    renderMode: readSelect(params, 'renderMode', ['bars', 'line', 'area', 'dots', 'bars+line'], 'bars+line'),
    verticalAlign: readSelect(params, 'verticalAlign', ['bottom', 'center', 'top'], 'center'),
    radialDirection: readSelect(params, 'radialDirection', ['out', 'in', 'both'], 'out'),
    sampleCount: readNumber(params, 'sampleCount', 96, 24, 256),
    mirror: readBoolean(params, 'mirror', false),
    closeShape: readBoolean(params, 'closeShape', true),
    rotate: readBoolean(params, 'rotate', false),
    rotationSpeed: readNumber(params, 'rotationSpeed', 1, 0, 6),
    startAngleDeg: readNumber(params, 'startAngleDeg', -90, -360, 360),
    arcSpanDeg: readNumber(params, 'arcSpanDeg', 360, 15, 360),
    radiusRatio: readNumber(params, 'radiusRatio', 0.23, 0.05, 0.45),
    amplitudeRatio: readNumber(params, 'amplitudeRatio', 0.32, 0.05, 0.6),
    yOffsetRatio: readNumber(params, 'yOffsetRatio', 0, -0.45, 0.45),
    lineWidth: readNumber(params, 'lineWidth', 3, 1, 24),
    dotSize: readNumber(params, 'dotSize', 5, 1, 24),
    barWidthRatio: readNumber(params, 'barWidthRatio', 0.72, 0.1, 1),
    gapRatio: readNumber(params, 'gapRatio', 0.15, 0, 0.75),
    cornerRadius: readNumber(params, 'cornerRadius', 4, 0, 40),
    opacity: readNumber(params, 'opacity', 1, 0.05, 1),
    glow: readNumber(params, 'glow', 0.35, 0, 2),
    fillOpacity: readNumber(params, 'fillOpacity', 0.26, 0, 1),
    strokeOpacity: readNumber(params, 'strokeOpacity', 0.95, 0, 1),
    colorOffset: readNumber(params, 'colorOffset', 0, 0, 1),
    colorRange: readNumber(params, 'colorRange', 1, 0.1, 2),
    colorMirror: readBoolean(params, 'colorMirror', false),
    sampleSmoothing: readNumber(params, 'sampleSmoothing', 0.4, 0, 1),
    minValue: readNumber(params, 'minValue', 0, 0, 0.5),
    beatBoost: readNumber(params, 'beatBoost', 1.2, 0, 3),
    taper: readNumber(params, 'taper', 0, -1, 1),
  };
}

function buildValues(
  spectrum: Float32Array,
  count: number,
  smoothing: number,
  minValue: number,
  beatBoost: number,
  isBeat: boolean,
): number[] {
  return Array.from({ length: count }, (_, i) => {
    const t = count <= 1 ? 0 : i / (count - 1);
    const center = sampleSpectrum(spectrum, t);
    const spread = smoothing * 0.08;
    const left = sampleSpectrum(spectrum, Math.max(0, t - spread));
    const right = sampleSpectrum(spectrum, Math.min(1, t + spread));
    let value = center * (1 - smoothing * 0.65) + ((left + center + right) / 3) * (smoothing * 0.65);
    if (isBeat) value *= 1 + beatBoost * 0.15;
    return Math.max(0, Math.min(1, Math.max(minValue, value)));
  });
}

function mirrorValues(values: number[]): number[] {
  const count = values.length;
  if (count < 2) return values;

  return values.map((value, index) => {
    const mirroredIndex = count - 1 - index;
    return index <= mirroredIndex ? value : values[mirroredIndex];
  });
}

function sampleSpectrum(spectrum: Float32Array, turn: number): number {
  const scaled = Math.max(0, Math.min(1, turn)) * Math.max(0, spectrum.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(spectrum.length - 1, i0 + 1);
  const frac = scaled - i0;
  return (spectrum[i0] ?? 0) * (1 - frac) + (spectrum[i1] ?? 0) * frac;
}

function applyTaper(value: number, t: number, taper: number): number {
  if (Math.abs(taper) < 1e-6) return value;
  const edge = Math.sin(t * Math.PI);
  const weight = taper > 0 ? edge : 1 - edge;
  return Math.max(0, Math.min(1, value * (1 - Math.abs(taper)) + value * weight * Math.abs(taper)));
}

function readBoolean(params: SpectrumParams, key: string, fallback: boolean): boolean {
  return typeof params[key] === 'boolean' ? params[key] as boolean : fallback;
}

function readNumber(params: SpectrumParams, key: string, fallback: number, min: number, max: number): number {
  const value = typeof params[key] === 'number' ? params[key] as number : fallback;
  return Math.max(min, Math.min(max, value));
}

function readSelect<T extends string>(params: SpectrumParams, key: string, values: readonly T[], fallback: T): T {
  const value = params[key];
  return typeof value === 'string' && values.includes(value as T) ? value as T : fallback;
}

function normalize01(value: number): number {
  let normalized = value % 1;
  if (normalized < 0) normalized += 1;
  return normalized;
}

function mirrorY(value: number, axis: number): number {
  return axis + (axis - value);
}

function withAlpha(color: string, alpha: number): string {
  const rgb = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
  if (!rgb) return color;
  return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${Math.max(0, Math.min(1, alpha))})`;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.substring(0, 2), 16),
    g: parseInt(clean.substring(2, 4), 16),
    b: parseInt(clean.substring(4, 6), 16),
  };
}

export const studioSpectrumDefinition = {
  ctor: StudioSpectrum,
  icon: '✦',
  label: { en: 'Studio Spectrum', ru: 'Студийный спектр' },
  audioBias: { bassBoost: 1.1, trebleBoost: 0.9, speed: 1.0 },
  spectrumCommonDefaults: {
    floorCut: 0.45,
    power: 2.1,
  },
  params: {
    sampleCount: {
      type: 'number',
      label: { en: 'Sample Count', ru: 'Количество сэмплов' },
      default: 96,
      min: 24,
      max: 256,
      step: 1,
    },
    layout: {
      type: 'select',
      label: { en: 'Layout', ru: 'Раскладка' },
      default: 'cartesian',
      options: [
        { value: 'cartesian', label: { en: 'Cartesian', ru: 'Плоская' } },
        { value: 'radial', label: { en: 'Radial', ru: 'Радиальная' } },
      ],
    },
    renderMode: {
      type: 'select',
      label: { en: 'Render Mode', ru: 'Режим отрисовки' },
      default: 'bars+line',
      options: [
        { value: 'bars', label: { en: 'Bars', ru: 'Столбцы' } },
        { value: 'line', label: { en: 'Line', ru: 'Линия' } },
        { value: 'area', label: { en: 'Area', ru: 'Заливка' } },
        { value: 'dots', label: { en: 'Dots', ru: 'Точки' } },
        { value: 'bars+line', label: { en: 'Bars + Line', ru: 'Столбцы + линия' } },
      ],
    },
    verticalAlign: {
      type: 'select',
      label: { en: 'Vertical Align', ru: 'Вертикальная привязка' },
      default: 'center',
      visibleWhen: { field: 'layout', equals: 'cartesian' },
      options: [
        { value: 'bottom', label: { en: 'Bottom', ru: 'Снизу' } },
        { value: 'center', label: { en: 'Center', ru: 'По центру' } },
        { value: 'top', label: { en: 'Top', ru: 'Сверху' } },
      ],
    },
    radialDirection: {
      type: 'select',
      label: { en: 'Radial Direction', ru: 'Направление радиуса' },
      default: 'out',
      visibleWhen: { field: 'layout', equals: 'radial' },
      options: [
        { value: 'out', label: { en: 'Outward', ru: 'Наружу' } },
        { value: 'in', label: { en: 'Inward', ru: 'Внутрь' } },
        { value: 'both', label: { en: 'Both', ru: 'В обе стороны' } },
      ],
    },
    mirror: {
      type: 'boolean',
      label: { en: 'Mirror', ru: 'Зеркало' },
      default: false,
    },
    closeShape: {
      type: 'boolean',
      label: { en: 'Close Shape', ru: 'Замыкать форму' },
      default: true,
      visibleWhen: { field: 'layout', equals: 'radial' },
    },
    rotate: {
      type: 'boolean',
      label: { en: 'Rotate', ru: 'Вращать' },
      default: false,
      visibleWhen: { field: 'layout', equals: 'radial' },
    },
    rotationSpeed: {
      type: 'number',
      label: { en: 'Rotation Speed', ru: 'Скорость вращения' },
      default: 1,
      visibleWhen: { field: 'rotate', equals: true },
      min: 0,
      max: 6,
      step: 0.1,
    },
    startAngleDeg: {
      type: 'number',
      label: { en: 'Start Angle', ru: 'Стартовый угол' },
      default: -90,
      visibleWhen: { field: 'layout', equals: 'radial' },
      min: -360,
      max: 360,
      step: 1,
    },
    arcSpanDeg: {
      type: 'number',
      label: { en: 'Arc Span', ru: 'Длина дуги' },
      default: 360,
      visibleWhen: { field: 'layout', equals: 'radial' },
      min: 15,
      max: 360,
      step: 1,
    },
    radiusRatio: {
      type: 'number',
      label: { en: 'Radius', ru: 'Базовый радиус' },
      default: 0.23,
      visibleWhen: { field: 'layout', equals: 'radial' },
      min: 0.05,
      max: 0.45,
      step: 0.01,
    },
    amplitudeRatio: {
      type: 'number',
      label: { en: 'Amplitude', ru: 'Амплитуда' },
      default: 0.32,
      min: 0.05,
      max: 0.6,
      step: 0.01,
    },
    yOffsetRatio: {
      type: 'number',
      label: { en: 'Vertical Offset', ru: 'Вертикальный сдвиг' },
      default: 0,
      visibleWhen: { field: 'layout', equals: 'cartesian' },
      min: -0.45,
      max: 0.45,
      step: 0.01,
    },
    lineWidth: {
      type: 'number',
      label: { en: 'Line Width', ru: 'Толщина линии' },
      default: 3,
      visibleWhen: { field: 'renderMode', equals: ['line', 'area', 'bars+line'] },
      min: 1,
      max: 24,
      step: 0.5,
    },
    dotSize: {
      type: 'number',
      label: { en: 'Dot Size', ru: 'Размер точки' },
      default: 5,
      visibleWhen: { field: 'renderMode', equals: 'dots' },
      min: 1,
      max: 24,
      step: 0.5,
    },
    barWidthRatio: {
      type: 'number',
      label: { en: 'Bar Width', ru: 'Ширина столбца' },
      default: 0.72,
      visibleWhen: { field: 'renderMode', equals: ['bars', 'bars+line'] },
      min: 0.1,
      max: 1,
      step: 0.01,
    },
    gapRatio: {
      type: 'number',
      label: { en: 'Gap', ru: 'Зазор' },
      default: 0.15,
      visibleWhen: { field: 'renderMode', equals: ['bars', 'bars+line'] },
      min: 0,
      max: 0.75,
      step: 0.01,
    },
    cornerRadius: {
      type: 'number',
      label: { en: 'Corner Radius', ru: 'Скругление' },
      default: 4,
      visibleWhen: { field: 'renderMode', equals: ['bars', 'bars+line'] },
      min: 0,
      max: 40,
      step: 1,
    },
    opacity: {
      type: 'number',
      label: { en: 'Opacity', ru: 'Прозрачность' },
      default: 1,
      min: 0.05,
      max: 1,
      step: 0.01,
    },
    glow: {
      type: 'number',
      label: { en: 'Glow', ru: 'Свечение' },
      default: 0.35,
      min: 0,
      max: 2,
      step: 0.05,
    },
    fillOpacity: {
      type: 'number',
      label: { en: 'Fill Opacity', ru: 'Прозрачность заливки' },
      default: 0.26,
      visibleWhen: { field: 'renderMode', equals: 'area' },
      min: 0,
      max: 1,
      step: 0.01,
    },
    strokeOpacity: {
      type: 'number',
      label: { en: 'Stroke Opacity', ru: 'Прозрачность контура' },
      default: 0.95,
      min: 0,
      max: 1,
      step: 0.01,
    },
    colorOffset: {
      type: 'number',
      label: { en: 'Color Offset', ru: 'Сдвиг палитры' },
      default: 0,
      min: 0,
      max: 1,
      step: 0.01,
    },
    colorRange: {
      type: 'number',
      label: { en: 'Color Range', ru: 'Диапазон палитры' },
      default: 1,
      min: 0.1,
      max: 2,
      step: 0.01,
    },
    colorMirror: {
      type: 'boolean',
      label: { en: 'Mirror Colors', ru: 'Зеркалить цвета' },
      default: false,
    },
    sampleSmoothing: {
      type: 'number',
      label: { en: 'Sample Smoothing', ru: 'Сглаживание сэмплов' },
      default: 0.4,
      min: 0,
      max: 1,
      step: 0.01,
    },
    minValue: {
      type: 'number',
      label: { en: 'Minimum Level', ru: 'Минимальный уровень' },
      default: 0,
      min: 0,
      max: 0.5,
      step: 0.01,
    },
    beatBoost: {
      type: 'number',
      label: { en: 'Beat Boost', ru: 'Усиление на бите' },
      default: 1.2,
      min: 0,
      max: 3,
      step: 0.05,
    },
    taper: {
      type: 'number',
      label: { en: 'Edge Taper', ru: 'Тейпер по краям' },
      default: 0,
      min: -1,
      max: 1,
      step: 0.01,
    },
  },
} satisfies SpectrumDefinition;
