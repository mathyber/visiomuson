import { extname } from 'path';

export const MAX_IMAGE_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB
export const ALLOW_SVG_UPLOADS = false;

const IMAGE_TYPES_BY_EXT: Record<string, string[]> = {
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  // .jfif/.jpe are just JPEG data under a less common extension (browsers/OSes produce .jfif for
  // e.g. pasted/"save image as" flows) — accepted here, then normalized to .jpg below so storage,
  // the served Content-Type (contentTypeForExt in projects/routes.ts), and anything else keying
  // off the extension only ever has to know about the one canonical JPEG extension.
  '.jfif': ['image/jpeg'],
  '.jpe': ['image/jpeg'],
  '.webp': ['image/webp'],
  '.gif': ['image/gif'],
  ...(ALLOW_SVG_UPLOADS ? { '.svg': ['image/svg+xml'] } : {}),
};

const EXT_ALIASES: Record<string, string> = {
  '.jfif': '.jpg',
  '.jpe': '.jpg',
};

const ALLOWED_IMAGE_EXTENSIONS = new Set(Object.keys(IMAGE_TYPES_BY_EXT));
const ALLOWED_IMAGE_MIME_TYPES = new Set(Object.values(IMAGE_TYPES_BY_EXT).flat());

interface ImageUploadMeta {
  filename?: string;
  mimetype?: string;
}

export function validateImageUploadMeta(meta: ImageUploadMeta): { ok: true; ext: string } | { ok: false; error: string } {
  const fileName = typeof meta.filename === 'string' ? meta.filename.trim() : '';
  if (!fileName) {
    return { ok: false, error: 'Image filename is required' };
  }

  const rawExt = extname(fileName).toLowerCase();
  if (!ALLOWED_IMAGE_EXTENSIONS.has(rawExt)) {
    return {
      ok: false,
      error: ALLOW_SVG_UPLOADS
        ? 'Unsupported image type. Allowed: .png, .jpg, .jpeg, .webp, .gif, .svg'
        : 'Unsupported image type. Allowed: .png, .jpg, .jpeg, .webp, .gif',
    };
  }

  const mimeType = typeof meta.mimetype === 'string' ? meta.mimetype.toLowerCase() : '';
  if (!mimeType || !ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      error: 'Unsupported image MIME type',
    };
  }

  const allowedMimeTypes = IMAGE_TYPES_BY_EXT[rawExt];
  if (!allowedMimeTypes.includes(mimeType)) {
    return {
      ok: false,
      error: 'Image file extension does not match MIME type',
    };
  }

  return { ok: true, ext: EXT_ALIASES[rawExt] ?? rawExt };
}
