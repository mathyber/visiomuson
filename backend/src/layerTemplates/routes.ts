import type { FastifyInstance } from 'fastify';
import { eq, desc } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { copyFileSync, createReadStream, existsSync, mkdirSync, rmSync } from 'fs';
import { join } from 'path';
import { db } from '../db/client.js';
import { layerTemplates, projects } from '../db/schema.js';
import { authenticate, optionalAuth, requireAdmin, requireVerifiedEmail } from '../auth/middleware.js';
import { config } from '../config.js';

interface CreateFromProjectBody {
  name?: string;
}

export default async function layerTemplateRoutes(app: FastifyInstance): Promise<void> {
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

    return reply.send({
      ...toSummary(template, request.userRole === 'admin'),
      layers: safeParseLayers(template.layers),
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
}

type LayerTemplateRow = typeof layerTemplates.$inferSelect;

function toSummary(row: LayerTemplateRow, includeAdminFields = false) {
  const summary: {
    id: string;
    name: string;
    thumbnailUrl?: string;
    createdAt: number;
    updatedAt: number;
    sourceProjectId?: string | null;
  } = {
    id: row.id,
    name: row.name,
    thumbnailUrl: row.thumbnailPath ? `/api/layer-templates/${row.id}/thumbnail` : undefined,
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
