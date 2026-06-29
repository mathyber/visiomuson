import type { AudioData } from '@shared/audioData.js';
import { scaleAudioData } from '@shared/renderUtils.js';

export type PreviewAudioBias = { bassBoost: number; trebleBoost: number; speed: number };

export const VISUAL_PREVIEW_W = 854;
export const VISUAL_PREVIEW_H = 480;
export const VISUAL_PREVIEW_STATIC_T = 0.64;
export const VISUAL_PREVIEW_SENSITIVITY = 1.8;
export const DEFAULT_VISUAL_PREVIEW_BIAS: PreviewAudioBias = { speed: 1, bassBoost: 0.3, trebleBoost: 0 };

const FREQ_BINS = 128;
const WAVE_BINS = 256;
const FAKE_BPM = 96;
const BEAT_PERIOD = 60 / FAKE_BPM;

function pseudoNoise(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function makeVisualPreviewAudioData(t: number, bias: PreviewAudioBias): AudioData {
  const st = t * bias.speed;
  const beatIndex = Math.floor(st / BEAT_PERIOD);
  const beatPhase = (st / BEAT_PERIOD) % 1;
  const kickEnv = Math.pow(Math.max(0, 1 - beatPhase), 3.5);
  const isSnareBeat = beatIndex % 2 === 1;
  const snareEnv = isSnareBeat ? Math.pow(Math.max(0, 1 - beatPhase), 4) : 0;
  const hatPhase16 = (st * 4 / BEAT_PERIOD) % 1;
  const hatEnv = Math.pow(Math.max(0, 1 - hatPhase16), 2.5) * 0.7;
  const synthMod = 0.55 + 0.25 * Math.sin(st * 0.7) + 0.2 * Math.sin(st * 1.3 + 1);
  const leadActive = 0.65 + 0.35 * Math.sin(st * 0.4);
  const sidechain = 1 - kickEnv * 0.28;

  const frequencies = new Float32Array(FREQ_BINS);
  for (let i = 0; i < FREQ_BINS; i++) {
    const norm = i / (FREQ_BINS - 1);
    const subShape = Math.exp(-Math.pow(norm / 0.04, 2));
    const sub = subShape * (0.55 + 0.45 * kickEnv) * bias.bassBoost;
    const bassShape = Math.exp(-Math.pow((norm - 0.08) / 0.08, 2));
    const bass = bassShape * (0.45 + 0.4 * kickEnv) * bias.bassBoost * sidechain;
    const snareShape = Math.exp(-Math.pow((norm - 0.16) / 0.06, 2));
    const snareBand = snareShape * (0.25 + 0.7 * snareEnv) * sidechain;
    const synthShape = Math.exp(-Math.pow((norm - 0.35) / 0.16, 2));
    const synthMovement = 0.55 + 0.4 * Math.sin(st * 2.4 + norm * 16);
    const synth = synthShape * synthMovement * leadActive * sidechain;
    const presShape = Math.exp(-Math.pow((norm - 0.6) / 0.12, 2));
    const presMovement = 0.45 + 0.35 * Math.sin(st * 3.1 + norm * 22);
    const pres = presShape * presMovement * synthMod * sidechain;
    const hatShape = Math.max(0, (norm - 0.65) / 0.35);
    const hat = hatShape * (0.35 + 0.45 * hatEnv) * bias.trebleBoost * sidechain;
    const airShape = Math.max(0, (norm - 0.85) / 0.15);
    const air = airShape * (0.2 + 0.35 * hatEnv + 0.15 * Math.sin(st * 6.7 + i * 0.3))
      * bias.trebleBoost;
    const grainBase = pseudoNoise(i * 1.7) * 0.55 + 0.45;
    const grainTime = pseudoNoise(i * 0.31 + Math.floor(st * 12) * 0.13) * 0.5 + 0.5;
    const grain = grainBase * 0.85 + grainTime * 0.15;
    frequencies[i] = Math.min(1, Math.max(0, (sub + bass + snareBand + synth + pres + hat + air) * grain));
  }

  const octaveBands = new Float32Array(30);
  for (let i = 0; i < octaveBands.length; i++) {
    const bandPos = (i / Math.max(1, octaveBands.length - 1)) * (FREQ_BINS - 1);
    const idx0 = Math.floor(bandPos);
    const idx1 = Math.min(FREQ_BINS - 1, idx0 + 1);
    const frac = bandPos - idx0;
    octaveBands[i] = frequencies[idx0] * (1 - frac) + frequencies[idx1] * frac;
  }

  const waveform = new Float32Array(WAVE_BINS);
  for (let i = 0; i < WAVE_BINS; i++) {
    const norm = i / WAVE_BINS;
    const wt = st + norm * 0.02;
    const wPhase = (wt / BEAT_PERIOD) % 1;
    const wKick = Math.pow(Math.max(0, 1 - wPhase), 2.5);
    waveform[i] = (
      Math.sin(wt * 2 * Math.PI * 60) * 0.55 * wKick * bias.bassBoost
      + Math.sin(wt * 2 * Math.PI * 220 + 0.3) * 0.18 * sidechain
      + Math.sin(wt * 2 * Math.PI * 880) * 0.12 * (0.5 + 0.5 * Math.sin(wt * 4)) * sidechain
      + (pseudoNoise(i + Math.floor(st * 80)) - 0.5) * 0.15 * (0.4 + hatEnv)
    );
  }

  const bassLevel = Math.min(1, (0.4 + 0.6 * kickEnv) * bias.bassBoost);
  const midLevel = Math.min(1, 0.3 + 0.3 * synthMod * leadActive + snareEnv * 0.4);
  const trebleLevel = Math.min(1, (0.25 + 0.5 * hatEnv) * bias.trebleBoost);
  const energy = (bassLevel + midLevel + trebleLevel) / 3;
  const isBeat = beatPhase < 0.08;

  return {
    frequencies, waveform, octaveBands,
    bass: bassLevel, mid: midLevel, treble: trebleLevel,
    subBass: Math.min(1, (0.5 + 0.5 * kickEnv) * bias.bassBoost),
    presence: Math.min(1, 0.3 + 0.35 * synthMod * leadActive),
    air: Math.min(1, (0.2 + 0.4 * hatEnv) * bias.trebleBoost),
    spectralCentroid: 0.28 + 0.12 * Math.sin(st * 1.1) + 0.15 * hatEnv,
    spectralFlux: Math.min(1, kickEnv * 0.6 + snareEnv * 0.5 + hatEnv * 0.2),
    energy, energySmoothed: energy * 0.85,
    isBeat, bpm: FAKE_BPM,
    beatStrength: kickEnv * 0.9,
    timeSinceLastBeat: beatPhase * BEAT_PERIOD * 1000,
    beatPhase,
    deltaTime: 1 / 60,
    onsetStrength: Math.min(1, kickEnv * 0.7 + snareEnv * 0.5 + hatEnv * 0.3),
    kick: Math.min(1, kickEnv * bias.bassBoost),
    snare: snareEnv * 0.8,
    hat: Math.min(1, hatEnv * bias.trebleBoost),
    beatConfidence: 0.85,
    tempoStability: 0.9,
    transientRate: 0.3 + 0.2 * Math.sin(st * 0.7),
    pitchHz: 220 * Math.pow(2, Math.sin(st * 0.5) * 0.5),
    pitchClass: Math.floor(Math.abs(Math.sin(st * 0.3)) * 12),
    pitchConfidence: 0.6,
    tonalRatio: 0.55 + 0.25 * Math.sin(st * 0.7),
    noiseRatio: 0.3 + 0.2 * hatEnv,
    spectralRolloff: 0.4 + 0.2 * Math.sin(st * 1.3) + 0.1 * hatEnv,
    spectralRolloffHz: 4000 + 2000 * Math.sin(st * 1.3) + 2000 * hatEnv,
    spectralFlatness: 0.2 + 0.1 * Math.sin(st * 2.1),
    spectralSpread: 0.3 + 0.2 * Math.sin(st * 1.7),
    spectralSkewness: 0.1 * Math.sin(st * 2.3),
    spectralKurtosis: 2 + Math.sin(st * 1.9),
    crestFactor: 3 + kickEnv * 2,
    loudnessDb: -18 + energy * 12,
    dynamicRangeDb: 6 + kickEnv * 4,
    energySlope: kickEnv > 0.7 ? 0.3 : (kickEnv > 0.2 ? -0.05 : 0),
    novelty: Math.abs(Math.sin(st * 0.3)) * 0.5,
    feltImpact: Math.pow(kickEnv, 1.4),
    feltHit: beatPhase < 0.05,
    feltHitStrength: beatPhase < 0.05 ? 0.9 : 0,
    rawImpact: kickEnv * 0.85,
    impactFloor: 0.14,
    impactPeak: 0.42 + kickEnv * 0.4,
    impactEventCandidate: kickEnv * 0.85,
    freshAttack: beatPhase < 0.05 ? 0.85 : 0.08,
    rawOctaveBands: octaveBands,
    crossingActive: false,
    crossingLevel: 0,
    crossingFreqMin: 0,
    crossingFreqMax: 0.3,
    crossingThreshold: 0.5,
  };
}

export function makeStaticVisualPreviewAudioData(
  bias: PreviewAudioBias = DEFAULT_VISUAL_PREVIEW_BIAS,
  sensitivity = VISUAL_PREVIEW_SENSITIVITY,
): AudioData {
  const rawData = makeVisualPreviewAudioData(VISUAL_PREVIEW_STATIC_T, bias);
  return sensitivity === 1 ? rawData : scaleAudioData(rawData, sensitivity);
}
