/**
 * Real music has harmonic movement within a section too (chord changes every 1-4s), not just at
 * section boundaries. A short kernel radius reacts to those local changes as if they were section
 * boundaries; this needs to be wide enough to average them out and respond mainly to sustained
 * shifts in the chroma trajectory.
 */
export const DEFAULT_NOVELTY_RADIUS_SEC = 8;

/** Narrower kernel for the AI-story fast-cut pipeline (highlightDetection.ts's segmentFullTrack,
 * via meydaAnalysis.ts's noveltyFromChroma) — that path wants boundaries accurate to a couple of
 * seconds for short (3-10s) scenes. DEFAULT_NOVELTY_RADIUS_SEC's 8s kernel smooths over 16 seconds
 * of context either side of a boundary, which is right for verse/chorus-scale structural detection
 * (findStructuralSegments/rankHighlightCandidates) but far too coarse here — a boundary picked from
 * that smoothed curve can land several seconds away from the actual musical event it's meant to mark. */
export const STORY_NOVELTY_RADIUS_SEC = 2;

function l2Normalize(v: Float32Array): Float32Array {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] * v[i];
  const norm = Math.sqrt(sum) || 1;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / norm;
  return out;
}

/**
 * Cost is O(totalFrames * radiusFrames^2) — a caller whose frame rate is much finer than the
 * radius-in-seconds it was tuned against (e.g. seconds-scale `DEFAULT_NOVELTY_RADIUS_SEC` at a
 * ~20ms hop) can blow this up by orders of magnitude with no progress feedback, since it all runs
 * in one synchronous call. Clamped here as a backstop regardless of what any given caller passes.
 */
const MAX_RADIUS_FRAMES = 64;

/**
 * Foote-style checkerboard novelty over a self-similarity matrix built from per-frame feature
 * vectors (chroma/HPCP, MFCC, etc.) — peaks mark points where the feature trajectory changes
 * character, a proxy for section/harmonic boundaries. Engine-agnostic: works for any per-frame
 * feature vector sequence, not just one specific analysis backend.
 */
export function checkerboardNovelty(vectors: Float32Array[], radiusFrames: number): Float32Array {
  const n = vectors.length;
  const novelty = new Float32Array(n);
  if (n === 0) return novelty;
  const clampedRadius = Math.min(radiusFrames, MAX_RADIUS_FRAMES);
  const normed = vectors.map(l2Normalize);

  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - clampedRadius);
    const hi = Math.min(n - 1, i + clampedRadius);
    let sum = 0;
    let count = 0;
    for (let a = lo; a <= hi; a++) {
      const va = normed[a];
      const aBefore = a < i;
      for (let b = lo; b <= hi; b++) {
        const vb = normed[b];
        let dot = 0;
        for (let k = 0; k < va.length; k++) dot += va[k] * vb[k];
        sum += (aBefore === (b < i) ? 1 : -1) * dot;
        count++;
      }
    }
    novelty[i] = count > 0 ? sum / count : 0;
  }

  let min = Infinity, max = -Infinity;
  for (let i = 0; i < n; i++) {
    if (novelty[i] < min) min = novelty[i];
    if (novelty[i] > max) max = novelty[i];
  }
  const range = Math.max(1e-9, max - min);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (novelty[i] - min) / range;
  return out;
}
