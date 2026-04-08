export type ExportFileType = 'server' | 'local' | 'recording';
const DEFAULT_BRAND_SUFFIX = 'VISIOMUSON';

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatRenderDate(input: number | Date): string {
  const date = typeof input === 'number' ? new Date(input) : input;
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `${y}-${m}-${d}_${hh}-${mm}-${ss}`;
}

function sanitizeNamePart(value: string): string {
  const cleaned = value
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^\.+|\.+$/g, '');
  return cleaned || 'project';
}

function sanitizeSegment(value: string): string {
  return sanitizeNamePart(value).replace(/^-+|-+$/g, '');
}

interface BuildExportFilenameOptions {
  technical?: Array<string | number | null | undefined>;
  brandSuffix?: string;
}

export function buildBrandSuffixFromUrl(urlLike?: string | null): string {
  const raw = String(urlLike ?? '').trim();
  if (!raw) return DEFAULT_BRAND_SUFFIX;

  let host = raw;
  try {
    host = raw.includes('://') ? new URL(raw).host : raw;
  } catch {
    host = raw;
  }

  const normalizedHost = host.replace(/^www\./i, '');
  const safeHost = sanitizeSegment(normalizedHost);
  if (!safeHost) return DEFAULT_BRAND_SUFFIX;
  return `${DEFAULT_BRAND_SUFFIX}(${safeHost})`;
}

export function buildExportFilename(
  projectName: string,
  renderDate: number | Date,
  type: ExportFileType,
  extension: string,
  options?: BuildExportFilenameOptions,
): string {
  const safeProject = sanitizeNamePart(projectName);
  const safeExt = extension.replace(/^\./, '') || 'bin';
  const techRaw = options?.technical ?? [];
  const technical = techRaw
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .map(sanitizeSegment)
    .filter(Boolean)
    .join('-');
  const brand = sanitizeSegment(options?.brandSuffix ?? DEFAULT_BRAND_SUFFIX) || sanitizeSegment(DEFAULT_BRAND_SUFFIX);
  const techPart = technical ? `-${technical}` : '';
  return `${safeProject}-${formatRenderDate(renderDate)}-${type}${techPart}-${brand}.${safeExt}`;
}
