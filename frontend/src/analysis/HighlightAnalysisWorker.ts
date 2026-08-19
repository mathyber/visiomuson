import {
  findStructuralSegments,
  rankHighlightCandidates,
  segmentFullTrack,
  summarizeSegments,
  type HighlightCandidate,
  type StorySegmentSummary,
  type TrackCurve,
} from './highlightDetection.js';
import { computeTrackCurveMeyda, computeTrackFeatureFrames, noveltyFromChroma } from './meydaAnalysis.js';
import { STORY_NOVELTY_RADIUS_SEC } from './selfSimilarity.js';

export interface HighlightAnalyzeRequest {
  type: 'analyze';
  mono: Float32Array;
  sampleRate: number;
  /** Highlight clip length, in seconds. */
  windowSec: number;
  /** When true, also runs the full-track gapless segmentation + per-segment numeric summary that
   * feeds the AI story generator (see AiStoryTab.tsx) — same curve, cheap addition on top of the
   * one expensive Meyda pass. */
  story?: boolean;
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
      storySegments?: StorySegmentSummary[];
    }
  | { type: 'error'; message: string };

self.onmessage = (e: MessageEvent<HighlightWorkerInMsg>) => {
  const msg = e.data;
  if (msg.type !== 'analyze') return;
  try {
    const onProgress = (ratio: number) => {
      self.postMessage({ type: 'progress', ratio } satisfies HighlightWorkerOutMsg);
    };

    if (msg.story) {
      // Only the AI story pipeline needs this path (candidates/structuralSegments aren't consumed
      // there) — computed with a narrower novelty kernel than the default structural-detection
      // radius (see STORY_NOVELTY_RADIUS_SEC's doc comment) so segment boundaries land close to the
      // actual musical event, not smoothed over many seconds either side of it. Reuses the shared,
      // expensive per-frame extraction (computeTrackFeatureFrames) rather than duplicating it.
      const { dt, energy, onset, chromaMatrix } = computeTrackFeatureFrames(msg.mono, msg.sampleRate, onProgress);
      const novelty = noveltyFromChroma(chromaMatrix, dt, STORY_NOVELTY_RADIUS_SEC);
      const storyCurve: TrackCurve = { dt, energy, onset, novelty };
      // minSegSec lowered from segmentFullTrack's own default (8s) so individual segments are short
      // enough for a fast-cut, few-seconds-per-scene story (see aiStory/systemPrompt.ts) — a scene
      // can only be as short as the segment(s) it's built from. maxBoundaries kept comfortably under
      // aiStory/routes.ts's MAX_SEGMENTS (90) cap; segmentFullTrack merges short segments into
      // neighbors, so this bounds segment count without leaving gaps.
      const storySegments = summarizeSegments(storyCurve, segmentFullTrack(storyCurve, { minSegSec: 3, maxBoundaries: 70 }));
      self.postMessage(
        {
          type: 'result',
          candidates: [],
          structuralSegments: [],
          curveDt: dt,
          curveEnergy: energy,
          storySegments,
        } satisfies HighlightWorkerOutMsg,
        { transfer: [energy.buffer] },
      );
      return;
    }

    const curve = computeTrackCurveMeyda(msg.mono, msg.sampleRate, onProgress);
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
