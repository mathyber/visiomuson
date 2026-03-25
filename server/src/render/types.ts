export interface Layer {
  id: string;
  layerType?: 'effect' | 'image' | 'text';  // undefined means 'effect'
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
  // Text fields
  text?: string;
  fontFamily?: string;
  fontSize?: number;         // in "1080p units", scaled by canvas height/1080
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textColor?: string;        // hex, default '#ffffff'
  textDecoration?: 'none' | 'underline' | 'line-through';
  textStrokeEnabled?: boolean;
  textStrokeColor?: string;    // hex, default '#000000'
  textStrokeOpacity?: number;  // 0..1, default 1
  textStrokeWidth?: number;    // in "1080p units", default 3
  textAlign?: 'left' | 'center' | 'right';
  textPositionX?: number;    // 0..100 (% of canvas width), default 50
  textPositionY?: number;    // 0..100 (% of canvas height), default 50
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
