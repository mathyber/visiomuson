import type { AudioData } from './types.js';
import { analyzeFrameFromSamples, createAnalyzerState, resetAnalyzerState, FFT_SIZE } from '@shared/audioAnalysis.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING } from '@shared/audioDefaults.js';
import type { CrossingConfig } from '@shared/audioDefaults.js';

export class AudioAnalyser {
  readonly context: AudioContext;
  private analyserNode: AnalyserNode;
  private outputGain: GainNode;
  private timeDomainData: Float32Array<ArrayBuffer>;
  private analyzerState = createAnalyzerState();
  private rawAnalyzerState = createAnalyzerState();
  private sensitivity = DEFAULT_AUDIO_SENSITIVITY;
  private smoothing = DEFAULT_AUDIO_SMOOTHING;
  private crossingDetectors: CrossingConfig[] = [];
  private lastAudioData: AudioData | null = null;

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

  setCrossingDetectors(detectors: CrossingConfig[]): void {
    this.crossingDetectors = detectors;
  }

  getAudioData(fps = 30): AudioData {
    this.analyserNode.getFloatTimeDomainData(this.timeDomainData);
    this.lastAudioData = analyzeFrameFromSamples(
      this.timeDomainData,
      this.context.sampleRate,
      fps,
      this.sensitivity,
      this.smoothing,
      this.analyzerState,
      this.crossingDetectors,
    );
    return this.lastAudioData;
  }

  getLastAudioData(): AudioData | null {
    return this.lastAudioData;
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
      this.crossingDetectors,
    );
  }

  getRawOctaveBands(): Float32Array {
    return this.rawAnalyzerState.crossingRawBandsBuf;
  }

  resetState(): void {
    resetAnalyzerState(this.analyzerState);
    resetAnalyzerState(this.rawAnalyzerState);
  }

  disconnect(): void {
    this.analyserNode.disconnect();
    this.outputGain.disconnect();
  }
}
