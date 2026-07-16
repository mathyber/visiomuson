import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { existsSync, createReadStream } from 'fs';
import { basename, extname, join } from 'path';
import { db } from '../db/client.js';
import { projects, users } from '../db/schema.js';
import { config } from '../config.js';
import { resolveProjectAudioDiskPath } from '../projects/projectAudio.js';

interface DemoProjectSettings {
  layers?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export default async function demoProjectRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async (_request, reply) => {
    const rows = db
      .select({
        id: projects.id,
        name: projects.name,
        audioFileName: projects.audioFileName,
        thumbnailPath: projects.thumbnailPath,
        previewClipPath: projects.previewClipPath,
        settings: projects.settings,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
      })
      .from(projects)
      .innerJoin(users, eq(users.id, projects.userId))
      .where(and(eq(projects.isDemoProject, true), eq(users.role, 'admin')))
      .orderBy(sql`${projects.demoOrder} IS NULL`, asc(projects.demoOrder), desc(projects.updatedAt))
      .all();

    return reply.send({
      items: rows.map((row) => {
        const settings = safeParseJson(row.settings);
        return {
          id: row.id,
          name: row.name,
          audioFileName: row.audioFileName,
          thumbnailUrl: row.thumbnailPath ? `/api/demo-projects/${row.id}/thumbnail` : undefined,
          previewClipUrl: row.previewClipPath ? `/api/demo-projects/${row.id}/preview-clip` : undefined,
          aspectRatio: typeof settings.aspectRatio === 'string' ? settings.aspectRatio : '16:9',
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        };
      }),
      nextCursor: null,
    });
  });

  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const project = findDemoProject(request.params.id);
    if (!project) return reply.status(404).send({ error: 'Project not found' });

    const settings = rewriteDemoImageUrls(safeParseJson(project.settings), project.id);
    return reply.send({
      id: project.id,
      name: project.name,
      audioFileName: project.audioFileName,
      audioUrl: project.audioAssetId ? `/api/demo-projects/${project.id}/audio` : undefined,
      thumbnailUrl: project.thumbnailPath ? `/api/demo-projects/${project.id}/thumbnail` : undefined,
      previewClipUrl: project.previewClipPath ? `/api/demo-projects/${project.id}/preview-clip` : undefined,
      settings,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    });
  });

  app.get<{ Params: { id: string } }>('/:id/audio', async (request, reply) => {
    const project = findDemoProject(request.params.id);
    if (!project) return reply.status(404).send({ error: 'Project not found' });
    const diskPath = resolveProjectAudioDiskPath({ audioAssetId: project.audioAssetId });
    if (!diskPath || !existsSync(diskPath)) return reply.status(404).send({ error: 'Audio not found' });

    const stream = createReadStream(diskPath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', audioContentTypeForExt(extname(diskPath)))
      .header('Cache-Control', 'public, max-age=600')
      .send(stream);
  });

  app.get<{ Params: { id: string; imageId: string } }>('/:id/images/:imageId', async (request, reply) => {
    const project = findDemoProject(request.params.id);
    if (!project) return reply.status(404).send({ error: 'Project not found' });

    const safeName = basename(request.params.imageId);
    const imagePath = join(config.uploadsDir, project.userId, project.id, 'images', safeName);
    if (!existsSync(imagePath)) return reply.status(404).send({ error: 'Image not found' });

    const stream = createReadStream(imagePath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', contentTypeForExt(extname(safeName)))
      .header('Cache-Control', 'public, max-age=600')
      .send(stream);
  });

  app.get<{ Params: { id: string } }>('/:id/thumbnail', async (request, reply) => {
    const project = findDemoProject(request.params.id);
    if (!project || !project.thumbnailPath || !existsSync(project.thumbnailPath)) {
      return reply.status(404).send({ error: 'Thumbnail not found' });
    }

    const stream = createReadStream(project.thumbnailPath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', 'image/jpeg')
      .header('Cache-Control', 'public, max-age=600')
      .send(stream);
  });

  app.get<{ Params: { id: string } }>('/:id/preview-clip', async (request, reply) => {
    const project = findDemoProject(request.params.id);
    if (!project || !project.previewClipPath || !existsSync(project.previewClipPath)) {
      return reply.status(404).send({ error: 'Preview clip not found' });
    }

    const stream = createReadStream(project.previewClipPath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', 'video/mp4')
      .header('Cache-Control', 'public, max-age=600')
      .send(stream);
  });
}

function findDemoProject(id: string) {
  return db
    .select({
      id: projects.id,
      userId: projects.userId,
      name: projects.name,
      audioFileName: projects.audioFileName,
      audioAssetId: projects.audioAssetId,
      thumbnailPath: projects.thumbnailPath,
      previewClipPath: projects.previewClipPath,
      settings: projects.settings,
      createdAt: projects.createdAt,
      updatedAt: projects.updatedAt,
    })
    .from(projects)
    .innerJoin(users, eq(users.id, projects.userId))
    .where(and(eq(projects.id, id), eq(projects.isDemoProject, true), eq(users.role, 'admin')))
    .get();
}

function safeParseJson(value: string | null | undefined): DemoProjectSettings {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed as DemoProjectSettings : {};
  } catch {
    return {};
  }
}

function rewriteDemoImageUrls(settings: DemoProjectSettings, projectId: string): DemoProjectSettings {
  if (!Array.isArray(settings.layers)) return settings;
  const sourcePrefix = `/api/projects/${projectId}/images/`;
  const targetPrefix = `/api/demo-projects/${projectId}/images/`;

  return {
    ...settings,
    layers: settings.layers.map((layer) => {
      if (!layer || typeof layer !== 'object') return layer;
      // `imageDataUrl` moved into `imageParams` on the frontend (module-chain migration) — check
      // both so old- and new-format layers both get their image URL rewritten on demo-promotion.
      const l = layer as { imageDataUrl?: unknown; imageParams?: Record<string, unknown> };
      const currentTop = typeof l.imageDataUrl === 'string' ? l.imageDataUrl : '';
      const currentNested = typeof l.imageParams?.imageDataUrl === 'string' ? l.imageParams.imageDataUrl as string : '';
      let next = layer;
      if (currentTop && currentTop.includes(sourcePrefix)) {
        next = { ...next, imageDataUrl: currentTop.replace(sourcePrefix, targetPrefix) };
      }
      if (currentNested && currentNested.includes(sourcePrefix)) {
        next = { ...next, imageParams: { ...l.imageParams, imageDataUrl: currentNested.replace(sourcePrefix, targetPrefix) } };
      }
      return next;
    }),
  };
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

function audioContentTypeForExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.mp3': return 'audio/mpeg';
    case '.wav': return 'audio/wav';
    case '.flac': return 'audio/flac';
    case '.ogg': return 'audio/ogg';
    case '.aac': return 'audio/aac';
    case '.m4a':
    case '.mp4': return 'audio/mp4';
    default: return 'application/octet-stream';
  }
}
