export interface NormalizeRenderRangeInput {
  requestedStartSec?: number | null;
  requestedEndSec?: number | null;
  durationSec: number;
  fps: number;
}

export interface NormalizedRenderRange {
  startSec: number;
  endSec: number;
  startFrame: number;
  endFrame: number;
  totalFrames: number;
  durationSec: number;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function normalizeRenderRange(input: NormalizeRenderRangeInput): NormalizedRenderRange | null {
  const durationSec = Number.isFinite(input.durationSec) ? Math.max(0, input.durationSec) : 0;
  const fps = Number.isFinite(input.fps) ? input.fps : 0;
  if (durationSec <= 0 || fps <= 0) return null;

  const requestedStartSec = finiteOrNull(input.requestedStartSec) ?? 0;
  const requestedEndSec = finiteOrNull(input.requestedEndSec) ?? durationSec;

  const clampedStartSec = Math.max(0, Math.min(durationSec, requestedStartSec));
  const clampedEndSec = Math.max(0, Math.min(durationSec, requestedEndSec));
  if (clampedEndSec <= clampedStartSec) return null;

  const totalSourceFrames = Math.max(1, Math.ceil(durationSec * fps));
  const startFrame = Math.max(0, Math.min(totalSourceFrames - 1, Math.ceil(clampedStartSec * fps - 1e-9)));
  const endFrame = Math.max(startFrame + 1, Math.min(totalSourceFrames, Math.ceil(clampedEndSec * fps - 1e-9)));
  const startSec = startFrame / fps;
  const endSec = Math.min(durationSec, endFrame / fps);

  if (endFrame <= startFrame || endSec <= startSec) return null;

  return {
    startSec,
    endSec,
    startFrame,
    endFrame,
    totalFrames: endFrame - startFrame,
    durationSec: endSec - startSec,
  };
}
