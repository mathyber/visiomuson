/** Minimal canvas-like surface needed for offscreen texture rendering. */
export type CanvasLike = { getContext(type: '2d'): any };
export type CanvasFactory = (width: number, height: number) => CanvasLike;

let _factory: CanvasFactory | null = null;

/** Override the default factory. Call this once at startup in Node.js server context. */
export function setCanvasFactory(fn: CanvasFactory): void {
  _factory = fn;
}

/**
 * Create an offscreen canvas that works across all three render contexts:
 * - Browser main thread / Web Worker: OffscreenCanvas (modern browsers)
 * - Legacy browser fallback: document.createElement('canvas')
 * - Node.js server: custom factory set via setCanvasFactory()
 */
export function createOffscreenCanvas(width: number, height: number): CanvasLike {
  if (_factory) {
    return _factory(width, height);
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  throw new Error(
    'createOffscreenCanvas: no canvas implementation available. ' +
    'Call setCanvasFactory() before using effects that need offscreen canvases.'
  );
}
