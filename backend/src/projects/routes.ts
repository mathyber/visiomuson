import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { eq, and, desc, lt, or, isNotNull, notInArray } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { mkdirSync, existsSync, rmSync, createReadStream, readdirSync, statSync, renameSync, copyFileSync } from 'fs';
import { join, extname, basename } from 'path';
import { pipeline } from 'stream/promises';
import { createWriteStream } from 'fs';
import { db } from '../db/client.js';
import { layerTemplates, projects, userAudioAssets } from '../db/schema.js';
import { recalculateUserStorageStats } from '../storage/stats.js';
import {
  ensureUserAudioDir,
  resolveProjectAudioDiskPath,
  tryDeleteAudioAssetIfOrphaned,
  userAudioUploadDir,
} from './projectAudio.js';
import { authenticate, requireVerifiedEmail } from '../auth/middleware.js';
import { config } from '../config.js';
import {
  MAX_AUDIO_FILE_SIZE_BYTES,
  validateAudioUploadMeta,
} from '../uploads/audioValidation.js';
import {
  MAX_IMAGE_FILE_SIZE_BYTES,
  validateImageUploadMeta,
} from '../uploads/imageValidation.js';
import { applyStorageDelta, checkStorageQuota, getFileSizeBytes } from '../storage/stats.js';
import { migrateProjectSettings } from '../db/layerMigrations.js';

/** Hover-preview clips are short (~4s), low-bitrate, muted MP4s — generous cap for safety. */
const MAX_PREVIEW_CLIP_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

interface ProjectBody {
  name?: string;
  settings?: Record<string, unknown>;
  isDemoProject?: boolean;
  isLayerComposition?: boolean;
  /** Link project to an existing account audio asset, or `null` to clear audio. */
  audioAssetId?: string | null;
  /** Use another of the user's projects as the audio source (same account audio asset). */
  linkAudioFromProjectId?: string | null;
}

interface ProjectListQuery {
  cursor?: string;
  limit?: string;
  hideLayerTemplateSources?: string;
  layerCompositionsOnly?: string;
  hideDemoProjects?: string;
}

function buildProjectAudioUrl(_projectId: string, row: { audioAssetId: string | null }): string | undefined {
  if (row.audioAssetId) return `/api/audio-assets/${row.audioAssetId}/stream`;
  return undefined;
}

export default async function projectRoutes(app: FastifyInstance): Promise<void> {
  await app.register(multipart, { limits: { fileSize: MAX_AUDIO_FILE_SIZE_BYTES } });

  // All routes require auth
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', requireVerifiedEmail);

  // GET / — list user's projects
  app.get<{ Querystring: ProjectListQuery }>('/', async (request, reply) => {
    const userId = request.userId!;
    const limit = normalizePageLimit(request.query.limit, 24, 500);
    const cursor = parseCursor(request.query.cursor);
    const hiddenTemplateSourceIds = request.query.hideLayerTemplateSources === 'true'
      ? db
        .select({ sourceProjectId: layerTemplates.sourceProjectId })
        .from(layerTemplates)
        .where(and(
          eq(layerTemplates.createdByUserId, userId),
          isNotNull(layerTemplates.sourceProjectId),
        ))
        .all()
        .map((row) => row.sourceProjectId)
        .filter((id): id is string => Boolean(id))
      : [];
    const ownerWhere = request.query.layerCompositionsOnly === 'true'
      ? and(eq(projects.userId, userId), eq(projects.isLayerComposition, true))
      : eq(projects.userId, userId);
    const withoutTemplateSources = hiddenTemplateSourceIds.length > 0
      ? and(ownerWhere, notInArray(projects.id, hiddenTemplateSourceIds))
      : ownerWhere;
    const baseWhere = request.query.hideDemoProjects === 'true'
      ? and(withoutTemplateSources, eq(projects.isDemoProject, false))
      : withoutTemplateSources;
    const where = cursor
      ? and(
        baseWhere,
        or(
          lt(projects.updatedAt, cursor.ts),
          and(eq(projects.updatedAt, cursor.ts), lt(projects.id, cursor.id)),
        ),
      )
      : baseWhere;
    const rows = db
      .select()
      .from(projects)
      .where(where)
      .orderBy(desc(projects.updatedAt), desc(projects.id))
      .limit(limit + 1)
      .all();

    const pageRows = rows.slice(0, limit);
    const result = pageRows.map((p) => ({
      id: p.id,
      name: p.name,
      audioFileName: p.audioFileName,
      audioAssetId: p.audioAssetId ?? undefined,
      isDemoProject: p.isDemoProject,
      isLayerComposition: p.isLayerComposition,
      thumbnailUrl: p.thumbnailPath ? `/api/projects/${p.id}/thumbnail` : undefined,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));

    return reply.send({
      items: result,
      nextCursor: rows.length > limit
        ? encodeCursor(pageRows[pageRows.length - 1]?.updatedAt ?? null, pageRows[pageRows.length - 1]?.id ?? null)
        : null,
    });
  });

  // POST / — create project
  app.post<{ Body: ProjectBody }>('/', async (request, reply) => {
    const userId = request.userId!;
    const { name = 'Untitled', settings = {}, isDemoProject } = request.body ?? {};

    if (typeof name === 'string' && name.length > 255) {
      return reply.status(400).send({ error: 'Project name too long (max 255 characters)' });
    }

    const id = nanoid();
    const now = Date.now();

    db.insert(projects)
      .values({
        id,
        userId,
        name: String(name),
        settings: JSON.stringify(settings),
        isDemoProject: request.userRole === 'admin' ? Boolean(isDemoProject) : false,
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const project = db.select().from(projects).where(eq(projects.id, id)).get()!;

    return reply.status(201).send({
      id: project.id,
      name: project.name,
      audioFileName: project.audioFileName,
      audioAssetId: project.audioAssetId ?? undefined,
      audioUrl: buildProjectAudioUrl(project.id, project),
      isDemoProject: project.isDemoProject,
      isLayerComposition: project.isLayerComposition,
      settings: safeParseJson(project.settings),
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    });
  });

  // GET /:id — get project
  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const userId = request.userId!;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!project) {
      return reply.status(404).send({ error: 'Project not found' });
    }

    // Lazily self-heal old-format `Layer` data on read (see `../db/layerMigrations.ts`) — persist
    // once so this project doesn't pay the migration cost again on its next fetch.
    const { settings: migratedSettings, changed } = migrateProjectSettings(project.settings);
    if (changed) {
      db.update(projects).set({ settings: migratedSettings }).where(eq(projects.id, project.id)).run();
    }

    return reply.send({
      id: project.id,
      name: project.name,
      audioFileName: project.audioFileName,
      audioAssetId: project.audioAssetId ?? undefined,
      audioUrl: buildProjectAudioUrl(project.id, project),
      isDemoProject: project.isDemoProject,
      isLayerComposition: project.isLayerComposition,
      settings: safeParseJson(migratedSettings),
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    });
  });

  // POST /:id/copy — duplicate project with media files
  app.post<{ Params: { id: string } }>('/:id/copy', async (request, reply) => {
    const userId = request.userId!;
    const source = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!source) {
      return reply.status(404).send({ error: 'Project not found' });
    }

    let storageIncreaseBytes = estimateProjectMediaBytes(
      userId,
      source.id,
      source.audioAssetId,
      source.thumbnailPath,
      source.previewClipPath,
    );
    if (source.audioAssetId) {
      const shared = db
        .select()
        .from(userAudioAssets)
        .where(eq(userAudioAssets.id, source.audioAssetId))
        .get();
      storageIncreaseBytes -= getFileSizeBytes(shared?.filePath);
    }
    if (storageIncreaseBytes > 0) {
      const quota = checkStorageQuota(userId, storageIncreaseBytes);
      if (!quota.ok) {
        return sendStorageQuotaExceeded(reply, quota);
      }
    }

    const id = nanoid();
    const now = Date.now();
    const copiedName = buildCopiedProjectName(source.name);
    const copiedSettings = rewriteProjectImageUrls(safeParseJson(source.settings), source.id, id);
    const nextAudioPath = null;
    const nextThumbnailPath = source.thumbnailPath ? mapProjectFilePath(userId, source.id, id, source.thumbnailPath) : null;
    const nextPreviewClipPath = source.previewClipPath ? mapProjectFilePath(userId, source.id, id, source.previewClipPath) : null;

    const sourceDir = projectUploadsDir(userId, source.id);
    const targetDir = projectUploadsDir(userId, id);
    if (existsSync(sourceDir)) {
      copyDirectoryRecursive(sourceDir, targetDir);
    }

    db.insert(projects)
      .values({
        id,
        userId,
        isDemoProject: false,
        isLayerComposition: false,
        name: copiedName,
        audioFileName: source.audioFileName,
        audioPath: nextAudioPath,
        audioAssetId: source.audioAssetId,
        thumbnailPath: nextThumbnailPath,
        previewClipPath: nextPreviewClipPath,
        settings: JSON.stringify(copiedSettings),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    if (storageIncreaseBytes > 0) {
      applyStorageDelta(userId, { projectMediaBytes: storageIncreaseBytes });
    } else {
      recalculateUserStorageStats(userId);
    }

    const project = db.select().from(projects).where(eq(projects.id, id)).get()!;
    return reply.status(201).send({
      id: project.id,
      name: project.name,
      audioFileName: project.audioFileName,
      audioAssetId: project.audioAssetId ?? undefined,
      audioUrl: buildProjectAudioUrl(project.id, project),
      isDemoProject: project.isDemoProject,
      isLayerComposition: project.isLayerComposition,
      settings: safeParseJson(project.settings),
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    });
  });

  // PUT /:id — update project
  app.put<{ Params: { id: string }; Body: ProjectBody }>('/:id', async (request, reply) => {
    const userId = request.userId!;
    const { name, settings } = request.body ?? {};
    if (name !== undefined && typeof name === 'string' && name.length > 255) {
      return reply.status(400).send({ error: 'Project name too long (max 255 characters)' });
    }

    const existing = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!existing) {
      return reply.status(404).send({ error: 'Project not found' });
    }

    const patch: Partial<typeof existing> = { updatedAt: Date.now() };
    if (name !== undefined) patch.name = String(name);
    if (settings !== undefined) patch.settings = JSON.stringify(settings);
    if (request.userRole === 'admin' && typeof request.body?.isDemoProject === 'boolean') {
      patch.isDemoProject = request.body.isDemoProject;
    }
    if (typeof request.body?.isLayerComposition === 'boolean') {
      patch.isLayerComposition = request.body.isLayerComposition;
    }

    const body = request.body ?? {};
    let audioTouched = false;

    const linkSrc =
      typeof body.linkAudioFromProjectId === 'string' ? body.linkAudioFromProjectId.trim() : '';
    if (linkSrc) {
      if (linkSrc === request.params.id) {
        return reply.status(400).send({ error: 'Invalid linkAudioFromProjectId' });
      }
      const source = db
        .select()
        .from(projects)
        .where(and(eq(projects.id, linkSrc), eq(projects.userId, userId)))
        .get();
      if (!source) {
        return reply.status(404).send({ error: 'Source project not found' });
      }
      if (!source.audioAssetId) {
        return reply.status(400).send({ error: 'Source project has no attached audio' });
      }
      const disk = resolveProjectAudioDiskPath(source);
      if (!disk || !existsSync(disk)) {
        return reply.status(400).send({ error: 'Source project has no audio' });
      }
      patch.audioAssetId = source.audioAssetId;
      patch.audioFileName = source.audioFileName ?? basename(disk);
      patch.audioPath = null;
      audioTouched = true;
    } else if ('audioAssetId' in body && body.audioAssetId !== undefined) {
      const rawId = body.audioAssetId;
      if (rawId === null) {
        patch.audioAssetId = null;
        patch.audioPath = null;
        patch.audioFileName = null;
      } else if (typeof rawId === 'string' && rawId.trim()) {
        const asset = db
          .select()
          .from(userAudioAssets)
          .where(and(eq(userAudioAssets.id, rawId.trim()), eq(userAudioAssets.userId, userId)))
          .get();
        if (!asset) {
          return reply.status(400).send({ error: 'Audio asset not found' });
        }
        patch.audioAssetId = asset.id;
        patch.audioFileName = asset.fileName;
        patch.audioPath = null;
      } else {
        return reply.status(400).send({ error: 'Invalid audioAssetId' });
      }
      audioTouched = true;
    }

    db.update(projects)
      .set(patch)
      .where(eq(projects.id, request.params.id))
      .run();

    if (audioTouched) {
      const after = db.select().from(projects).where(eq(projects.id, request.params.id)).get()!;
      if (existing.audioAssetId && existing.audioAssetId !== after.audioAssetId) {
        tryDeleteAudioAssetIfOrphaned(existing.audioAssetId, userId);
      }
      recalculateUserStorageStats(userId);
    }

    if (settings !== undefined) {
      const nextImages = collectProjectImageFiles(settings, request.params.id);
      const imagesDir = projectImagesDir(userId, request.params.id);
      let removedImagesBytes = 0;
      if (existsSync(imagesDir)) {
        for (const file of readdirSync(imagesDir)) {
          if (!nextImages.has(file)) {
            const fullPath = join(imagesDir, file);
            removedImagesBytes += getFileSizeBytes(fullPath);
            try { rmSync(fullPath, { force: true }); } catch { /* ignore */ }
          }
        }
      }
      if (removedImagesBytes > 0) {
        applyStorageDelta(userId, { projectMediaBytes: -removedImagesBytes });
      }
    }

    const updated = db.select().from(projects).where(eq(projects.id, request.params.id)).get()!;

    return reply.send({
      id: updated.id,
      name: updated.name,
      audioFileName: updated.audioFileName,
      audioAssetId: updated.audioAssetId ?? undefined,
      audioUrl: buildProjectAudioUrl(updated.id, updated),
      isDemoProject: updated.isDemoProject,
      isLayerComposition: updated.isLayerComposition,
      settings: safeParseJson(updated.settings),
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    });
  });

  // PATCH /demo-order — admin-only: persist the display order for /demo-projects and the landing preview strip
  app.patch<{ Body: { orderedIds?: unknown } }>('/demo-order', async (request, reply) => {
    if (request.userRole !== 'admin') {
      return reply.status(403).send({ error: 'Admin only' });
    }
    const orderedIds = request.body?.orderedIds;
    if (!Array.isArray(orderedIds) || orderedIds.length === 0 || orderedIds.length > 500
      || !orderedIds.every((id) => typeof id === 'string' && id)) {
      return reply.status(400).send({ error: 'orderedIds must be a non-empty array of project ids' });
    }

    db.transaction((tx) => {
      orderedIds.forEach((id, index) => {
        tx.update(projects).set({ demoOrder: index }).where(eq(projects.id, id)).run();
      });
    });

    return reply.send({ ok: true });
  });

  // DELETE /:id — delete project and audio file
  app.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const userId = request.userId!;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!project) {
      return reply.status(404).send({ error: 'Project not found' });
    }

    const oldAssetId = project.audioAssetId;

    const projectDir = projectUploadsDir(userId, request.params.id);
    if (existsSync(projectDir)) {
      try { rmSync(projectDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }

    db.delete(projects).where(eq(projects.id, request.params.id)).run();

    if (oldAssetId) {
      tryDeleteAudioAssetIfOrphaned(oldAssetId, userId);
    }
    recalculateUserStorageStats(userId);

    return reply.send({ ok: true });
  });

  // POST /:id/audio — upload audio file
  app.post<{ Params: { id: string } }>('/:id/audio', async (request, reply) => {
    const userId = request.userId!;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!project) {
      return reply.status(404).send({ error: 'Project not found' });
    }

    const data = await request.file();
    if (!data) {
      return reply.status(400).send({ error: 'No file uploaded' });
    }

    const audioMeta = validateAudioUploadMeta({
      filename: data.filename,
      mimetype: data.mimetype,
    });
    if (!audioMeta.ok) {
      return reply.status(400).send({ error: audioMeta.error });
    }

    const ext = audioMeta.ext;
    const assetId = nanoid();
    ensureUserAudioDir(userId);
    const audioDir = userAudioUploadDir(userId);
    const finalPath = join(audioDir, `${assetId}${ext}`);
    const tempAudioPath = join(audioDir, `upload-${nanoid()}${ext}`);
    const oldAssetId = project.audioAssetId;
    const oldExclusiveLegacyBytes = oldAssetId ? 0 : getFileSizeBytes(project.audioPath);

    try {
      await pipeline(data.file, createWriteStream(tempAudioPath));
    } catch {
      try { rmSync(tempAudioPath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: `Audio file exceeds ${Math.floor(MAX_AUDIO_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
    }

    if (data.file.truncated) {
      try { rmSync(tempAudioPath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: `Audio file exceeds ${Math.floor(MAX_AUDIO_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
    }

    const newAudioSize = getFileSizeBytes(tempAudioPath);
    const storageDelta = newAudioSize - oldExclusiveLegacyBytes;
    if (storageDelta > 0) {
      const quota = checkStorageQuota(userId, storageDelta);
      if (!quota.ok) {
        try { rmSync(tempAudioPath, { force: true }); } catch { /* ignore */ }
        return sendStorageQuotaExceeded(reply, quota);
      }
    }

    try {
      if (existsSync(finalPath)) {
        rmSync(finalPath, { force: true });
      }
      renameSync(tempAudioPath, finalPath);
    } catch {
      try { rmSync(tempAudioPath, { force: true }); } catch { /* ignore */ }
      return reply.status(500).send({ error: 'Failed to store audio file' });
    }

    const now = Date.now();
    db.insert(userAudioAssets)
      .values({
        id: assetId,
        userId,
        filePath: finalPath,
        fileName: data.filename,
        byteSize: newAudioSize,
        createdAt: now,
      })
      .run();

    db.update(projects)
      .set({
        audioFileName: data.filename,
        audioPath: null,
        audioAssetId: assetId,
        updatedAt: now,
      })
      .where(eq(projects.id, request.params.id))
      .run();

    if (oldAssetId) {
      tryDeleteAudioAssetIfOrphaned(oldAssetId, userId);
    }
    recalculateUserStorageStats(userId);

    return reply.send({
      ok: true,
      audioFileName: data.filename,
      audioAssetId: assetId,
      audioUrl: `/api/audio-assets/${assetId}/stream`,
    });
  });

  // POST /:id/images — upload image file
  app.post<{ Params: { id: string } }>('/:id/images', async (request, reply) => {
    const userId = request.userId!;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!project) {
      return reply.status(404).send({ error: 'Project not found' });
    }

    const data = await request.file();
    if (!data) {
      return reply.status(400).send({ error: 'No file uploaded' });
    }

    const imageMeta = validateImageUploadMeta({
      filename: data.filename,
      mimetype: data.mimetype,
    });
    if (!imageMeta.ok) {
      return reply.status(400).send({ error: imageMeta.error });
    }

    const ext = imageMeta.ext;
    const imagesDir = projectImagesDir(userId, request.params.id);
    mkdirSync(imagesDir, { recursive: true });

    const imageId = nanoid();
    const imageFileName = `${imageId}${ext}`;
    const imagePath = join(imagesDir, imageFileName);

    try {
      await pipeline(data.file, createWriteStream(imagePath));
    } catch {
      try { rmSync(imagePath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: `Image file exceeds ${Math.floor(MAX_IMAGE_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
    }

    const fileSize = statSync(imagePath).size;
    if (fileSize > MAX_IMAGE_FILE_SIZE_BYTES) {
      try { rmSync(imagePath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: `Image file exceeds ${Math.floor(MAX_IMAGE_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
    }

    const quota = checkStorageQuota(userId, fileSize);
    if (!quota.ok) {
      try { rmSync(imagePath, { force: true }); } catch { /* ignore */ }
      return sendStorageQuotaExceeded(reply, quota);
    }

    applyStorageDelta(userId, { projectMediaBytes: fileSize });

    const imageUrl = `/api/projects/${request.params.id}/images/${imageFileName}`;
    return reply.send({ imageUrl, imageName: data.filename });
  });

  // GET /:id/images/:imageId — serve project image
  app.get<{ Params: { id: string; imageId: string } }>(
    '/:id/images/:imageId',
    async (request, reply) => {
      const userId = request.userId!;
      const project = db
        .select()
        .from(projects)
        .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
        .get();

      if (!project) {
        return reply.status(404).send({ error: 'Project not found' });
      }

      const safeName = basename(request.params.imageId);
      const imagePath = join(projectImagesDir(userId, request.params.id), safeName);
      if (!existsSync(imagePath)) {
        return reply.status(404).send({ error: 'Image not found' });
      }

      const contentType = contentTypeForExt(extname(safeName));
      const stream = createReadStream(imagePath);
      stream.on('error', () => { /* client disconnected — ignore */ });
      return reply
        .header('Content-Type', contentType)
        .header('Cache-Control', 'private, max-age=3600')
        .send(stream);
    },
  );

  // POST /:id/thumbnail — save a JPEG thumbnail for the project
  app.post<{ Params: { id: string } }>('/:id/thumbnail', async (request, reply) => {
    const userId = request.userId!;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!project) return reply.status(404).send({ error: 'Project not found' });

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const dir = projectUploadsDir(userId, request.params.id);
    mkdirSync(dir, { recursive: true });

    const thumbnailPath = join(dir, 'thumbnail.jpg');
    const tempThumbnailPath = join(dir, `thumbnail-upload-${nanoid()}.jpg`);
    const oldThumbnailSize = getFileSizeBytes(project.thumbnailPath);
    try {
      await pipeline(data.file, createWriteStream(tempThumbnailPath));
    } catch {
      try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: `Image file exceeds ${Math.floor(MAX_IMAGE_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
    }

    const newThumbnailSize = getFileSizeBytes(tempThumbnailPath);
    const storageDelta = newThumbnailSize - oldThumbnailSize;
    if (storageDelta > 0) {
      const quota = checkStorageQuota(userId, storageDelta);
      if (!quota.ok) {
        try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
        return sendStorageQuotaExceeded(reply, quota);
      }
    }

    try {
      if (existsSync(thumbnailPath)) {
        rmSync(thumbnailPath, { force: true });
      }
      renameSync(tempThumbnailPath, thumbnailPath);
    } catch {
      try { rmSync(tempThumbnailPath, { force: true }); } catch { /* ignore */ }
      return reply.status(500).send({ error: 'Failed to store thumbnail file' });
    }

    db.update(projects)
      .set({ thumbnailPath, updatedAt: Date.now() })
      .where(eq(projects.id, request.params.id))
      .run();
    if (storageDelta !== 0) {
      applyStorageDelta(userId, { projectMediaBytes: storageDelta });
    }

    // Keep derived layer-template thumbnails in sync so the template picker
    // always reflects the latest project look after a project save.
    const derivedTemplates = db
      .select({ id: layerTemplates.id })
      .from(layerTemplates)
      .where(eq(layerTemplates.sourceProjectId, request.params.id))
      .all();
    for (const tpl of derivedTemplates) {
      try {
        const tplDir = join(config.uploadsDir, 'layer-templates', tpl.id);
        mkdirSync(tplDir, { recursive: true });
        const tplThumbPath = join(tplDir, 'thumbnail.jpg');
        copyFileSync(thumbnailPath, tplThumbPath);
        db.update(layerTemplates)
          .set({ thumbnailPath: tplThumbPath, updatedAt: Date.now() })
          .where(eq(layerTemplates.id, tpl.id))
          .run();
      } catch {
        // Non-critical — don't fail the project thumbnail save if template sync fails
      }
    }

    return reply.send({ ok: true });
  });

  // GET /:id/thumbnail — serve the thumbnail
  app.get<{ Params: { id: string } }>('/:id/thumbnail', async (request, reply) => {
    const userId = request.userId!;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!project?.thumbnailPath || !existsSync(project.thumbnailPath)) {
      return reply.status(404).send({ error: 'Thumbnail not found' });
    }

    const stream = createReadStream(project.thumbnailPath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', 'image/jpeg')
      .header('Cache-Control', 'private, max-age=60')
      .send(stream);
  });

  // POST /:id/preview-clip — save a muted MP4 hover-preview clip for a demo project.
  // Admin-only: this asset only ever backs the public demo catalog's hover preview.
  app.post<{ Params: { id: string } }>('/:id/preview-clip', async (request, reply) => {
    if (request.userRole !== 'admin') {
      return reply.status(403).send({ error: 'Admin only' });
    }
    const userId = request.userId!;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!project) return reply.status(404).send({ error: 'Project not found' });

    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const dir = projectUploadsDir(userId, request.params.id);
    mkdirSync(dir, { recursive: true });

    const previewClipPath = join(dir, 'preview.mp4');
    const tempPreviewClipPath = join(dir, `preview-upload-${nanoid()}.mp4`);
    const oldPreviewClipSize = getFileSizeBytes(project.previewClipPath);
    try {
      await pipeline(data.file, createWriteStream(tempPreviewClipPath));
    } catch {
      try { rmSync(tempPreviewClipPath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: `Preview clip exceeds ${Math.floor(MAX_PREVIEW_CLIP_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
    }

    const newPreviewClipSize = getFileSizeBytes(tempPreviewClipPath);
    if (newPreviewClipSize > MAX_PREVIEW_CLIP_FILE_SIZE_BYTES) {
      try { rmSync(tempPreviewClipPath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: `Preview clip exceeds ${Math.floor(MAX_PREVIEW_CLIP_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
    }
    const storageDelta = newPreviewClipSize - oldPreviewClipSize;
    if (storageDelta > 0) {
      const quota = checkStorageQuota(userId, storageDelta);
      if (!quota.ok) {
        try { rmSync(tempPreviewClipPath, { force: true }); } catch { /* ignore */ }
        return sendStorageQuotaExceeded(reply, quota);
      }
    }

    try {
      if (existsSync(previewClipPath)) {
        rmSync(previewClipPath, { force: true });
      }
      renameSync(tempPreviewClipPath, previewClipPath);
    } catch {
      try { rmSync(tempPreviewClipPath, { force: true }); } catch { /* ignore */ }
      return reply.status(500).send({ error: 'Failed to store preview clip file' });
    }

    db.update(projects)
      .set({ previewClipPath, updatedAt: Date.now() })
      .where(eq(projects.id, request.params.id))
      .run();
    if (storageDelta !== 0) {
      applyStorageDelta(userId, { projectMediaBytes: storageDelta });
    }

    return reply.send({ ok: true });
  });

  // GET /:id/preview-clip — serve the hover-preview clip (owner-only; the public
  // hover preview on the demo catalog is served through /api/demo-projects instead)
  app.get<{ Params: { id: string } }>('/:id/preview-clip', async (request, reply) => {
    const userId = request.userId!;
    const project = db
      .select()
      .from(projects)
      .where(and(eq(projects.id, request.params.id), eq(projects.userId, userId)))
      .get();

    if (!project?.previewClipPath || !existsSync(project.previewClipPath)) {
      return reply.status(404).send({ error: 'Preview clip not found' });
    }

    const stream = createReadStream(project.previewClipPath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', 'video/mp4')
      .header('Cache-Control', 'private, max-age=60')
      .send(stream);
  });
}

function safeParseJson(value: string | null | undefined): unknown {
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function projectUploadsDir(userId: string, projectId: string): string {
  return join(config.uploadsDir, userId, projectId);
}

function projectImagesDir(userId: string, projectId: string): string {
  return join(projectUploadsDir(userId, projectId), 'images');
}

function estimateProjectMediaBytes(
  userId: string,
  projectId: string,
  audioAssetId: string | null,
  thumbnailPath: string | null,
  previewClipPath: string | null = null,
): number {
  let total = 0;
  if (audioAssetId) {
    const asset = db.select().from(userAudioAssets).where(eq(userAudioAssets.id, audioAssetId)).get();
    total += getFileSizeBytes(asset?.filePath);
  }
  total += getFileSizeBytes(thumbnailPath);
  total += getFileSizeBytes(previewClipPath);
  const imagesDir = projectImagesDir(userId, projectId);
  if (existsSync(imagesDir)) {
    for (const file of readdirSync(imagesDir)) {
      total += getFileSizeBytes(join(imagesDir, file));
    }
  }
  return total;
}

function sendStorageQuotaExceeded(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, quota: {
  maxStorageBytesPerUser: number;
  usedBytes: number;
  requestedBytes: number;
  availableBytes: number;
}) {
  return reply.status(429).send({
    error: 'Storage limit exceeded. Remove some media files.',
    errorCode: 'STORAGE_QUOTA_EXCEEDED',
    maxStorageBytesPerUser: quota.maxStorageBytesPerUser,
    usedBytes: quota.usedBytes,
    requestedBytes: quota.requestedBytes,
    availableBytes: quota.availableBytes,
  });
}

function collectProjectImageFiles(settings: unknown, projectId: string): Set<string> {
  const out = new Set<string>();
  if (!settings || typeof settings !== 'object') return out;
  const layers = (settings as { layers?: unknown }).layers;
  if (!Array.isArray(layers)) return out;
  const prefix = `/api/projects/${projectId}/images/`;

  const addIfReferenced = (url: unknown) => {
    if (typeof url !== 'string' || !url) return;
    const idx = url.indexOf(prefix);
    if (idx < 0) return;
    const file = basename(url.slice(idx + prefix.length));
    if (file) out.add(file);
  };

  for (const layer of layers) {
    if (!layer || typeof layer !== 'object') continue;
    const l = layer as {
      layerType?: unknown;
      modules?: { type?: unknown }[];
      imageDataUrl?: unknown;
      imageParams?: { imageDataUrl?: unknown };
      effectParams?: Record<string, unknown>;
    };
    // `layerType` moved into `modules[0].type` (module-chain migration phase 7) — read both so
    // projects saved by an older/newer client build are never mistaken for having no images.
    const generatorType = l.modules?.[0]?.type ?? l.layerType;
    if (generatorType === 'image') {
      // `imageDataUrl` moved into `imageParams` on the frontend (module-chain migration) — read
      // both so projects saved by an older/newer client build are never mistaken for having none.
      addIfReferenced(l.imageParams?.imageDataUrl);
      addIfReferenced(l.imageDataUrl);
    }
    // AI-effect `type: "image"` params (SchemaParamsPanel.tsx on the frontend) live on
    // effectParams under whatever key the generated effect's own schema declared — rather than
    // reading that schema here too, just check every string value: anything that isn't one of
    // this project's own upload URLs is harmlessly ignored by addIfReferenced. Without this, an
    // aicustom layer's uploaded image was invisible to this scan and got deleted on the very next
    // save — this function runs on every save, not just admin-triggered orphan cleanup.
    if (l.effectParams && typeof l.effectParams === 'object') {
      for (const value of Object.values(l.effectParams)) addIfReferenced(value);
    }
  }
  return out;
}

function contentTypeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.webp': return 'image/webp';
    case '.gif': return 'image/gif';
    case '.svg': return 'image/svg+xml';
    default: return 'application/octet-stream';
  }
}

function normalizePageLimit(raw: string | undefined, fallback: number, max: number): number {
  const parsed = Number.parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(parsed, max);
}

function parseCursor(raw: string | undefined): { ts: number; id: string } | null {
  if (!raw) return null;
  const separator = raw.indexOf(':');
  if (separator <= 0) return null;
  const ts = Number.parseInt(raw.slice(0, separator), 10);
  const id = raw.slice(separator + 1);
  if (!Number.isFinite(ts) || !id) return null;
  return { ts, id };
}

function encodeCursor(ts: number | null, id: string | null): string | null {
  if (!ts || !id) return null;
  return `${ts}:${id}`;
}

function buildCopiedProjectName(name: string): string {
  const base = (name || 'Untitled').trim() || 'Untitled';
  const suffix = ' (copy)';
  const maxLen = 255;
  if (base.length + suffix.length <= maxLen) {
    return `${base}${suffix}`;
  }
  return `${base.slice(0, Math.max(0, maxLen - suffix.length)).trimEnd()}${suffix}`;
}

function mapProjectFilePath(userId: string, sourceProjectId: string, targetProjectId: string, sourcePath: string): string {
  const sourceRoot = projectUploadsDir(userId, sourceProjectId);
  const targetRoot = projectUploadsDir(userId, targetProjectId);
  if (sourcePath.startsWith(sourceRoot)) {
    return join(targetRoot, sourcePath.slice(sourceRoot.length).replace(/^[/\\]+/, ''));
  }
  return sourcePath;
}

function rewriteProjectImageUrls(value: unknown, sourceProjectId: string, targetProjectId: string): unknown {
  const from = `/api/projects/${sourceProjectId}/images/`;
  const to = `/api/projects/${targetProjectId}/images/`;

  const visit = (node: unknown): unknown => {
    if (typeof node === 'string') {
      return node.includes(from) ? node.split(from).join(to) : node;
    }
    if (Array.isArray(node)) {
      return node.map(visit);
    }
    if (node && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) out[k] = visit(v);
      return out;
    }
    return node;
  };

  return visit(value);
}

function copyDirectoryRecursive(sourceDir: string, targetDir: string): void {
  mkdirSync(targetDir, { recursive: true });
  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    const sourcePath = join(sourceDir, entry.name);
    const targetPath = join(targetDir, entry.name);
    if (entry.isDirectory()) {
      copyDirectoryRecursive(sourcePath, targetPath);
    } else if (entry.isFile()) {
      copyFileSync(sourcePath, targetPath);
    }
  }
}

