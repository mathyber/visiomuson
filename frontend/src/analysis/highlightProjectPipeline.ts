import { sliceAudioBufferToWav } from '../audio/wavEncode.js';
import { api, type Layer, type Project, type ProjectSettings } from '../api/client.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_CROSSING_DETECTORS } from '@shared/audioDefaults.js';
import { downmixToMono, type HighlightCandidate } from './highlightDetection.js';
import type { HighlightWorkerInMsg, HighlightWorkerOutMsg } from './HighlightAnalysisWorker.js';
import HighlightAnalysisWorkerCtor from './HighlightAnalysisWorker?worker';

export function formatTime(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface HighlightDetectionResult {
  candidates: HighlightCandidate[];
  structuralSegments: HighlightCandidate[];
  curveDt: number;
  curveEnergy: Float32Array;
}

/** Runs the same off-thread Meyda-based detection HighlightsTab uses, wrapped as a promise. */
export function runHighlightDetection(
  buffer: AudioBuffer,
  windowSec: number,
  onProgress?: (ratio: number) => void,
): Promise<HighlightDetectionResult> {
  return new Promise((resolve, reject) => {
    const worker = new HighlightAnalysisWorkerCtor();

    worker.onmessage = (e: MessageEvent<HighlightWorkerOutMsg>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        onProgress?.(msg.ratio);
      } else if (msg.type === 'result') {
        worker.terminate();
        resolve({
          candidates: msg.candidates,
          structuralSegments: msg.structuralSegments,
          curveDt: msg.curveDt,
          curveEnergy: msg.curveEnergy,
        });
      } else if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(msg.message));
      }
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('Highlight analysis failed'));
    };

    const mono = downmixToMono(buffer);
    const req: HighlightWorkerInMsg = { type: 'analyze', mono, sampleRate: buffer.sampleRate, windowSec };
    worker.postMessage(req, [mono.buffer]);
  });
}

export interface FullTrackSegmentationResult {
  fullSegments: HighlightCandidate[];
  curveDt: number;
  curveEnergy: Float32Array;
}

/**
 * Same off-thread Meyda-based analysis as runHighlightDetection, but for the AI-storyline tab:
 * omits windowSec entirely so the worker skips computing the windowed candidates/
 * structuralSegments, and only returns the whole-track segmentation (fullSegments), which is
 * fixed-granularity and not tied to any highlight-length setting.
 */
export function runFullTrackSegmentation(
  buffer: AudioBuffer,
  onProgress?: (ratio: number) => void,
): Promise<FullTrackSegmentationResult> {
  return new Promise((resolve, reject) => {
    const worker = new HighlightAnalysisWorkerCtor();

    worker.onmessage = (e: MessageEvent<HighlightWorkerOutMsg>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        onProgress?.(msg.ratio);
      } else if (msg.type === 'result') {
        worker.terminate();
        resolve({ fullSegments: msg.fullSegments, curveDt: msg.curveDt, curveEnergy: msg.curveEnergy });
      } else if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(msg.message));
      }
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('Track segmentation failed'));
    };

    const mono = downmixToMono(buffer);
    const req: HighlightWorkerInMsg = { type: 'analyze', mono, sampleRate: buffer.sampleRate };
    worker.postMessage(req, [mono.buffer]);
  });
}

/**
 * Slices `buffer` down to `candidate`'s range, creates a project from it, and uploads the
 * slice as that project's audio. `buildLayers` decides the starting layer set — the default
 * spectrum layer for a plain "use this highlight" flow, or `createRandomLayerSet` for the
 * batch auto-pipeline. `settingsOverrides` carries project-level fields the caller wants baked
 * into the new project (e.g. the batch pipeline's chosen aspect ratio/crop mode) so re-opening
 * the project later matches what was actually rendered, instead of falling back to the '16:9'/
 * no-crop defaults `App.tsx` applies when a project has no explicit value.
 *
 * `crossingDetectors` defaults to `DEFAULT_CROSSING_DETECTORS` (one detector) rather than being
 * left unset: `App.tsx`'s project loader falls back to that same default whenever a project has
 * none, but the offline render worker does not — it treats missing detectors as zero, which
 * silently makes every crossing-reactive effect (most of the effect catalog resolves an unset
 * `crossingSources` to detector index 0) inert. Persisting it here keeps a project's saved
 * settings consistent with what the editor would show anyway, and gives batch/offline rendering
 * the same detector the editor implicitly assumes.
 */
export async function createProjectFromCandidate(
  buffer: AudioBuffer,
  baseName: string,
  candidate: HighlightCandidate,
  buildLayers: () => Layer[],
  settingsOverrides?: Partial<Pick<ProjectSettings, 'aspectRatio' | 'cropToDefaultRatio' | 'crossingDetectors'>>,
): Promise<Project> {
  const wav = sliceAudioBufferToWav(buffer, candidate.startSec, candidate.endSec);
  const file = new File([wav], 'highlight.wav', { type: 'audio/wav' });
  const projectName = `${baseName} — ${formatTime(candidate.startSec)}–${formatTime(candidate.endSec)}`;

  const project = await api.projects.create({
    name: projectName,
    settings: {
      layers: buildLayers(),
      transform: { ...DEFAULT_TRANSFORM },
      backgroundColor: '#0a0a0f',
      sensitivity: DEFAULT_AUDIO_SENSITIVITY,
      smoothing: DEFAULT_AUDIO_SMOOTHING,
      crossingDetectors: DEFAULT_CROSSING_DETECTORS.map((d) => ({ ...d })),
      ...settingsOverrides,
    },
  });
  await api.projects.uploadAudio(project.id, file);
  return project;
}
