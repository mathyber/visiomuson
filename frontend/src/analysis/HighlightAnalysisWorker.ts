import { findStructuralSegments, rankHighlightCandidates, type HighlightCandidate } from './highlightDetection.js';
import { computeTrackCurveMeyda } from './meydaAnalysis.js';

export interface HighlightAnalyzeRequest {
  type: 'analyze';
  mono: Float32Array;
  sampleRate: number;
  /** Highlight clip length, in seconds. */
  windowSec: number;
}

export type HighlightWorkerInMsg = HighlightAnalyzeRequest;

export type HighlightWorkerOutMsg =
  | { type: 'progress'; ratio: number }
  | {
      type: 'result';
      candidates: HighlightCandidate[];
      structuralSegments: HighlightCandidate[];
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
    const candidates = rankHighlightCandidates(curve, { windowSec });
    const structuralSegments = findStructuralSegments(curve, { minSegSec: Math.max(8, windowSec * 0.5), maxSegSec: windowSec * 3, topN: 5 });
    self.postMessage(
      {
        type: 'result',
        candidates,
        structuralSegments,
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
