import { findStructuralSegments, rankHighlightCandidates, segmentFullTrack, type HighlightCandidate } from './highlightDetection.js';
import { computeTrackCurveMeyda } from './meydaAnalysis.js';

// Scene granularity for the AI-storyline pipeline (analysis/storylineGeneration.ts) — fixed and
// independent of the highlight length picker (windowSec below), which exists for a different
// feature (highlight clip length) entirely.
const FULL_TRACK_MIN_SEG_SEC = 12;

export interface HighlightAnalyzeRequest {
  type: 'analyze';
  mono: Float32Array;
  sampleRate: number;
  /** Highlight clip length, in seconds. Omit when the caller only wants fullSegments/curve (the
   * AI-storyline tab) — candidates/structuralSegments are skipped entirely rather than computed
   * from a meaningless default. */
  windowSec?: number;
}

export type HighlightWorkerInMsg = HighlightAnalyzeRequest;

export type HighlightWorkerOutMsg =
  | { type: 'progress'; ratio: number }
  | {
      type: 'result';
      candidates: HighlightCandidate[];
      structuralSegments: HighlightCandidate[];
      /** Whole-track coverage for the AI-storyline pipeline — see segmentFullTrack's doc comment.
       * Always computed, independent of windowSec. */
      fullSegments: HighlightCandidate[];
      curveDt: number;
      curveEnergy: Float32Array;
    }
  | { type: 'error'; message: string };

self.onmessage = (e: MessageEvent<HighlightWorkerInMsg>) => {
  const msg = e.data;
  if (msg.type !== 'analyze') return;
  try {
    const curve = computeTrackCurveMeyda(msg.mono, msg.sampleRate, (ratio) => {
      self.postMessage({ type: 'progress', ratio } satisfies HighlightWorkerOutMsg);
    });

    const windowSec = msg.windowSec;
    const candidates = windowSec != null ? rankHighlightCandidates(curve, { windowSec }) : [];
    const structuralSegments = windowSec != null
      ? findStructuralSegments(curve, { minSegSec: Math.max(8, windowSec * 0.5), maxSegSec: windowSec * 3, topN: 5 })
      : [];
    const fullSegments = segmentFullTrack(curve, { minSegSec: FULL_TRACK_MIN_SEG_SEC });
    self.postMessage(
      {
        type: 'result',
        candidates,
        structuralSegments,
        fullSegments,
        curveDt: curve.dt,
        curveEnergy: curve.energy,
      } satisfies HighlightWorkerOutMsg,
      { transfer: [curve.energy.buffer] },
    );
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : String(err),
    } satisfies HighlightWorkerOutMsg);
  }
};
