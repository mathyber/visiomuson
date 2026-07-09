import { extname } from 'path';

export const MAX_FONT_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB (covers variable fonts)

const ALLOWED_FONT_EXTENSIONS = new Set(['.ttf', '.otf', '.woff', '.woff2']);

export const ADMIN_FONT_LICENSE_TYPES = ['ofl', 'apache2', 'ufl', 'cc0'] as const;
export type AdminFontLicenseType = (typeof ADMIN_FONT_LICENSE_TYPES)[number];

export function isValidAdminFontLicenseType(value: unknown): value is AdminFontLicenseType {
  return typeof value === 'string' && (ADMIN_FONT_LICENSE_TYPES as readonly string[]).includes(value);
}

interface FontUploadMeta {
  filename?: string;
}

export function validateFontUploadMeta(meta: FontUploadMeta): { ok: true; ext: string } | { ok: false; error: string } {
  const fileName = typeof meta.filename === 'string' ? meta.filename.trim() : '';
  if (!fileName) {
    return { ok: false, error: 'Font filename is required' };
  }

  const ext = extname(fileName).toLowerCase();
  if (!ALLOWED_FONT_EXTENSIONS.has(ext)) {
    return { ok: false, error: 'Unsupported font type. Allowed: .ttf, .otf, .woff, .woff2' };
  }

  // Browsers/OSes report inconsistent (often generic) MIME types for font uploads, so the
  // file header is checked separately via validateFontFileSignature instead of trusting MIME.
  return { ok: true, ext };
}

const SFNT_TAGS = new Set(['OTTO', 'true', 'ttcf']);

/** Checks the sfnt/wOFF/wOFF2 magic bytes so an arbitrary renamed file can't pass as a font. */
export function validateFontFileSignature(buffer: Buffer): boolean {
  if (buffer.length < 4) return false;
  const tag = buffer.toString('latin1', 0, 4);
  if (SFNT_TAGS.has(tag) || tag === 'wOFF' || tag === 'wOF2') return true;
  // TrueType sfnt version 0x00010000
  return buffer[0] === 0x00 && buffer[1] === 0x01 && buffer[2] === 0x00 && buffer[3] === 0x00;
}

export function contentTypeForFontExt(ext: string): string {
  switch (ext) {
    case '.woff2': return 'font/woff2';
    case '.woff': return 'font/woff';
    case '.otf': return 'font/otf';
    default: return 'font/ttf';
  }
}
