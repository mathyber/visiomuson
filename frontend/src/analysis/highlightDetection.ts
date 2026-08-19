export interface TrackCurve {
  dt: number;
  energy: Float32Array;
  onset: Float32Array;
  novelty: Float32Array;
}

export interface HighlightCandidate {
  startSec: number;
  endSec: number;
  score: number;
}

export interface StorySegmentSummary {
  index: number;
  startSec: number;
  endSec: number;
  /** All four below are track-relative (normalized against this track's own max), not absolute
   * loudness — the AI story generator (backend/src/aiStory/systemPrompt.ts) reads them that way. */
  energyAvg: number;
  energyPeak: number;
  onsetDensity: number;
  noveltyEdge: number;
}

export function downmixToMono(buffer: AudioBuffer): Float32Array {
  const ch0 = buffer.getChannelData(0);
  if (buffer.numberOfChannels === 1) return new Float32Array(ch0);
  const ch1 = buffer.getChannelData(1);
  const mono = new Float32Array(ch0.length);
  for (let i = 0; i < ch0.length; i++) mono[i] = (ch0[i] + ch1[i]) * 0.5;
  return mono;
}

function prefixSum(values: Float32Array): Float64Array {
  const sums = new Float64Array(values.length + 1);
  for (let i = 0; i < values.length; i++) sums[i + 1] = sums[i] + values[i];
  return sums;
}

function windowAvg(prefix: Float64Array, start: number, end: number): number {
  const n = end - start;
  if (n <= 0) return 0;
  return (prefix[end] - prefix[start]) / n;
}

function localMinIndex(values: Float32Array, center: number, radius: number): number {
  const lo = Math.max(0, center - radius);
  const hi = Math.min(values.length - 1, center + radius);
  let bestIdx = center;
  let bestVal = center >= 0 && center < values.length ? values[center] : Infinity;
  for (let i = lo; i <= hi; i++) {
    if (values[i] < bestVal) {
      bestVal = values[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Mirror of localMinIndex, for snapping a boundary TO a nearby transient (segmentFullTrack) rather
 * than away from one (localMinIndex's use in rankHighlightCandidates, snapping a highlight clip's
 * edges into a quiet gap so the audio doesn't cut mid-beat — the opposite goal). */
function localMaxIndex(values: Float32Array, center: number, radius: number): number {
  const lo = Math.max(0, center - radius);
  const hi = Math.min(values.length - 1, center + radius);
  let bestIdx = center;
  let bestVal = center >= 0 && center < values.length ? values[center] : -Infinity;
  for (let i = lo; i <= hi; i++) {
    if (values[i] > bestVal) {
      bestVal = values[i];
      bestIdx = i;
    }
  }
  return bestIdx;
}

export interface RankHighlightsOptions {
  /** Target segment length in seconds — short (15-60s) suits short-form/vertical export, longer for a single "best of" pick. */
  windowSec: number;
  topN?: number;
  stepSec?: number;
}

/**
 * Ranks non-overlapping candidate windows by a weighted mix of average loudness and onset
 * density, then snaps each boundary to the nearest local energy dip so cuts don't land
 * mid-beat/mid-word. A heuristic proxy for "representative"/"punchy" — not true chorus detection.
 */
export function rankHighlightCandidates(curve: TrackCurve, opts: RankHighlightsOptions): HighlightCandidate[] {
  const { windowSec, topN = 3, stepSec = 2 } = opts;
  const { dt, energy, onset } = curve;
  const totalFrames = energy.length;
  const trackDurationSec = totalFrames * dt;
  if (totalFrames === 0 || windowSec <= 0) return [];

  if (trackDurationSec <= windowSec) {
    return [{ startSec: 0, endSec: trackDurationSec, score: 100 }];
  }

  const framesPerWindow = Math.max(1, Math.round(windowSec / dt));
  const stepFrames = Math.max(1, Math.round(stepSec / dt));
  const energyPrefix = prefixSum(energy);
  const onsetPrefix = prefixSum(onset);

  interface RawWindow {
    startFrame: number;
    endFrame: number;
    energyAvg: number;
    onsetAvg: number;
  }
  const raw: RawWindow[] = [];
  for (let start = 0; start + framesPerWindow <= totalFrames; start += stepFrames) {
    const end = start + framesPerWindow;
    raw.push({
      startFrame: start,
      endFrame: end,
      energyAvg: windowAvg(energyPrefix, start, end),
      onsetAvg: windowAvg(onsetPrefix, start, end),
    });
  }
  if (raw.length === 0) return [];

  let minE = Infinity, maxE = -Infinity, minO = Infinity, maxO = -Infinity;
  for (const r of raw) {
    if (r.energyAvg < minE) minE = r.energyAvg;
    if (r.energyAvg > maxE) maxE = r.energyAvg;
    if (r.onsetAvg < minO) minO = r.onsetAvg;
    if (r.onsetAvg > maxO) maxO = r.onsetAvg;
  }
  const rangeE = Math.max(1e-9, maxE - minE);
  const rangeO = Math.max(1e-9, maxO - minO);

  const scored = raw
    .map((r) => ({
      ...r,
      weighted: ((r.energyAvg - minE) / rangeE) * 0.55 + ((r.onsetAvg - minO) / rangeO) * 0.45,
    }))
    .sort((a, b) => b.weighted - a.weighted);

  const minCenterGapFrames = framesPerWindow * 0.6;
  const picked: typeof scored = [];
  for (const cand of scored) {
    const candCenter = (cand.startFrame + cand.endFrame) / 2;
    const tooClose = picked.some((p) => Math.abs(candCenter - (p.startFrame + p.endFrame) / 2) < minCenterGapFrames);
    if (tooClose) continue;
    picked.push(cand);
    if (picked.length >= topN) break;
  }

  const maxScore = picked[0]?.weighted ?? 1;
  const snapRadiusFrames = Math.max(1, Math.round(Math.min(3, windowSec * 0.15) / dt));

  return picked
    .sort((a, b) => a.startFrame - b.startFrame)
    .map((p) => {
      const snappedStart = localMinIndex(energy, p.startFrame, snapRadiusFrames);
      const snappedEnd = localMinIndex(energy, p.endFrame, snapRadiusFrames);
      const startFrame = Math.min(snappedStart, snappedEnd - 1);
      const endFrame = Math.max(snappedEnd, startFrame + 1);
      return {
        startSec: Math.max(0, startFrame * dt),
        endSec: Math.min(trackDurationSec, endFrame * dt),
        score: Math.round((p.weighted / maxScore) * 100),
      };
    });
}

function meanAndStd(values: Float32Array): { mean: number; std: number } {
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  const mean = values.length > 0 ? sum / values.length : 0;
  let variance = 0;
  for (let i = 0; i < values.length; i++) variance += (values[i] - mean) ** 2;
  const std = values.length > 0 ? Math.sqrt(variance / values.length) : 0;
  return { mean, std };
}

/**
 * The `topN` local maxima of `novelty` by height, at least `minGapFrames` apart — ranked by
 * prominence rather than an absolute threshold. Novelty scale/noise floor varies wildly between
 * analysis backends (different feature extractors, different frame rates), so a fixed
 * mean+stddev cutoff that works for one produces zero or spurious boundaries for another; ranking
 * candidates and taking the strongest ones is scale-independent.
 */
function findBoundaryFrames(novelty: Float32Array, minGapFrames: number, maxBoundaries: number): number[] {
  const candidates: Array<{ frame: number; height: number }> = [];
  for (let i = 1; i < novelty.length - 1; i++) {
    if (novelty[i] >= novelty[i - 1] && novelty[i] >= novelty[i + 1]) {
      candidates.push({ frame: i, height: novelty[i] });
    }
  }
  candidates.sort((a, b) => b.height - a.height);

  const picked: number[] = [];
  for (const c of candidates) {
    if (picked.some((f) => Math.abs(f - c.frame) < minGapFrames)) continue;
    picked.push(c.frame);
    if (picked.length >= maxBoundaries) break;
  }
  return picked.sort((a, b) => a - b);
}

export interface FindStructuralSegmentsOptions {
  minSegSec?: number;
  maxSegSec?: number;
  topN?: number;
}

/**
 * Splits the track at detected section-change points (novelty peaks) instead of scanning a
 * fixed-length window — surfaces musically "complete" chunks (e.g. a whole verse) even when
 * they're quieter than the track's loudest moment, which `rankHighlightCandidates` would skip.
 * Segments are scored by how strong their boundary transitions are, not by loudness.
 */
export function findStructuralSegments(curve: TrackCurve, opts: FindStructuralSegmentsOptions = {}): HighlightCandidate[] {
  const { minSegSec = 12, maxSegSec = 90, topN = 3 } = opts;
  const { dt, novelty } = curve;
  const totalFrames = novelty.length;
  const trackDurationSec = totalFrames * dt;
  if (totalFrames === 0) return [];

  const { mean } = meanAndStd(novelty);
  const minGapFrames = Math.max(1, Math.round((minSegSec / 2) / dt));
  const maxBoundaries = Math.max(6, topN * 3);
  const boundaryFrames = findBoundaryFrames(novelty, minGapFrames, maxBoundaries);

  const frames = [0, ...boundaryFrames, totalFrames].filter((f, i, arr) => arr.indexOf(f) === i).sort((a, b) => a - b);
  if (frames.length < 2) return [];

  interface RawSeg { startFrame: number; endFrame: number; edgeNovelty: number; durSec: number; }
  const allSegs: RawSeg[] = [];
  for (let i = 0; i < frames.length - 1; i++) {
    const startFrame = frames[i];
    const endFrame = frames[i + 1];
    const startNovelty = startFrame === 0 ? mean : novelty[startFrame];
    const endNovelty = endFrame >= totalFrames ? mean : novelty[endFrame];
    allSegs.push({
      startFrame, endFrame,
      durSec: (endFrame - startFrame) * dt,
      edgeNovelty: (startNovelty + endNovelty) / 2,
    });
  }
  if (allSegs.length === 0) return [];

  // Real music has harmonic movement within a section (chord changes every 1-4s) as well as at
  // true section boundaries, so boundary detection alone can't tell them apart — many detected
  // segments end up shorter than a real section. Rather than silently returning nothing when the
  // strict bounds reject everything, progressively relax them before giving up.
  let raw = allSegs.filter((s) => s.durSec >= minSegSec && s.durSec <= maxSegSec);
  if (raw.length === 0) {
    raw = allSegs.filter((s) => s.durSec >= minSegSec * 0.5 && s.durSec <= maxSegSec * 1.5);
  }
  if (raw.length === 0) {
    raw = [...allSegs].sort((a, b) => b.durSec - a.durSec).slice(0, topN);
  }

  raw.sort((a, b) => b.edgeNovelty - a.edgeNovelty);
  const picked = raw.slice(0, topN);
  const maxEdge = picked[0]?.edgeNovelty ?? 1;

  return picked
    .sort((a, b) => a.startFrame - b.startFrame)
    .map((s) => ({
      startSec: Math.max(0, s.startFrame * dt),
      endSec: Math.min(trackDurationSec, s.endFrame * dt),
      score: Math.round((s.edgeNovelty / Math.max(1e-9, maxEdge)) * 100),
    }));
}

export interface SegmentFullTrackOptions {
  minSegSec?: number;
  maxBoundaries?: number;
}

/**
 * Experimental: unlike findStructuralSegments (which keeps only the topN most prominent
 * sections), this covers the whole track end-to-end — the input for an audio-driven timeline/
 * "story" generator, which needs every second accounted for, not just the standout moments.
 * Segments below minSegSec are merged into their neighbor rather than dropped, since dropping
 * would leave gaps in track coverage.
 */
export function segmentFullTrack(curve: TrackCurve, opts: SegmentFullTrackOptions = {}): HighlightCandidate[] {
  const { minSegSec = 8, maxBoundaries = 40 } = opts;
  const { dt, novelty, onset } = curve;
  const totalFrames = novelty.length;
  const trackDurationSec = totalFrames * dt;
  if (totalFrames === 0) return [];

  const minGapFrames = Math.max(1, Math.round(minSegSec / 2 / dt));
  const rawBoundaryFrames = findBoundaryFrames(novelty, minGapFrames, maxBoundaries);
  // The novelty curve is smoothed over a multi-second kernel (see selfSimilarity.ts), so its peaks
  // land near a real section change but rarely exactly on one — snap each boundary to the nearest
  // local onset-strength peak (an actual transient/hit) within a short window, so a cut lands on a
  // musical event instead of up to a kernel-radius away from it. Track start/end (added below,
  // after this) are never snapped.
  const onsetSnapRadiusFrames = Math.max(1, Math.round(Math.min(1.5, minSegSec * 0.4) / dt));
  const boundaryFrames = rawBoundaryFrames.map((f) => localMaxIndex(onset, f, onsetSnapRadiusFrames));
  const frames = [0, ...boundaryFrames, totalFrames].filter((f, i, arr) => arr.indexOf(f) === i).sort((a, b) => a - b);
  if (frames.length < 2) {
    return [{ startSec: 0, endSec: trackDurationSec, score: 100 }];
  }

  const { mean } = meanAndStd(novelty);
  interface RawSeg { startFrame: number; endFrame: number; edgeNovelty: number; }
  const rawSegs: RawSeg[] = [];
  for (let i = 0; i < frames.length - 1; i++) {
    const startFrame = frames[i];
    const endFrame = frames[i + 1];
    const startNovelty = startFrame === 0 ? mean : novelty[startFrame];
    const endNovelty = endFrame >= totalFrames ? mean : novelty[endFrame];
    rawSegs.push({ startFrame, endFrame, edgeNovelty: (startNovelty + endNovelty) / 2 });
  }

  const minSegFrames = Math.max(1, Math.round(minSegSec / dt));
  const merged: RawSeg[] = [];
  for (const seg of rawSegs) {
    const prev = merged[merged.length - 1];
    if (prev && prev.endFrame - prev.startFrame < minSegFrames) {
      prev.endFrame = seg.endFrame;
      prev.edgeNovelty = seg.edgeNovelty;
    } else {
      merged.push({ ...seg });
    }
  }
  if (merged.length > 1) {
    const last = merged[merged.length - 1];
    if (last.endFrame - last.startFrame < minSegFrames) {
      merged[merged.length - 2].endFrame = last.endFrame;
      merged.pop();
    }
  }

  const maxEdge = Math.max(1e-9, ...merged.map((s) => s.edgeNovelty));
  return merged.map((s) => ({
    startSec: Math.max(0, s.startFrame * dt),
    endSec: Math.min(trackDurationSec, s.endFrame * dt),
    score: Math.round((s.edgeNovelty / maxEdge) * 100),
  }));
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/**
 * Per-segment numeric features for the AI story generator (backend/src/aiStory/systemPrompt.ts) —
 * takes `segmentFullTrack`'s gapless segments and reduces the underlying curve to four
 * track-relative (normalized against this track's own max, not absolute loudness) numbers per
 * segment. `noveltyEdge` reuses each candidate's own `score` (already the same 0..1-normalized
 * edge-novelty `segmentFullTrack` computed internally, just scaled 0-100 there) rather than
 * recomputing it — one source of truth for that number.
 */
export function summarizeSegments(curve: TrackCurve, segments: HighlightCandidate[]): StorySegmentSummary[] {
  const { dt, energy, onset } = curve;
  const energyPrefix = prefixSum(energy);
  const onsetPrefix = prefixSum(onset);

  let maxEnergy = 1e-9;
  for (let i = 0; i < energy.length; i++) if (energy[i] > maxEnergy) maxEnergy = energy[i];
  let maxOnset = 1e-9;
  for (let i = 0; i < onset.length; i++) if (onset[i] > maxOnset) maxOnset = onset[i];

  return segments.map((seg, index) => {
    const startFrame = Math.max(0, Math.min(energy.length, Math.round(seg.startSec / dt)));
    const endFrame = Math.max(startFrame + 1, Math.min(energy.length, Math.round(seg.endSec / dt)));
    let peak = 0;
    for (let i = startFrame; i < endFrame; i++) if (energy[i] > peak) peak = energy[i];
    return {
      index,
      startSec: seg.startSec,
      endSec: seg.endSec,
      energyAvg: clamp01(windowAvg(energyPrefix, startFrame, endFrame) / maxEnergy),
      energyPeak: clamp01(peak / maxEnergy),
      onsetDensity: clamp01(windowAvg(onsetPrefix, startFrame, endFrame) / maxOnset),
      noveltyEdge: clamp01(seg.score / 100),
    };
  });
}
