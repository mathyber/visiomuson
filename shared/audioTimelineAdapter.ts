import type { AudioAnalysisSourceFrame, AudioAnalysisSourceName, AudioData } from './audioData.js';
import type { AudioAnalysisTimeline, EssentiaAudioAnalysisTimeline } from './audioTimelineAnalysis.js';

type TimelineBundle = {
  meyda?: AudioAnalysisTimeline | null;
  essentia?: EssentiaAudioAnalysisTimeline | null;
};

export function attachTimelineAnalysisSources(
  audioData: AudioData,
  currentTimeSec: number,
  timelines: TimelineBundle,
): AudioData {
  const realtime = getRealtimeSourceFrame(audioData);
  const meyda = deriveFromMeyda(currentTimeSec, timelines.meyda ?? null);
  const essentia = deriveFromEssentia(currentTimeSec, timelines.essentia ?? null);

  return {
    ...audioData,
    analysisSources: {
      ...audioData.analysisSources,
      realtime,
      ...(meyda ? { meyda } : {}),
      ...(essentia ? { essentia } : {}),
    },
  };
}

export function getSelectedAudioSourceFrame(
  audioData: AudioData,
  source: AudioAnalysisSourceName,
): AudioAnalysisSourceFrame {
  if (source === 'realtime') return getRealtimeSourceFrame(audioData);
  return audioData.analysisSources?.[source] ?? getRealtimeSourceFrame(audioData);
}

export function getRealtimeSourceFrame(audioData: AudioData): AudioAnalysisSourceFrame {
  return {
    kick: clamp01(audioData.kick),
    subBass: clamp01(audioData.subBass),
    feltImpact: clamp01(audioData.feltImpact),
    feltHitStrength: clamp01(audioData.feltHitStrength),
    feltHit: Boolean(audioData.feltHit),
    onsetStrength: clamp01(audioData.onsetStrength),
    bass: clamp01(audioData.bass),
    energy: clamp01(audioData.energy),
    energySmoothed: clamp01(audioData.energySmoothed),
    spectralFlux: clamp01(audioData.spectralFlux),
  };
}

function deriveFromMeyda(currentTimeSec: number, timeline: AudioAnalysisTimeline | null): AudioAnalysisSourceFrame | null {
  if (!timeline) return null;

  const { current, previous } = sampleTimeline(
    currentTimeSec,
    timeline.frameCount,
    timeline.durationSec,
    timeline.features.rms,
    timeline.features.spectralFlux,
    timeline.features.spectralCentroid,
    timeline.features.spectralFlatness,
    timeline.features.zcr,
  );
  if (!current || !previous) return null;

  const rms = current[0];
  const flux = current[1];
  const centroid = current[2];
  const flatness = current[3];
  const zcr = current[4];
  const prevRms = previous[0];
  const prevFlux = previous[1];

  const body = clamp01(rms * (1 - centroid * 0.8) * (1 - flatness * 0.35));
  const transient = clamp01(flux * 0.82 + Math.max(0, rms - prevRms) * 0.45);
  const kick = clamp01(body * 0.74 + transient * 0.34 - zcr * 0.12);
  const subBass = clamp01(body * 0.95 + rms * 0.12 - centroid * 0.18);
  const rise = clamp01((kick - (prevRms * (1 - centroid * 0.7))) * 2.2 + (flux - prevFlux) * 1.3);
  const onsetStrength = clamp01(flux * 0.9 + zcr * 0.08);
  const feltImpact = clamp01(kick * 0.78 + transient * 0.36);
  const feltHitStrength = clamp01(rise * 0.9 + flux * 0.25);

  return {
    kick,
    subBass,
    feltImpact,
    feltHitStrength,
    feltHit: feltHitStrength > 0.34 && kick > 0.16,
    onsetStrength,
    bass: clamp01(subBass * 0.8 + kick * 0.25),
    energy: rms,
    energySmoothed: clamp01(rms * 0.88 + subBass * 0.12),
    spectralFlux: flux,
  };
}

function deriveFromEssentia(currentTimeSec: number, timeline: EssentiaAudioAnalysisTimeline | null): AudioAnalysisSourceFrame | null {
  if (!timeline) return null;

  const { current, previous } = sampleTimeline(
    currentTimeSec,
    timeline.frameCount,
    timeline.durationSec,
    timeline.features.spectralRms,
    timeline.features.spectralFlux,
    timeline.features.spectralRolloff,
    timeline.features.pitch,
    timeline.features.zcr,
  );
  if (!current || !previous) return null;

  const rms = current[0];
  const flux = current[1];
  const rolloff = current[2];
  const pitch = current[3];
  const zcr = current[4];
  const prevRms = previous[0];
  const prevFlux = previous[1];

  const lowMask = clamp01(1 - rolloff * 0.92);
  const pitchMask = clamp01(1 - pitch * 0.45);
  const body = clamp01(rms * lowMask * pitchMask * (1 - zcr * 0.25));
  const transient = clamp01(flux * 0.86 + Math.max(0, rms - prevRms) * 0.38);
  const kick = clamp01(body * 0.76 + transient * 0.32);
  const subBass = clamp01(body * 0.98 + lowMask * 0.16);
  const rise = clamp01((kick - (prevRms * lowMask)) * 2 + (flux - prevFlux) * 1.2);
  const onsetStrength = clamp01(flux * 0.92 + zcr * 0.04);
  const feltImpact = clamp01(kick * 0.82 + transient * 0.34);
  const feltHitStrength = clamp01(rise * 0.92 + flux * 0.22);

  return {
    kick,
    subBass,
    feltImpact,
    feltHitStrength,
    feltHit: feltHitStrength > 0.32 && kick > 0.15,
    onsetStrength,
    bass: clamp01(subBass * 0.84 + kick * 0.22),
    energy: rms,
    energySmoothed: clamp01(rms * 0.86 + subBass * 0.14),
    spectralFlux: flux,
  };
}

function sampleTimeline(
  currentTimeSec: number,
  frameCount: number,
  durationSec: number,
  ...series: number[][]
): { current: number[] | null; previous: number[] | null } {
  if (frameCount <= 0 || durationSec <= 0 || series.some((values) => values.length === 0)) {
    return { current: null, previous: null };
  }

  const ratio = clamp(currentTimeSec / durationSec, 0, 0.999999);
  const index = Math.max(0, Math.min(frameCount - 1, Math.floor(ratio * frameCount)));
  const previousIndex = Math.max(0, index - 1);

  return {
    current: series.map((values) => clamp01(values[Math.min(index, values.length - 1)] ?? 0)),
    previous: series.map((values) => clamp01(values[Math.min(previousIndex, values.length - 1)] ?? 0)),
  };
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
