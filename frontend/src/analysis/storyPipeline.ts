import { sliceAudioBufferToWav } from '../audio/wavEncode.js';
import { api, type Layer, type Project, type StoryScene } from '../api/client.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BACKGROUND_COLOR, DEFAULT_CROSSING_DETECTORS } from '@shared/audioDefaults.js';
import type { LayerTimeSegment } from '@shared/renderUtils.js';
import { getEffectSpectrumCommonDefaults, resolvePaletteSpec } from '@shared/effects/registry.js';
import { aiSourceUsesSpectrum } from '@shared/effects/aiSandbox/hostAudioBridge.js';
import { makeGeneratorModule } from '@shared/modules/resolveGeneratorType.js';
import { downmixToMono, type StorySegmentSummary } from './highlightDetection.js';
import {
  generateVerifiedAiEffect,
  type GenerateLoopProgress,
  type GeneratedAiEffect,
} from '../components/layersSidebar/aiEffectGenerate.js';
import type { HighlightWorkerInMsg, HighlightWorkerOutMsg } from './HighlightAnalysisWorker.js';
import HighlightAnalysisWorkerCtor from './HighlightAnalysisWorker?worker';

export interface StorySegmentationResult {
  segments: StorySegmentSummary[];
  durationSec: number;
}

/** Same off-thread Meyda pass HighlightsTab/BatchPipelineTab use (runHighlightDetection in
 * highlightProjectPipeline.ts), but requesting the full-track gapless segmentation + numeric
 * summary that feeds the AI story generator instead of highlight candidates. */
export function runStorySegmentation(buffer: AudioBuffer, onProgress?: (ratio: number) => void): Promise<StorySegmentationResult> {
  return new Promise((resolve, reject) => {
    const worker = new HighlightAnalysisWorkerCtor();

    worker.onmessage = (e: MessageEvent<HighlightWorkerOutMsg>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        onProgress?.(msg.ratio);
      } else if (msg.type === 'result') {
        worker.terminate();
        if (!msg.storySegments) {
          reject(new Error('Story segmentation did not run'));
          return;
        }
        resolve({ segments: msg.storySegments, durationSec: buffer.duration });
      } else if (msg.type === 'error') {
        worker.terminate();
        reject(new Error(msg.message));
      }
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('Story analysis failed'));
    };

    const mono = downmixToMono(buffer);
    // windowSec is unused by the story path but required by the shared request shape — any value
    // is fine since only `story: true`'s output is consumed here.
    const req: HighlightWorkerInMsg = { type: 'analyze', mono, sampleRate: buffer.sampleRate, windowSec: 30, story: true };
    worker.postMessage(req, [mono.buffer]);
  });
}

/** Asks the backend to turn a track's segment summary into an ordered story — see
 * backend/src/aiStory/routes.ts. A real (rate-limited, moderated) OpenAI call — only meant to be
 * called once per "Build story" click, not per keystroke/retry. */
export async function requestStory(trackName: string | undefined, durationSec: number, segments: StorySegmentSummary[]): Promise<StoryScene[]> {
  return api.aiStory.generate({
    trackName,
    durationSec,
    segments: segments.map((s) => ({
      index: s.index,
      startSec: s.startSec,
      endSec: s.endSec,
      energyAvg: s.energyAvg,
      energyPeak: s.energyPeak,
      onsetDensity: s.onsetDensity,
      noveltyEdge: s.noveltyEdge,
    })),
  });
}

export interface StoryEffectProgress {
  sceneIndex: number;
  totalScenes: number;
  step: GenerateLoopProgress['step'];
}

/**
 * Generates one AI effect per unique `motifId`, in scene order — a scene whose motifId already
 * appeared on an earlier scene reuses that effect instead of spending another OpenAI call.
 * Matching by the id string rather than a scene index sidesteps the model having to count array
 * positions correctly across dozens of scenes (see backend/src/aiStory/systemPrompt.ts).
 */
export async function generateStoryEffects(
  scenes: StoryScene[],
  onProgress?: (p: StoryEffectProgress) => void,
): Promise<Map<string, GeneratedAiEffect>> {
  const byMotif = new Map<string, GeneratedAiEffect>();
  for (let i = 0; i < scenes.length; i++) {
    const scene = scenes[i];
    if (byMotif.has(scene.motifId)) continue;
    const generated = await generateVerifiedAiEffect(scene.effectPrompt, `story-motif-${scene.motifId}`, (p) => {
      onProgress?.({ sceneIndex: i, totalScenes: scenes.length, step: p.step });
    });
    byMotif.set(scene.motifId, generated);
  }
  return byMotif;
}

/** Resolves each schema param's current value to its declared default — same as
 * AiEffectPromptSection.tsx's private valuesFromSchema, for a freshly generated effect that has
 * no prior tuning to preserve. */
function defaultValuesFromSchema(schema: GeneratedAiEffect['paramSchema']): Record<string, unknown> {
  return Object.fromEntries(Object.entries(schema).map(([key, def]) => [key, def.default]));
}

function buildStoryEffectLayer(prompt: string, generated: GeneratedAiEffect): Layer {
  return {
    id: crypto.randomUUID(),
    opacity: 1,
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
    modules: [makeGeneratorModule('effect')],
    blendMode: 'source-over',
    effect: 'aicustom',
    ...resolvePaletteSpec(generated.palette),
    effectSpectrumCommon: aiSourceUsesSpectrum(generated.code) ? getEffectSpectrumCommonDefaults('aicustom') : undefined,
    effectParams: {
      aiSource: generated.code,
      aiPrompt: prompt,
      aiParamSchema: generated.paramSchema,
      ...defaultValuesFromSchema(generated.paramSchema),
    },
  };
}

function sceneTimeRange(scene: StoryScene, segments: StorySegmentSummary[]): LayerTimeSegment {
  const first = segments[scene.segmentIndices[0]];
  const last = segments[scene.segmentIndices[scene.segmentIndices.length - 1]];
  return { startTime: first.startSec, endTime: last.endSec };
}

/**
 * One Layer per unique `motifId` — scenes sharing a motif become multiple entries in that one
 * layer's `segments` (its existing multi-interval timeline field, see CLAUDE.md's Case D) instead
 * of duplicate layers.
 */
export function assembleStoryLayers(scenes: StoryScene[], segments: StorySegmentSummary[], generatedByMotif: Map<string, GeneratedAiEffect>): Layer[] {
  const layerByMotif = new Map<string, Layer>();
  const layers: Layer[] = [];

  for (const scene of scenes) {
    let layer = layerByMotif.get(scene.motifId);
    if (!layer) {
      const generated = generatedByMotif.get(scene.motifId);
      if (!generated) continue; // shouldn't happen — every scene is generated or reuses a generated motif
      layer = buildStoryEffectLayer(scene.effectPrompt, generated);
      layer.segments = [];
      layerByMotif.set(scene.motifId, layer);
      layers.push(layer);
    }
    layer.segments!.push(sceneTimeRange(scene, segments));
  }

  return layers;
}

/** Creates a new full-track project from the assembled story layers — mirrors
 * highlightProjectPipeline.ts's createProjectFromCandidate, but uploads the whole track (no
 * slicing to a highlight window) and turns on timelineMode so the per-scene `segments` actually
 * take effect. */
export async function createProjectFromStory(buffer: AudioBuffer, baseName: string, layers: Layer[]): Promise<Project> {
  const wav = sliceAudioBufferToWav(buffer, 0, buffer.duration);
  const file = new File([wav], 'story.wav', { type: 'audio/wav' });

  const project = await api.projects.create({
    name: `${baseName} — AI Story`,
    settings: {
      layers,
      transform: { ...DEFAULT_TRANSFORM },
      backgroundColor: DEFAULT_BACKGROUND_COLOR,
      sensitivity: DEFAULT_AUDIO_SENSITIVITY,
      smoothing: DEFAULT_AUDIO_SMOOTHING,
      crossingDetectors: DEFAULT_CROSSING_DETECTORS.map((d) => ({ ...d })),
      timelineMode: true,
    },
  });
  await api.projects.uploadAudio(project.id, file);
  return project;
}
