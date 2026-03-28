import { BeatDetector } from './BeatDetector.js';
import type { AudioData } from './types.js';

const FFT_SIZE = 2048;
const SMOOTHING = 0.8;
const ENERGY_SMOOTH_COEF = 0.92; // ~200 ms half-life at 30 fps

export class AudioAnalyser {
  readonly context: AudioContext;
  private analyserNode: AnalyserNode;
  private outputGain: GainNode;
  private frequencyData: Float32Array<ArrayBuffer>;
  private waveformData: Float32Array<ArrayBuffer>;
  private beatDetector: BeatDetector;
  private sensitivity = 1.0;

  // State for derived fields
  private prevNormalizedFrequencies: Float32Array | null = null;
  private energySmoothed = 0;

  constructor(context: AudioContext) {
    this.context = context;

    this.analyserNode = context.createAnalyser();
    this.analyserNode.fftSize = FFT_SIZE;
    this.analyserNode.smoothingTimeConstant = SMOOTHING;

    this.outputGain = context.createGain();
    this.analyserNode.connect(this.outputGain);
    this.outputGain.connect(context.destination);

    this.frequencyData = new Float32Array(this.analyserNode.frequencyBinCount) as Float32Array<ArrayBuffer>;
    this.waveformData = new Float32Array(this.analyserNode.frequencyBinCount) as Float32Array<ArrayBuffer>;
    this.beatDetector = new BeatDetector();
  }

  get inputNode(): AnalyserNode {
    return this.analyserNode;
  }

  get analyser(): AnalyserNode {
    return this.analyserNode;
  }

  setVolume(value: number): void {
    this.outputGain.gain.setTargetAtTime(value, this.context.currentTime, 0.01);
  }

  setSensitivity(value: number): void {
    this.sensitivity = value;
  }

  setSmoothing(value: number): void {
    this.analyserNode.smoothingTimeConstant = Math.max(0, Math.min(1, value));
  }

  getAudioData(): AudioData {
    this.analyserNode.getFloatFrequencyData(this.frequencyData);
    this.analyserNode.getFloatTimeDomainData(this.waveformData);

    const binHz = this.context.sampleRate / FFT_SIZE;
    const binCount = this.analyserNode.frequencyBinCount;

    // Broad band boundaries
    const bassEnd     = Math.floor(250   / binHz);
    const midEnd      = Math.floor(4000  / binHz);
    // Narrow band boundaries
    const subBassEnd  = Math.floor(60    / binHz);
    const presenceStart = Math.floor(2000 / binHz);
    const presenceEnd   = Math.floor(5000 / binHz);
    const airStart      = Math.floor(10000 / binHz);

    const normalizedFrequencies = this.normalizeFrequencies(this.frequencyData);

    // Broad bands
    const bass   = this.bandAverage(normalizedFrequencies, 0, bassEnd);
    const mid    = this.bandAverage(normalizedFrequencies, bassEnd, midEnd);
    const treble = this.bandAverage(normalizedFrequencies, midEnd, binCount);

    // Narrow bands
    const subBass  = this.bandAverage(normalizedFrequencies, 0, subBassEnd);
    const presence = this.bandAverage(normalizedFrequencies, presenceStart, presenceEnd);
    const air      = this.bandAverage(normalizedFrequencies, airStart, binCount);

    // Spectral centroid: weighted mean bin index, normalised to 0-1
    let centroidNum = 0;
    let centroidDen = 0;
    for (let i = 0; i < binCount; i++) {
      centroidNum += i * normalizedFrequencies[i];
      centroidDen += normalizedFrequencies[i];
    }
    const spectralCentroid = centroidDen > 0 ? (centroidNum / centroidDen) / (binCount - 1) : 0;

    // Spectral flux: sum of positive bin-to-bin differences vs previous frame
    let flux = 0;
    // Kick-band flux (40–120 Hz): narrow-band onset detector for beat gating.
    // Sustained bass lines have near-zero flux; kick transients produce a clear spike.
    const kickStart = Math.floor(40  / binHz);
    const kickEnd   = Math.ceil(120  / binHz);
    let kickFlux = 0;
    if (this.prevNormalizedFrequencies) {
      for (let i = 0; i < binCount; i++) {
        const diff = normalizedFrequencies[i] - this.prevNormalizedFrequencies[i];
        if (diff > 0) flux += diff;
      }
      flux = Math.min(1, flux / binCount * 20); // scale to ~0-1

      const kEnd = Math.min(kickEnd, binCount);
      const kBins = Math.max(1, kEnd - kickStart);
      let kickFluxSum = 0;
      for (let i = kickStart; i < kEnd; i++) {
        const diff = normalizedFrequencies[i] - this.prevNormalizedFrequencies[i];
        if (diff > 0) kickFluxSum += diff;
      }
      kickFlux = Math.min(1, (kickFluxSum / kBins) * 5); // scale to ~0-1
    }
    this.prevNormalizedFrequencies = normalizedFrequencies;

    // Energy + smoothed energy
    const energy = this.computeRms(this.waveformData);
    this.energySmoothed = this.energySmoothed * ENERGY_SMOOTH_COEF + energy * (1 - ENERGY_SMOOTH_COEF);

    const { isBeat, bpm, beatStrength, timeSinceLastBeat, beatPhase } =
      this.beatDetector.detect(bass, kickFlux);

    return {
      frequencies: normalizedFrequencies,
      waveform: this.waveformData,
      bass:     Math.min(1, bass    * this.sensitivity),
      mid:      Math.min(1, mid     * this.sensitivity),
      treble:   Math.min(1, treble  * this.sensitivity),
      subBass:  Math.min(1, subBass * this.sensitivity),
      presence: Math.min(1, presence * this.sensitivity),
      air:      Math.min(1, air     * this.sensitivity),
      spectralCentroid,
      spectralFlux: flux,
      energy:         Math.min(1, energy          * this.sensitivity),
      energySmoothed: Math.min(1, this.energySmoothed * this.sensitivity),
      isBeat,
      bpm,
      beatStrength,
      timeSinceLastBeat,
      beatPhase,
      deltaTime: 1 / 30,
    };
  }

  resetBeatDetector(): void {
    this.beatDetector.reset();
    this.prevNormalizedFrequencies = null;
    this.energySmoothed = 0;
  }

  private normalizeFrequencies(data: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
    const normalized = new Float32Array(data.length) as Float32Array<ArrayBuffer>;
    // Convert dB values (-Infinity..0) to 0..1 range. Typical signal is -100dB to 0dB.
    for (let i = 0; i < data.length; i++) {
      normalized[i] = Math.max(0, (data[i] + 100) / 100) * this.sensitivity;
    }
    return normalized;
  }

  private bandAverage(data: Float32Array<ArrayBuffer>, start: number, end: number): number {
    const clampedEnd = Math.min(end, data.length);
    if (clampedEnd <= start) return 0;
    let sum = 0;
    for (let i = start; i < clampedEnd; i++) {
      sum += data[i];
    }
    return sum / (clampedEnd - start);
  }

  private computeRms(data: Float32Array<ArrayBuffer>): number {
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      sum += data[i] * data[i];
    }
    return Math.sqrt(sum / data.length);
  }

  disconnect(): void {
    this.analyserNode.disconnect();
    this.outputGain.disconnect();
  }
}
