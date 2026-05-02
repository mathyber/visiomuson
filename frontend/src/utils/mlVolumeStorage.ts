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
