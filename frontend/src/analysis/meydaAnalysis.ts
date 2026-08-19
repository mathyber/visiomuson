import Meyda from 'meyda/dist/esm/main.js';
import type { TrackCurve } from './highlightDetection.js';
import { checkerboardNovelty, DEFAULT_NOVELTY_RADIUS_SEC } from './selfSimilarity.js';

const BUFFER_SIZE = 4096;
// ~0.25s, matching essentia's granularity. `checkerboardNovelty` below is O(totalHops *
// radiusFrames^2); at a fine hop (e.g. 1024 ≈ 0.023s) a real multi-minute track produces both a
// much larger totalHops *and* a proportionally larger radiusFrames (same DEFAULT_NOVELTY_RADIUS_SEC
// spans more frames at a finer dt), compounding into a ~1000x heavier computation that runs with
// zero progress feedback (it happens after the per-frame loop, all in one synchronous call) —
// looks exactly like a hang stuck at 100%. Structural boundaries don't need sub-second precision
// anyway, so there's no quality reason to analyze this finely.
const HOP_SIZE = 11025;
const CHROMA_BANDS = 12;

interface MeydaFrameFeatures {
  rms?: number;
  chroma?: number[];
  amplitudeSpectrum?: Float32Array;
}

/** Half-wave rectified spectral flux — standard onset-strength definition (sum of bin-wise magnitude increases). */
function spectralFlux(spectrum: Float32Array, prevSpectrum: Float32Array): number {
  let sum = 0;
  const n = Math.min(spectrum.length, prevSpectrum.length);
  for (let i = 0; i < n; i++) {
    const diff = spectrum[i] - prevSpectrum[i];
    if (diff > 0) sum += diff;
  }
  return sum;
}

export interface TrackFeatureFrames {
  dt: number;
  energy: Float32Array;
  onset: Float32Array;
  /** Per-frame 12-bin chroma vectors, kept around (not reduced to novelty yet) so a caller needing
   * more than one novelty radius — see `noveltyFromChroma` — doesn't have to re-run this expensive
   * per-frame extraction loop just to get a differently-smoothed novelty curve from the same audio. */
  chromaMatrix: Float32Array[];
}

/**
 * The expensive part of track analysis: one Meyda extraction per hop, producing RMS energy,
 * spectral-flux onset strength, and raw chroma vectors — no novelty yet (see `noveltyFromChroma`).
 *
 * Flux is computed here from Meyda's `amplitudeSpectrum` rather than requesting its own
 * `spectralFlux` feature — that extractor throws in a strict-mode ESM context (it assigns to an
 * undeclared `x`, which silently created a global in old non-strict scripts but is a
 * ReferenceError under ES module strict mode; see meyda/dist/esm/extractors/spectralFlux.js).
 */
export function computeTrackFeatureFrames(
  mono: Float32Array,
  sampleRate: number,
  onProgress?: (ratio: number) => void,
): TrackFeatureFrames {
  Meyda.sampleRate = sampleRate;
  Meyda.bufferSize = BUFFER_SIZE;
  Meyda.chromaBands = CHROMA_BANDS;

  const totalHops = Math.max(1, Math.floor((mono.length - BUFFER_SIZE) / HOP_SIZE) + 1);
  const energy = new Float32Array(totalHops);
  const onset = new Float32Array(totalHops);
  const chromaMatrix: Float32Array[] = new Array(totalHops);

  let prevSpectrum: Float32Array | null = null;
  const progressStep = Math.max(1, Math.floor(totalHops / 50));

  for (let i = 0; i < totalHops; i++) {
    const start = i * HOP_SIZE;
    const slice = mono.subarray(start, start + BUFFER_SIZE);
    let frame = slice;
    if (slice.length !== BUFFER_SIZE) {
      const padded = new Float32Array(BUFFER_SIZE);
      padded.set(slice);
      frame = padded;
    }

    const features = Meyda.extract(['rms', 'chroma', 'amplitudeSpectrum'], frame) as MeydaFrameFeatures | null;
    energy[i] = features?.rms ?? 0;
    chromaMatrix[i] = features?.chroma ? Float32Array.from(features.chroma) : new Float32Array(CHROMA_BANDS);

    const spectrum = features?.amplitudeSpectrum ?? null;
    onset[i] = spectrum && prevSpectrum ? spectralFlux(spectrum, prevSpectrum) : 0;
    if (spectrum) prevSpectrum = spectrum;

    if (onProgress && i % progressStep === 0) onProgress(i / totalHops);
  }
  onProgress?.(1);

  const dt = HOP_SIZE / sampleRate;
  return { dt, energy, onset, chromaMatrix };
}

/** Foote-style novelty from an already-computed chroma matrix at a given kernel radius — cheap
 * relative to `computeTrackFeatureFrames`, so a caller needing a different radius than the default
 * (see `STORY_NOVELTY_RADIUS_SEC`) can call this again instead of re-extracting from audio. */
export function noveltyFromChroma(chromaMatrix: Float32Array[], dt: number, radiusSec: number): Float32Array {
  const radiusFrames = Math.max(1, Math.round(radiusSec / dt));
  return checkerboardNovelty(chromaMatrix, radiusFrames);
}

/**
 * Same `TrackCurve` shape as `computeTrackCurve`/`computeTrackCurveEssentia`: RMS + spectral flux
 * for energy+onset, and a chroma self-similarity checkerboard novelty (at the default, structural-
 * detection radius — see `STORY_NOVELTY_RADIUS_SEC` for the fast-cut story pipeline's own narrower
 * radius) for `findStructuralSegments` — same idea as the essentia engine (harmony-aware
 * boundaries, not just loudness), but via a pure-JS MIT-licensed feature extractor instead of a
 * WASM MIR library.
 */
export function computeTrackCurveMeyda(
  mono: Float32Array,
  sampleRate: number,
  onProgress?: (ratio: number) => void,
): TrackCurve {
  const { dt, energy, onset, chromaMatrix } = computeTrackFeatureFrames(mono, sampleRate, onProgress);
  const novelty = noveltyFromChroma(chromaMatrix, dt, DEFAULT_NOVELTY_RADIUS_SEC);
  return { dt, energy, onset, novelty };
}
