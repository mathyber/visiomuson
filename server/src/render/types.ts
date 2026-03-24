export interface Layer {
  id: string;
  layerType?: 'effect' | 'image';  // undefined means 'effect'
  // Effect fields
  effect?: string;   // 'spectrum' | 'waveform' | 'circular'
  palette?: string;
  customPalette?: string[];
  // Image fields
  imageDataUrl?: string;    // base64 data URL sent from frontend
  imageName?: string;
  fit?: 'contain' | 'cover' | 'fill' | 'none';
  pulse?: boolean;
  pulseIntensity?: number;  // 0..1
  // Common
  opacity: number;  // 0..1
  blendMode: string; // 'source-over' | 'screen' | 'lighter' | 'multiply'
  transform?: Transform;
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
