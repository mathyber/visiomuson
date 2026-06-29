export const DEFAULT_AUDIO_SENSITIVITY = 1;
export const DEFAULT_AUDIO_SMOOTHING = 0.2;
export const DEFAULT_BEAT_SENSITIVITY = 1;

export const DEFAULT_AUDIO_SETTINGS = {
  sensitivity: DEFAULT_AUDIO_SENSITIVITY,
  smoothing: DEFAULT_AUDIO_SMOOTHING,
  beatSensitivity: DEFAULT_BEAT_SENSITIVITY,
};

/**
 * Configuration for the project-level crossing detector.
 * freqMin/freqMax are 0-1 positions in the 30 octave-band spectrum (0=20 Hz, 1=20 kHz).
 * threshold and crossingLevel are raw (sensitivity=1, no smoothing) — stable
 * regardless of the project sensitivity/smoothing settings.
 */
export interface CrossingConfig {
  enabled: boolean;
  freqMin: number;    // 0-1 octave-band position of left gate
  freqMax: number;    // 0-1 octave-band position of right gate
  threshold: number;  // 0-1 raw level (matches rawOctaveBands scale)
  hysteresis: number; // 0-1 dead-band below threshold before "below" state resets
  holdFrames: number; // frames to hold crossingActive = true after trigger
}

export const DEFAULT_CROSSING_CONFIG: CrossingConfig = {
  enabled: false,
  freqMin: 0.0,
  freqMax: 0.3,
  threshold: 0.5,
  hysteresis: 0.05,
  holdFrames: 6,
};
