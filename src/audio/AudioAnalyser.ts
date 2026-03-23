import { BeatDetector } from './BeatDetector.js';
import type { AudioData } from './types.js';

const FFT_SIZE = 2048;
const SMOOTHING = 0.8;

export class AudioAnalyser {
  readonly context: AudioContext;
  private analyserNode: AnalyserNode;
  private outputGain: GainNode;
  private frequencyData: Float32Array<ArrayBuffer>;
  private waveformData: Float32Array<ArrayBuffer>;
  private beatDetector: BeatDetector;
  private sensitivity = 1.0;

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
    const bassEnd = Math.floor(250 / binHz);
    const midEnd = Math.floor(4000 / binHz);
    const binCount = this.analyserNode.frequencyBinCount;

    const normalizedFrequencies = this.normalizeFrequencies(this.frequencyData);

    const bass = this.bandAverage(normalizedFrequencies, 0, bassEnd);
    const mid = this.bandAverage(normalizedFrequencies, bassEnd, midEnd);
    const treble = this.bandAverage(normalizedFrequencies, midEnd, binCount);

    const energy = this.computeRms(this.waveformData);

    const { isBeat, bpm } = this.beatDetector.detect(bass);

    return {
      frequencies: normalizedFrequencies,
      waveform: this.waveformData,
      bass: Math.min(1, bass * this.sensitivity),
      mid: Math.min(1, mid * this.sensitivity),
      treble: Math.min(1, treble * this.sensitivity),
      energy: Math.min(1, energy * this.sensitivity),
      isBeat,
      bpm,
    };
  }

  resetBeatDetector(): void {
    this.beatDetector.reset();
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
