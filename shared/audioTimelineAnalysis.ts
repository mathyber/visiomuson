export interface AudioAnalysisTimeline {
  version: 1;
  library: 'meyda';
  generatedAt: number;
  durationSec: number;
  sampleRate: number;
  frameCount: number;
  resolutionSec: number;
  features: {
    rms: number[];
    spectralFlux: number[];
    spectralCentroid: number[];
    spectralFlatness: number[];
    zcr: number[];
  };
}

export interface EssentiaAudioAnalysisTimeline {
  version: 1;
  library: 'essentia';
  generatedAt: number;
  durationSec: number;
  sampleRate: number;
  frameCount: number;
  resolutionSec: number;
  features: {
    spectralRms: number[];
    spectralFlux: number[];
    spectralRolloff: number[];
    pitch: number[];
    zcr: number[];
  };
}
