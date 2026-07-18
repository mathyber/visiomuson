import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { eq, desc } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'fs';
import { join } from 'path';
import { pipeline } from 'stream/promises';
import { db } from '../db/client.js';
import { layerTemplates, projects } from '../db/schema.js';
import { authenticate, optionalAuth, requireAdmin, requireVerifiedEmail } from '../auth/middleware.js';
import { config } from '../config.js';
import { migrateLayer } from '../db/layerMigrations.js';

interface CreateFromProjectBody {
  name?: string;
}

/** Hover-preview clips are short (~4s), low-bitrate, muted MP4s — generous cap for safety. */
const MAX_PREVIEW_CLIP_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export default async function layerTemplateRoutes(app: FastifyInstance): Promise<void> {
  await app.register(multipart, { limits: { fileSize: MAX_PREVIEW_CLIP_FILE_SIZE_BYTES } });

  app.get('/', { preHandler: optionalAuth }, async (request, reply) => {
    const rows = db
      .select()
      .from(layerTemplates)
      .orderBy(desc(layerTemplates.updatedAt), desc(layerTemplates.id))
      .all();

    return reply.send({
      items: rows.map((row) => toSummary(row, request.userRole === 'admin')),
      nextCursor: null,
    });
  });

  app.get<{ Params: { id: string } }>('/:id', { preHandler: optionalAuth }, async (request, reply) => {
    const template = db
      .select()
      .from(layerTemplates)
      .where(eq(layerTemplates.id, request.params.id))
      .get();

    if (!template) {
      return reply.status(404).send({ error: 'Layer template not found' });
    }

    // Lazily self-heal old-format `Layer` data on read, same as `GET /:id` in
    // `../projects/routes.ts` — templates are a frozen snapshot at creation time, so without this
    // a template created before a schema migration shipped would stay on the old shape forever
    // (unlike a regular project, which self-heals every time it's opened in the editor) and come
    // out broken (`modules[]`-less layers falling back to the 'effect' generator, no `processors[]`)
    // whenever applied elsewhere, even though its own source project renders fine.
    let changed = false;
    const migratedLayers = safeParseLayers(template.layers).map((layer) => {
      const result = migrateLayer(layer);
      if (result.changed) changed = true;
      return result.layer;
    });
    if (changed) {
      db.update(layerTemplates)
        .set({ layers: JSON.stringify(migratedLayers) })
        .where(eq(layerTemplates.id, template.id))
        .run();
    }

    return reply.send({
      ...toSummary(template, request.userRole === 'admin'),
      layers: migratedLayers,
    });
  });

  app.post<{ Params: { projectId: string }; Body: CreateFromProjectBody }>(
    '/from-project/:projectId',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const userId = request.userId!;
      const project = db
        .select()
        .from(projects)
        .where(eq(projects.id, request.params.projectId))
        .get();

      if (!project || project.userId !== userId) {
        return reply.status(404).send({ error: 'Project not found' });
      }

      const settings = safeParseJson(project.settings);
      const layers = sanitizeLayers((settings as { layers?: unknown }).layers);
      const id = nanoid();
      const now = Date.now();
      const name = normalizeName(request.body?.name ?? project.name);
      const thumbnailPath = copyProjectThumbnail(project.thumbnailPath, id);

      db.insert(layerTemplates)
        .values({
          id,
          name,
          sourceProjectId: project.id,
          createdByUserId: userId,
          layers: JSON.stringify(layers),
          thumbnailPath,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const created = db
        .select()
        .from(layerTemplates)
        .where(eq(layerTemplates.id, id))
        .get()!;

      return reply.status(201).send({
        ...toSummary(created),
        layers,
      });
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select()
        .from(layerTemplates)
        .where(eq(layerTemplates.id, request.params.id))
        .get();

      if (!existing) {
        return reply.status(404).send({ error: 'Layer template not found' });
      }

      const dir = layerTemplateDir(existing.id);
      if (existsSync(dir)) {
        try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
      }
      db.delete(layerTemplates).where(eq(layerTemplates.id, existing.id)).run();
      return reply.send({ ok: true });
    },
  );

  app.get<{ Params: { id: string } }>('/:id/thumbnail', async (request, reply) => {
    const template = db
      .select()
      .from(layerTemplates)
      .where(eq(layerTemplates.id, request.params.id))
      .get();

    if (!template?.thumbnailPath || !existsSync(template.thumbnailPath)) {
      return reply.status(404).send({ error: 'Thumbnail not found' });
    }

    const stream = createReadStream(template.thumbnailPath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', 'image/jpeg')
      .header('Cache-Control', 'private, max-age=60')
      .send(stream);
  });

  // POST /:id/preview-clip — save a muted MP4 hover-preview clip for the composition picker
  app.post<{ Params: { id: string } }>(
    '/:id/preview-clip',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const template = db
        .select()
        .from(layerTemplates)
        .where(eq(layerTemplates.id, request.params.id))
        .get();

      if (!template) return reply.status(404).send({ error: 'Layer template not found' });

      const data = await request.file();
      if (!data) return reply.status(400).send({ error: 'No file uploaded' });

      const dir = layerTemplateDir(template.id);
      mkdirSync(dir, { recursive: true });

      const previewClipPath = join(dir, 'preview.mp4');
      const tempPreviewClipPath = join(dir, `preview-upload-${nanoid()}.mp4`);
      try {
        await pipeline(data.file, createWriteStream(tempPreviewClipPath));
      } catch {
        try { rmSync(tempPreviewClipPath, { force: true }); } catch { /* ignore */ }
        return reply.status(400).send({ error: `Preview clip exceeds ${Math.floor(MAX_PREVIEW_CLIP_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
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

      db.update(layerTemplates)
        .set({ previewClipPath, updatedAt: Date.now() })
        .where(eq(layerTemplates.id, template.id))
        .run();

      return reply.send({ ok: true });
    },
  );

  app.get<{ Params: { id: string } }>('/:id/preview-clip', async (request, reply) => {
    const template = db
      .select()
      .from(layerTemplates)
      .where(eq(layerTemplates.id, request.params.id))
      .get();

    if (!template?.previewClipPath || !existsSync(template.previewClipPath)) {
      return reply.status(404).send({ error: 'Preview clip not found' });
    }

    const stream = createReadStream(template.previewClipPath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', 'video/mp4')
      .header('Cache-Control', 'public, max-age=600')
      .send(stream);
  });
}

type LayerTemplateRow = typeof layerTemplates.$inferSelect;

function toSummary(row: LayerTemplateRow, includeAdminFields = false) {
  const summary: {
    id: string;
    name: string;
    thumbnailUrl?: string;
    previewClipUrl?: string;
    createdAt: number;
    updatedAt: number;
    sourceProjectId?: string | null;
  } = {
    id: row.id,
    name: row.name,
    thumbnailUrl: row.thumbnailPath ? `/api/layer-templates/${row.id}/thumbnail` : undefined,
    previewClipUrl: row.previewClipPath ? `/api/layer-templates/${row.id}/preview-clip` : undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
  if (includeAdminFields) {
    summary.sourceProjectId = row.sourceProjectId;
  }
  return summary;
}

function safeParseJson(value: string | null | undefined): unknown {
  if (!value) return {};
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
}

function safeParseLayers(value: string): unknown[] {
  const parsed = safeParseJson(value);
  return Array.isArray(parsed) ? parsed : [];
}

function sanitizeLayers(value: unknown): unknown[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((layer) => layer && typeof layer === 'object')
    .map((layer) => {
      const { startTime: _startTime, endTime: _endTime, ...rest } = layer as Record<string, unknown>;
      return rest;
    });
}

function normalizeName(value: unknown): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return (trimmed || 'Untitled').slice(0, 255);
}

function layerTemplateDir(id: string): string {
  return join(config.uploadsDir, 'layer-templates', id);
}

function copyProjectThumbnail(sourcePath: string | null, templateId: string): string | null {
  if (!sourcePath || !existsSync(sourcePath)) return null;
  const dir = layerTemplateDir(templateId);
  mkdirSync(dir, { recursive: true });
  const targetPath = join(dir, 'thumbnail.jpg');
  copyFileSync(sourcePath, targetPath);
  return targetPath;
}
