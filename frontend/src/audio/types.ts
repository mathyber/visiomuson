export type { AudioData } from '@shared/audioData.js';

export type AudioSourceType = 'file' | 'microphone' | 'display' | 'none';

export interface PlaybackState {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  sourceType: AudioSourceType;
}
