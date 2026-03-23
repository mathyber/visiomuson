export interface Layer {
  id: string;
  effect: string;   // 'spectrum' | 'waveform' | 'circular'
  palette: string;
  opacity: number;  // 0..1
  blendMode: string; // 'source-over' | 'screen' | 'lighter' | 'multiply'
}
