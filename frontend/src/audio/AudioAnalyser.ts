import type { AudioData } from './types.js';
import { analyzeFrameFromSamples, createAnalyzerState, resetAnalyzerState, FFT_SIZE } from '@shared/audioAnalysis.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BEAT_MIN_LEVEL, DEFAULT_BEAT_FLUX_THRESHOLD, DEFAULT_BEAT_BROADNESS_RATIO } from '@shared/audioDefaults.js';
import { DEFAULT_BEAT_DETECT_CONFIG } from '@shared/audioAnalysis.js';

export class AudioAnalyser {
  readonly context: AudioContext;
  private analyserNode: AnalyserNode;
  private outputGain: GainNode;
  private timeDomainData: Float32Array<ArrayBuffer>;
  private analyzerState = createAnalyzerState();
  private rawAnalyzerState = createAnalyzerState();
  private sensitivity = DEFAULT_AUDIO_SENSITIVITY;
  private smoothing = DEFAULT_AUDIO_SMOOTHING;
  private beatMinLevel = DEFAULT_BEAT_MIN_LEVEL;
  private beatFluxThreshold = DEFAULT_BEAT_FLUX_THRESHOLD;
  private beatBroadnessRatio = DEFAULT_BEAT_BROADNESS_RATIO;

  constructor(context: AudioContext) {
    this.context = context;

    this.analyserNode = context.createAnalyser();
    this.analyserNode.fftSize = FFT_SIZE;
    this.analyserNode.smoothingTimeConstant = DEFAULT_AUDIO_SMOOTHING;

    this.outputGain = context.createGain();
    this.analyserNode.connect(this.outputGain);
    this.outputGain.connect(context.destination);

    this.timeDomainData = new Float32Array(this.analyserNode.fftSize) as Float32Array<ArrayBuffer>;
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
    const v = Math.max(0, Math.min(1, value));
    this.analyserNode.smoothingTimeConstant = v;
    this.smoothing = v;
  }

  setBeatMinLevel(value: number): void {
    this.beatMinLevel = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : DEFAULT_BEAT_MIN_LEVEL;
  }

  setBeatFluxThreshold(value: number): void {
    this.beatFluxThreshold = Number.isFinite(value) ? Math.max(0, value) : DEFAULT_BEAT_FLUX_THRESHOLD;
  }

  setBeatBroadnessRatio(value: number): void {
    this.beatBroadnessRatio = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : DEFAULT_BEAT_BROADNESS_RATIO;
  }

  private getBeatConfig() {
    return {
      ...DEFAULT_BEAT_DETECT_CONFIG,
      beatMinLevel: this.beatMinLevel,
      fluxThreshold: this.beatFluxThreshold,
      broadnessRatio: this.beatBroadnessRatio,
    };
  }

  getAudioData(fps = 30): AudioData {
    this.analyserNode.getFloatTimeDomainData(this.timeDomainData);
    return analyzeFrameFromSamples(
      this.timeDomainData,
      this.context.sampleRate,
      fps,
      this.sensitivity,
      this.smoothing,
      this.analyzerState,
      this.getBeatConfig(),
    );
  }

  getRawAudioData(fps = 30): AudioData {
    this.analyserNode.getFloatTimeDomainData(this.timeDomainData);
    return analyzeFrameFromSamples(
      this.timeDomainData,
      this.context.sampleRate,
      fps,
      1,
      0,
      this.rawAnalyzerState,
      this.getBeatConfig(),
    );
  }

  resetBeatDetector(): void {
    resetAnalyzerState(this.analyzerState);
    resetAnalyzerState(this.rawAnalyzerState);
  }

  disconnect(): void {
    this.analyserNode.disconnect();
    this.outputGain.disconnect();
  }
}
