import { existsSync, readdirSync, statSync, rmSync, type Dirent } from 'fs';
import path, { join, relative, resolve } from 'path';
import { db } from '../db/client.js';
import { config } from '../config.js';
import {
  adminFonts,
  globalAiEffects,
  globalAiProcessors,
  layerTemplates,
  projects,
  savedAiEffects,
  savedAiProcessors,
  userAudioAssets,
  userFonts,
} from '../db/schema.js';

export interface UploadOrphanEntry {
  path: string;
  relativePath: string;
  bytes: number;
  reason: 'untracked-file' | 'orphan-image';
}

export interface UploadOrphanScanResult {
  uploadsRoot: string;
  totalFilesScanned: number;
  orphanFiles: number;
  orphanBytes: number;
  byReason: Record<'untracked-file' | 'orphan-image', { files: number; bytes: number }>;
  top: UploadOrphanEntry[];
}

export interface UploadOrphanCleanupResult extends UploadOrphanScanResult {
  deletedFiles: number;
  deletedBytes: number;
  deleted: UploadOrphanEntry[];
}

interface ScanOptions {
  limit: number;
}

const MAX_LIST_LIMIT = 5_000;

function normalizeLimit(raw: number | undefined, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), MAX_LIST_LIMIT);
}

function normalizeFsPath(value: string): string {
  return resolve(value);
}

function isWithin(root: string, target: string): boolean {
  const rel = relative(root, target);
  return !(rel.startsWith('..') || path.isAbsolute(rel));
}

function walkFilesRecursively(dir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  const stack = [dir];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: Dirent[];
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        out.push(full);
      }
    }
  }
}

function safeFileSize(filePath: string): number {
  try {
    const st = statSync(filePath);
    return st.isFile() ? st.size : 0;
  } catch {
    return 0;
  }
}

function collectReferencedFiles(uploadsRoot: string): Set<string> {
  const referenced = new Set<string>();

  const assets = db.select({ filePath: userAudioAssets.filePath }).from(userAudioAssets).all();
  for (const row of assets) {
    const fp = normalizeFsPath(row.filePath);
    if (isWithin(uploadsRoot, fp)) referenced.add(fp);
  }

  const projectRows = db
    .select({
      id: projects.id,
      userId: projects.userId,
      settings: projects.settings,
      thumbnailPath: projects.thumbnailPath,
      previewClipPath: projects.previewClipPath,
      audioPath: projects.audioPath,
    })
    .from(projects)
    .all();

  for (const row of projectRows) {
    if (row.thumbnailPath) {
      const fp = normalizeFsPath(row.thumbnailPath);
      if (isWithin(uploadsRoot, fp)) referenced.add(fp);
    }
    if (row.previewClipPath) {
      const fp = normalizeFsPath(row.previewClipPath);
      if (isWithin(uploadsRoot, fp)) referenced.add(fp);
    }
    if (row.audioPath) {
      const fp = normalizeFsPath(row.audioPath);
      if (isWithin(uploadsRoot, fp)) referenced.add(fp);
    }

    const imagePrefix = `/api/projects/${row.id}/images/`;
    const referencedImageNames = collectProjectImageNames(row.settings, imagePrefix);
    for (const name of referencedImageNames) {
      const fp = normalizeFsPath(join(uploadsRoot, row.userId, row.id, 'images', name));
      if (isWithin(uploadsRoot, fp)) referenced.add(fp);
    }
  }

  const templateRows = db
    .select({
      id: layerTemplates.id,
      thumbnailPath: layerTemplates.thumbnailPath,
    })
    .from(layerTemplates)
    .all();
  for (const row of templateRows) {
    if (row.thumbnailPath) {
      const fp = normalizeFsPath(row.thumbnailPath);
      if (isWithin(uploadsRoot, fp)) referenced.add(fp);
    }
    const templateDir = normalizeFsPath(join(uploadsRoot, 'layer-templates', row.id));
    if (existsSync(templateDir)) {
      const files: string[] = [];
      walkFilesRecursively(templateDir, files);
      for (const file of files) referenced.add(normalizeFsPath(file));
    }
  }

  // Saved/global AI effect & processor thumbnails (`ai-effects/{saved,global}/<id>/thumbnail.jpg`,
  // `ai-processors/{saved,global}/<id>/thumbnail.jpg` — see aiEffects/routes.ts's `*ThumbnailDir`
  // helpers). Without these, every live thumbnail is misidentified as an untracked orphan.
  for (const table of [savedAiEffects, globalAiEffects, savedAiProcessors, globalAiProcessors]) {
    const rows = db.select({ thumbnailPath: table.thumbnailPath }).from(table).all();
    for (const row of rows) {
      if (!row.thumbnailPath) continue;
      const fp = normalizeFsPath(row.thumbnailPath);
      if (isWithin(uploadsRoot, fp)) referenced.add(fp);
    }
  }

  const userFontRows = db.select({ filePath: userFonts.filePath }).from(userFonts).all();
  for (const row of userFontRows) {
    const fp = normalizeFsPath(row.filePath);
    if (isWithin(uploadsRoot, fp)) referenced.add(fp);
  }

  const adminFontRows = db.select({ filePath: adminFonts.filePath }).from(adminFonts).all();
  for (const row of adminFontRows) {
    const fp = normalizeFsPath(row.filePath);
    if (isWithin(uploadsRoot, fp)) referenced.add(fp);
  }

  return referenced;
}

function collectProjectImageNames(settingsRaw: string | null, imagePrefix: string): Set<string> {
  const out = new Set<string>();
  if (!settingsRaw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(settingsRaw);
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== 'object') return out;
  const layers = (parsed as { layers?: unknown }).layers;
  if (!Array.isArray(layers)) return out;

  const addIfReferenced = (url: unknown) => {
    if (typeof url !== 'string' || !url) return;
    const idx = url.indexOf(imagePrefix);
    if (idx < 0) return;
    const tail = url.slice(idx + imagePrefix.length);
    const file = path.basename(tail);
    if (file) out.add(file);
  };

  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    // `imageDataUrl` moved into `imageParams` on the frontend (module-chain migration) — read both
    // so projects saved by an older/newer client build are never mistaken for having no images.
    const l = layer as { imageDataUrl?: unknown; imageParams?: { imageDataUrl?: unknown }; effectParams?: Record<string, unknown> };
    addIfReferenced(l.imageParams?.imageDataUrl);
    addIfReferenced(l.imageDataUrl);
    // AI-effect `type: "image"` params (SchemaParamsPanel.tsx) — an aicustom layer's own generated
    // schema decides how many of these exist and under what key names, so rather than trying to
    // read that schema here too, just check every string value on effectParams: anything that
    // isn't one of this project's own upload URLs is harmlessly ignored by addIfReferenced above.
    if (l.effectParams && typeof l.effectParams === 'object') {
      for (const value of Object.values(l.effectParams)) addIfReferenced(value);
    }
  }

  return out;
}

function detectReason(uploadsRoot: string, fullPath: string): 'untracked-file' | 'orphan-image' {
  const rel = relative(uploadsRoot, fullPath).replace(/\\/g, '/');
  const parts = rel.split('/').filter(Boolean);
  if (parts.length >= 4 && parts[2] === 'images') {
    return 'orphan-image';
  }
  return 'untracked-file';
}

function buildScanResult(candidates: UploadOrphanEntry[], uploadsRoot: string, totalFilesScanned: number, limit: number): UploadOrphanScanResult {
  const orphanBytes = candidates.reduce((sum, item) => sum + item.bytes, 0);
  const byReason = {
    'untracked-file': { files: 0, bytes: 0 },
    'orphan-image': { files: 0, bytes: 0 },
  };
  for (const item of candidates) {
    byReason[item.reason].files += 1;
    byReason[item.reason].bytes += item.bytes;
  }
  const top = [...candidates]
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, limit);
  return {
    uploadsRoot,
    totalFilesScanned,
    orphanFiles: candidates.length,
    orphanBytes,
    byReason,
    top,
  };
}

export function scanUploadOrphans(limitRaw?: number): UploadOrphanScanResult {
  const limit = normalizeLimit(limitRaw, 200);
  const uploadsRoot = normalizeFsPath(config.uploadsDir);
  if (!existsSync(uploadsRoot)) {
    return {
      uploadsRoot,
      totalFilesScanned: 0,
      orphanFiles: 0,
      orphanBytes: 0,
      byReason: {
        'untracked-file': { files: 0, bytes: 0 },
        'orphan-image': { files: 0, bytes: 0 },
      },
      top: [],
    };
  }

  const referenced = collectReferencedFiles(uploadsRoot);
  const allFiles: string[] = [];
  walkFilesRecursively(uploadsRoot, allFiles);

  const orphanCandidates: UploadOrphanEntry[] = [];
  for (const file of allFiles) {
    const full = normalizeFsPath(file);
    if (referenced.has(full)) continue;
    if (!isWithin(uploadsRoot, full)) continue;
    const bytes = safeFileSize(full);
    orphanCandidates.push({
      path: full,
      relativePath: relative(uploadsRoot, full).replace(/\\/g, '/'),
      bytes,
      reason: detectReason(uploadsRoot, full),
    });
  }

  return buildScanResult(orphanCandidates, uploadsRoot, allFiles.length, limit);
}

export function cleanupUploadOrphans(options: ScanOptions): UploadOrphanCleanupResult {
  const scan = scanUploadOrphans(options.limit);
  const uploadsRoot = normalizeFsPath(scan.uploadsRoot);
  const limit = normalizeLimit(options.limit, 200);
  const toDelete = [...scan.top].slice(0, limit);

  let deletedFiles = 0;
  let deletedBytes = 0;
  const deleted: UploadOrphanEntry[] = [];
  for (const entry of toDelete) {
    const target = normalizeFsPath(entry.path);
    if (!isWithin(uploadsRoot, target)) continue;
    try {
      if (existsSync(target)) {
        rmSync(target, { force: true });
      }
      deletedFiles += 1;
      deletedBytes += entry.bytes;
      deleted.push(entry);
    } catch {
      // Keep cleanup best-effort.
    }
  }

  const postScan = scanUploadOrphans(options.limit);
  return {
    ...postScan,
    deletedFiles,
    deletedBytes,
    deleted,
  };
}
