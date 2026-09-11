import { PREVIEW_WIDTHS, type PreviewWidth } from '../components/CanvasArea.js';

/** Same key as main editor (`App.tsx`) — preview / account audio tabs read the same default. */
export const ML_VOLUME_STORAGE_KEY = 'ml_volume';

export function readMlVolume(): number {
  const saved = localStorage.getItem(ML_VOLUME_STORAGE_KEY);
  const v = saved !== null ? parseFloat(saved) : 1;
  return Number.isFinite(v) ? Math.max(0, Math.min(1.5, v)) : 1;
}

export function writeMlVolume(v: number): void {
  localStorage.setItem(ML_VOLUME_STORAGE_KEY, String(Math.max(0, Math.min(1.5, v))));
}

export const ML_LOOP_STORAGE_KEY = 'ml_loop';

export function readMlLoop(): boolean {
  return localStorage.getItem(ML_LOOP_STORAGE_KEY) === '1';
}

export function writeMlLoop(v: boolean): void {
  localStorage.setItem(ML_LOOP_STORAGE_KEY, v ? '1' : '0');
}

export const ML_MUTED_STORAGE_KEY = 'ml_muted';

export function readMlMuted(): boolean {
  return localStorage.getItem(ML_MUTED_STORAGE_KEY) === '1';
}

export function writeMlMuted(v: boolean): void {
  localStorage.setItem(ML_MUTED_STORAGE_KEY, v ? '1' : '0');
}

export const ML_PREVIEW_WIDTH_STORAGE_KEY = 'ml_preview_width';

export function readMlPreviewWidth(): PreviewWidth {
  const saved = localStorage.getItem(ML_PREVIEW_WIDTH_STORAGE_KEY);
  const v = saved !== null ? Number(saved) : NaN;
  return (PREVIEW_WIDTHS as readonly number[]).includes(v) ? (v as PreviewWidth) : 1280;
}

export function writeMlPreviewWidth(v: PreviewWidth): void {
  localStorage.setItem(ML_PREVIEW_WIDTH_STORAGE_KEY, String(v));
}
