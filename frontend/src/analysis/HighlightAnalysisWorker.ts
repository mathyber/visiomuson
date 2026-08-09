import { computeTrackCurve, findStructuralSegments, rankHighlightCandidates, type HighlightCandidate } from './highlightDetection.js';

export type HighlightEngine = 'builtin' | 'essentia' | 'meyda';

export interface HighlightAnalyzeRequest {
  type: 'analyze';
  mono: Float32Array;
  sampleRate: number;
  windowSec: number;
  engine: HighlightEngine;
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
  void (async () => {
    try {
      const onProgress = (ratio: number) => {
        self.postMessage({ type: 'progress', ratio } satisfies HighlightWorkerOutMsg);
      };
      let curve;
      if (msg.engine === 'essentia') {
        curve = await (await import('./essentiaAnalysis.js')).computeTrackCurveEssentia(msg.mono, msg.sampleRate, onProgress);
      } else if (msg.engine === 'meyda') {
        curve = (await import('./meydaAnalysis.js')).computeTrackCurveMeyda(msg.mono, msg.sampleRate, onProgress);
      } else {
        curve = computeTrackCurve(msg.mono, msg.sampleRate, onProgress);
      }

      const candidates = rankHighlightCandidates(curve, { windowSec: msg.windowSec });
      const structuralSegments = findStructuralSegments(curve, {
        minSegSec: Math.max(8, msg.windowSec * 0.5),
        maxSegSec: msg.windowSec * 3,
        topN: 5,
      });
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
  })();
};
