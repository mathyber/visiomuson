import { extname } from 'path';

export const MAX_AUDIO_FILE_SIZE_BYTES = 500 * 1024 * 1024;

const AUDIO_TYPES_BY_EXT: Record<string, string[]> = {
  '.mp3': ['audio/mpeg', 'audio/mp3'],
  '.wav': ['audio/wav', 'audio/wave', 'audio/x-wav'],
  '.ogg': ['audio/ogg', 'application/ogg'],
  '.flac': ['audio/flac', 'audio/x-flac'],
  '.aac': ['audio/aac', 'audio/x-aac'],
  '.m4a': ['audio/mp4', 'audio/x-m4a', 'audio/m4a'],
};

const ALLOWED_AUDIO_EXTENSIONS = new Set(Object.keys(AUDIO_TYPES_BY_EXT));
const ALLOWED_AUDIO_MIME_TYPES = new Set(
  Object.values(AUDIO_TYPES_BY_EXT).flat(),
);

interface AudioUploadMeta {
  filename?: string;
  mimetype?: string;
}

export function validateAudioUploadMeta(meta: AudioUploadMeta): { ok: true; ext: string } | { ok: false; error: string } {
  const fileName = typeof meta.filename === 'string' ? meta.filename.trim() : '';
  if (!fileName) {
    return { ok: false, error: 'Audio filename is required' };
  }

  const ext = extname(fileName).toLowerCase();
  if (!ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: 'Unsupported audio file type. Allowed: .mp3, .wav, .ogg, .flac, .aac, .m4a',
    };
  }

  const mimeType = typeof meta.mimetype === 'string' ? meta.mimetype.toLowerCase() : '';
  if (!mimeType || !ALLOWED_AUDIO_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      error: 'Unsupported audio MIME type. Allowed audio formats: MP3, WAV, OGG, FLAC, AAC, M4A',
    };
  }

  const allowedMimeTypes = AUDIO_TYPES_BY_EXT[ext];
  if (!allowedMimeTypes.includes(mimeType)) {
    return {
      ok: false,
      error: 'Audio file extension does not match MIME type',
    };
  }

  return { ok: true, ext };
}

export function audioContentTypeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.mp3': return 'audio/mpeg';
    case '.wav': return 'audio/wav';
    case '.ogg': return 'audio/ogg';
    case '.flac': return 'audio/flac';
    case '.aac': return 'audio/aac';
    case '.m4a': return 'audio/mp4';
    default: return 'application/octet-stream';
  }
}
