export interface Layer {
  id: string;
  effect: string;   // 'spectrum' | 'waveform' | 'circular'
  palette: string;
  opacity: number;  // 0..1
  blendMode: string; // 'source-over' | 'screen' | 'lighter' | 'multiply'
  transform?: Transform;
  customPalette?: string[];
}

export interface Transform {
  rotation: number;
  mirrorX: boolean;
  mirrorY: boolean;
  offsetX: number;
  offsetY: number;
  scale: number;
  scaleX: number;
  scaleY: number;
}
