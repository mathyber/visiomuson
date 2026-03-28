export interface AudioData {
  frequencies: Float32Array;
  waveform: Float32Array;
  // Broad frequency bands (0-1)
  bass: number;
  mid: number;
  treble: number;
  // Narrow frequency bands (0-1)
  subBass: number;    // 20-60 Hz — kick drum body
  presence: number;  // 2-5 kHz — vocals, guitar attack
  air: number;       // 10 kHz+ — cymbals, shimmer
  // Spectral descriptors (0-1)
  spectralCentroid: number;  // centre of gravity of spectrum (0=bass, 1=treble)
  spectralFlux: number;      // how fast the spectrum changed this frame (0=silence, 1=sharp attack)
  // Dynamics
  energy: number;
  energySmoothed: number;    // slow-moving RMS (~200 ms time constant)
  // Beat / rhythm
  isBeat: boolean;
  bpm: number;
  beatStrength: number;       // 0-1 normalised excess energy of the last detected beat
  timeSinceLastBeat: number;  // milliseconds since last beat (use for decay: strength * e^(-t/τ))
  beatPhase: number;          // 0-1 position inside current beat cycle (resets to 0 on each beat)
  deltaTime: number;          // seconds per frame (1/fps) — use to normalise per-frame animations
}
