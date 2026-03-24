export interface AudioData {
  frequencies: Float32Array<ArrayBuffer>;
  waveform: Float32Array<ArrayBuffer>;
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  isBeat: boolean;
  bpm: number;
}

export type AudioSourceType = 'file' | 'microphone' | 'display' | 'none';

export interface PlaybackState {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  sourceType: AudioSourceType;
}
