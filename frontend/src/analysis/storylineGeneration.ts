import { sliceAudioBufferToWav } from '../audio/wavEncode.js';
import { api, type Layer, type Project } from '../api/client.js';
import { DEFAULT_TRANSFORM } from '../visualizer/transform.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_CROSSING_DETECTORS } from '@shared/audioDefaults.js';
import { getEffectSpectrumCommonDefaults, resolvePaletteSpec, type PaletteSpec } from '@shared/effects/registry.js';
import { aiSourceUsesSpectrum } from '@shared/effects/aiSandbox/hostAudioBridge.js';
import { makeGeneratorModule } from '@shared/modules/resolveGeneratorType.js';
import type { ParamSchema } from '@shared/effects/definitions.js';
import type { HighlightCandidate } from './highlightDetection.js';
import { generateVerifiedAiEffect } from '../components/layersSidebar/aiEffectGenerate.js';

export interface StorylineSegmentInput {
  startSec: number;
  endSec: number;
  /** 0..1, normalized against this track's own peak — not comparable across tracks. */
  energy: number;
}

/** Average curve energy within each segment, normalized 0..1 against the curve's own peak — the
 * same TrackCurve segmentFullTrack already segmented, just resampled down to one number per
 * segment for the storyline-plan request. */
export function segmentEnergyFeatures(
  segments: HighlightCandidate[],
  curve: { dt: number; energy: Float32Array },
): StorylineSegmentInput[] {
  let maxE = 1e-9;
  for (let i = 0; i < curve.energy.length; i++) if (curve.energy[i] > maxE) maxE = curve.energy[i];
  return segments.map((s) => {
    const startFrame = Math.max(0, Math.floor(s.startSec / curve.dt));
    const endFrame = Math.min(curve.energy.length, Math.ceil(s.endSec / curve.dt));
    let sum = 0;
    let n = 0;
    for (let i = startFrame; i < endFrame; i++) {
      sum += curve.energy[i];
      n++;
    }
    const avg = n > 0 ? sum / n : 0;
    return { startSec: s.startSec, endSec: s.endSec, energy: Math.max(0, Math.min(1, avg / maxE)) };
  });
}

export type StorylineProgress =
  | { phase: 'planning' }
  | { phase: 'generating'; sceneIndex: number; sceneCount: number };

export interface StorylineResult {
  project: Project;
  /** 0-based indices of segments whose effect generation exhausted all attempts and were skipped
   * (the rest of the track still gets built rather than aborting the whole run). */
  failedSceneIndices: number[];
}

function aiEffectLayer(prompt: string, code: string, paramSchema: ParamSchema, palette: PaletteSpec | undefined, startSec: number, endSec: number): Layer {
  const paramValues = Object.fromEntries(Object.entries(paramSchema).map(([key, def]) => [key, def.default]));
  const { palette: paletteName, customPalette } = resolvePaletteSpec(palette);
  return {
    id: crypto.randomUUID(),
    opacity: 1,
    blendMode: 'source-over',
    transform: { ...DEFAULT_TRANSFORM },
    visible: true,
    modules: [makeGeneratorModule('effect')],
    effect: 'aicustom',
    palette: paletteName,
    customPalette,
    effectSpectrumCommon: aiSourceUsesSpectrum(code) ? getEffectSpectrumCommonDefaults('aicustom') : undefined,
    effectParams: { aiSource: code, aiPrompt: prompt, aiParamSchema: paramSchema, aiSuggestedPalette: palette, ...paramValues },
    startTime: startSec,
    endTime: endSec,
  };
}

/**
 * Experimental: plans a per-segment scene via the LLM (storyline-plan), then generates+verifies a
 * real AI effect per scene (the same generate/verify/fix loop as the manual "aicustom" layer
 * editor — see aiEffectGenerate.ts), and assembles them into one new project spanning the whole
 * track, each layer visible only during its own segment (Layer.startTime/endTime).
 *
 * Deliberately scoped down for this first pass: always the 'aicustom' generator (no picking among
 * built-in generator types per scene) and no self-critique/review pass on top of the existing
 * verify loop — both are candidate follow-ups, not part of this experiment.
 */
export async function generateStorylineProject(
  buffer: AudioBuffer,
  baseName: string,
  segments: StorylineSegmentInput[],
  mood: string | undefined,
  onProgress?: (p: StorylineProgress) => void,
): Promise<StorylineResult> {
  if (segments.length === 0) throw new Error('No segments to generate a storyline from');

  onProgress?.({ phase: 'planning' });
  const { scenes } = await api.aiEffects.storylinePlan({ segments, durationSec: buffer.duration, mood });
  if (scenes.length !== segments.length) {
    throw new Error('Storyline plan did not match the number of segments');
  }

  const layers: Layer[] = [];
  const failedSceneIndices: number[] = [];
  for (let i = 0; i < segments.length; i++) {
    onProgress?.({ phase: 'generating', sceneIndex: i, sceneCount: segments.length });
    const seg = segments[i];
    const scene = scenes.find((sc) => sc.index === i) ?? scenes[i];
    const prompt = scene.prompt || `Scene ${i + 1} of an audio-reactive visual story.`;

    try {
      const { code, paramSchema, palette } = await generateVerifiedAiEffect(prompt, crypto.randomUUID());
      layers.push(aiEffectLayer(prompt, code, paramSchema, palette, seg.startSec, seg.endSec));
    } catch (err) {
      // Keep going — the rest of the track's scenes are independent of this one failing. Logged
      // (not swallowed) since a scene failing all MAX_VERIFY_ATTEMPTS attempts otherwise leaves no
      // trace of *why* beyond "index N is missing" — see aiEffectGenerate.ts's retry loop.
      console.warn(`[storyline] Scene ${i} failed to generate: ${err instanceof Error ? err.message : String(err)}`);
      failedSceneIndices.push(i);
    }
  }
  if (layers.length === 0) {
    throw new Error('All scenes failed to generate');
  }

  const project = await api.projects.create({
    name: `${baseName} — AI Storyline`,
    settings: {
      layers,
      transform: { ...DEFAULT_TRANSFORM },
      backgroundColor: '#0a0a0f',
      sensitivity: DEFAULT_AUDIO_SENSITIVITY,
      smoothing: DEFAULT_AUDIO_SMOOTHING,
      crossingDetectors: DEFAULT_CROSSING_DETECTORS.map((d) => ({ ...d })),
      // Each layer above carries its own startSec/endSec (one per scene/segment) — meaningless
      // without timeline mode on, which is what actually renders/edits per-layer time ranges.
      timelineMode: true,
    },
  });
  const wav = sliceAudioBufferToWav(buffer, 0, buffer.duration);
  await api.projects.uploadAudio(project.id, new File([wav], 'storyline.wav', { type: 'audio/wav' }));

  return { project, failedSceneIndices };
}
