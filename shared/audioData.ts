export interface AudioData {
  frequencies: Float32Array;
  waveform: Float32Array;
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  isBeat: boolean;
  bpm: number;
}
