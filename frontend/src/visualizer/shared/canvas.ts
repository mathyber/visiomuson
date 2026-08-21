export interface Gradient {
  addColorStop(offset: number, color: string): void;
}

export interface Ctx2D {
  roundRect(x: number, y: number, w: number, actualH: number, clampedR: number): unknown;
  strokeRect(arg0: number, arg1: number, arg2: number, arg3: number): unknown;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  ellipse(x: number, y: number, radiusX: number, radiusY: number, rotation: number, startAngle: number, endAngle: number, anticlockwise?: boolean): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): void;
  closePath(): void;
  stroke(): void;
  fill(): void;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): Gradient;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): Gradient;
  fillRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  strokeText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  // unknown — избегаем конфликта между CanvasGradient|CanvasPattern (DOM) и SKRSContext2D
  fillStyle: unknown;
  strokeStyle: unknown;
  shadowColor: unknown;
  shadowBlur: number;
  lineWidth: number;
  setLineDash(segments: number[]): void;
  lineDashOffset: number;
  lineCap: string;
  lineJoin: string;
  globalAlpha: number;
  globalCompositeOperation: string;
  filter: string;
  textAlign: string;
  textBaseline: string;
  font: string;
  rect(x: number, y: number, w: number, h: number): void;
  clip(): void;
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  drawImage: any;
}
