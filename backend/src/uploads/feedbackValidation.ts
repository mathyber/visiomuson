import { extname } from 'path';

export const MAX_FEEDBACK_ATTACHMENT_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_FEEDBACK_MESSAGE_LENGTH = 5000;

// Audio, images, video, and plain text only — no code or executable files.
const FEEDBACK_TYPES_BY_EXT: Record<string, string[]> = {
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.webp': ['image/webp'],
  '.gif': ['image/gif'],
  '.mp3': ['audio/mpeg', 'audio/mp3'],
  '.wav': ['audio/wav', 'audio/wave', 'audio/x-wav'],
  '.ogg': ['audio/ogg', 'application/ogg'],
  '.flac': ['audio/flac', 'audio/x-flac'],
  '.aac': ['audio/aac', 'audio/x-aac'],
  '.m4a': ['audio/mp4', 'audio/x-m4a', 'audio/m4a'],
  '.mp4': ['video/mp4'],
  '.webm': ['video/webm'],
  '.mov': ['video/quicktime'],
  '.mkv': ['video/x-matroska'],
  '.txt': ['text/plain'],
  '.md': ['text/markdown', 'text/plain', 'text/x-markdown'],
};

const ALLOWED_FEEDBACK_EXTENSIONS = new Set(Object.keys(FEEDBACK_TYPES_BY_EXT));
const ALLOWED_FEEDBACK_MIME_TYPES = new Set(Object.values(FEEDBACK_TYPES_BY_EXT).flat());

interface FeedbackAttachmentMeta {
  filename?: string;
  mimetype?: string;
}

export function validateFeedbackAttachmentMeta(
  meta: FeedbackAttachmentMeta,
): { ok: true; ext: string } | { ok: false; error: string } {
  const fileName = typeof meta.filename === 'string' ? meta.filename.trim() : '';
  if (!fileName) {
    return { ok: false, error: 'Attachment filename is required' };
  }

  const ext = extname(fileName).toLowerCase();
  if (!ALLOWED_FEEDBACK_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: 'Unsupported attachment type. Allowed: images, audio, video, and plain text (.txt, .md) — no code files',
    };
  }

  const mimeType = typeof meta.mimetype === 'string' ? meta.mimetype.toLowerCase() : '';
  if (!mimeType || !ALLOWED_FEEDBACK_MIME_TYPES.has(mimeType)) {
    return { ok: false, error: 'Unsupported attachment MIME type' };
  }

  const allowedMimeTypes = FEEDBACK_TYPES_BY_EXT[ext];
  if (!allowedMimeTypes.includes(mimeType)) {
    return { ok: false, error: 'Attachment file extension does not match MIME type' };
  }

  return { ok: true, ext };
}
