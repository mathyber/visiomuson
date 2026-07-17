import type { TranslationKey } from '../i18n/index.js';

/**
 * Render-pipeline errors are raw technical strings from the worker/WebCodecs
 * (e.g. "VideoEncoder error: ..."), not localized. Map the common failure
 * shapes to a short localized summary; the raw string is shown separately as
 * detail, so a user isn't left staring at an opaque browser error with no
 * next step, while the original text stays available for bug reports.
 */
export function toFriendlyRenderErrorSummary(raw: string, t: (key: TranslationKey) => string): string {
  return t(classifyRenderError(raw));
}

function classifyRenderError(raw: string): TranslationKey {
  const lower = raw.toLowerCase();
  if (lower.includes('does not support in-browser video export') || lower.includes('no supported video codec')) {
    return 'localExportErrorUnsupported';
  }
  if (lower.includes('videoencoder error') || lower.includes('audioencoder error')) {
    return 'localExportErrorCodec';
  }
  if (lower.includes('muxer') || lower.includes('finalize failed')) {
    return 'localExportErrorEncode';
  }
  if (lower.includes('file write failed') || lower.includes('file close failed')) {
    return 'localExportErrorDisk';
  }
  if (lower.startsWith('render failed')) {
    return 'localExportErrorCrash';
  }
  return 'localExportError';
}
