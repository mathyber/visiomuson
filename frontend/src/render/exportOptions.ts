export type ExportResolution = 'screen' | '720p' | '1080p' | '1440p' | '4k';
export type RecordFps = 30 | 60;
export type ServerExportFps = 30 | 60 | 120;
export type RecordQuality = 'auto' | 'high' | 'ultra';

export const RESOLUTION_HEIGHTS: Partial<Record<ExportResolution, number>> = {
  '720p': 720,
  '1080p': 1080,
  '1440p': 1440,
  '4k': 2160,
};

export const QUALITY_BITRATES: Record<ExportResolution, Record<Exclude<RecordQuality, 'auto'>, number>> = {
  'screen': { high: 8_000_000, ultra: 16_000_000 },
  '720p': { high: 8_000_000, ultra: 16_000_000 },
  '1080p': { high: 16_000_000, ultra: 32_000_000 },
  '1440p': { high: 24_000_000, ultra: 48_000_000 },
  '4k': { high: 40_000_000, ultra: 80_000_000 },
};
