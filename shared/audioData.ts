export interface AudioData {
  frequencies: Float32Array;
  waveform: Float32Array;
  octaveBands: Float32Array;  // 30 x 1/3-octave bands (20 Hz to 20 kHz) — like audioMotion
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

  // ── Extra diagnostics / advanced features ──────────────────────────────────
  onsetStrength: number;      // 0-1 spectral onset strength (transient)
  kick: number;               // 0-1 kick-band energy (40–120 Hz)
  snare: number;              // 0-1 snare-band energy (~180–2500 Hz)
  hat: number;                // 0-1 hat-band energy (~6–12 kHz)

  beatConfidence: number;     // 0-1 confidence based on strength + tempo stability
  tempoStability: number;     // 0-1 stability of recent BPM intervals
  transientRate: number;      // 0-1 density of recent transients

  pitchHz: number;            // estimated fundamental frequency (0 if unknown)
  pitchClass: number;         // 0-11 (C..B), -1 if unknown
  pitchConfidence: number;    // 0-1 autocorrelation peak

  tonalRatio: number;         // 0-1 tonal vs noise (1=tonal)
  noiseRatio: number;         // 0-1 noise-like (1=flat/noisy)

  spectralRolloff: number;    // 0-1 rolloff position (85% energy)
  spectralRolloffHz: number;  // rolloff in Hz
  spectralFlatness: number;   // 0-1 (1=flat/noisy)
  spectralSpread: number;     // 0-1 spectral width
  spectralSkewness: number;   // shape (positive = high-frequency tail)
  spectralKurtosis: number;   // peakedness

  crestFactor: number;        // peak / RMS
  loudnessDb: number;         // RMS in dBFS
  dynamicRangeDb: number;     // crest factor in dB
  energySlope: number;        // delta of smoothed energy vs previous frame
  novelty: number;            // 0-1 section/change hint
  feltImpact: number;         // 0-1 perceived hit strength (kick/attack-driven)
  feltHit: boolean;           // true on frames that start a new perceived hit
  feltHitStrength: number;    // 0-1 strength of the detected hit event
  rawImpact: number;          // pre-normalised impact score before adaptive floor/peak mapping
  impactFloor: number;        // adaptive baseline used for feltImpact normalisation
  impactPeak: number;         // adaptive peak used for feltImpact normalisation
  impactEventCandidate: number; // 0-1 event score before refractory gating
  freshAttack: number;        // 0-1 "new attack" score used by hit detection

  // ── Crossing detector (project-level) ─────────────────────────────────────
  /** 30 octave bands computed from raw magnitudes (sensitivity=1, no smoothing).
   *  Use for CrossingDetector visualization and for calibrating crossing thresholds. */
  rawOctaveBands: Float32Array;
  /** true for holdFrames frames after rising-edge crossing of threshold in the configured zone. */
  crossingActive: boolean;
  /** 0-1 max raw level in the crossing zone this frame (same scale as rawOctaveBands). */
  crossingLevel: number;
  /** Mirror of CrossingConfig values — lets the CrossingDetector spectrum layer draw
   *  its visual markers directly from the project settings without duplicating params. */
  crossingFreqMin: number;
  crossingFreqMax: number;
  crossingThreshold: number;
}
