export const DEFAULT_AUDIO_SENSITIVITY = 1;
export const DEFAULT_AUDIO_SMOOTHING = 0.2;

export const DEFAULT_AUDIO_SETTINGS = {
  sensitivity: DEFAULT_AUDIO_SENSITIVITY,
  smoothing: DEFAULT_AUDIO_SMOOTHING,
};

/**
 * Configuration for one crossing detector.
 * freqMin/freqMax are 0-1 positions in the 30 octave-band spectrum (0=20 Hz, 1=20 kHz).
 * threshold/level are raw (sensitivity=1, no smoothing).
 */
export interface CrossingConfig {
  label: string;
  freqMin: number;    // 0-1 octave-band position of left gate
  freqMax: number;    // 0-1 octave-band position of right gate
  threshold: number;  // 0-1 raw level (matches rawOctaveBands scale)
  hysteresis: number; // 0-1 dead-band below threshold before "below" state resets
  holdFrames: number; // frames to hold crossingActive = true after trigger
  /** Envelope-follower attack time in ms for `levelSmoothed`. 0/undefined = no smoothing (copies raw level, matches old behavior). */
  attackMs?: number;
  /** Envelope-follower release time in ms for `levelSmoothed`. 0/undefined = no smoothing. */
  releaseMs?: number;
}

export const DEFAULT_CROSSING_CONFIG: CrossingConfig = {
  label: 'Detector 1',
  freqMin: 0.0,
  freqMax: 0.3,
  threshold: 0.82,
  hysteresis: 0,
  holdFrames: 6,
};

export const DEFAULT_CROSSING_DETECTORS: CrossingConfig[] = [
  { ...DEFAULT_CROSSING_CONFIG },
];
