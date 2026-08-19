import type { FastifyInstance } from 'fastify';
import { eq, and, isNotNull, inArray } from 'drizzle-orm';
import { createReadStream, existsSync, rmSync } from 'fs';
import { extname } from 'path';
import { db } from '../db/client.js';
import { projects, userAudioAssets } from '../db/schema.js';
import { authenticate, requireVerifiedEmail } from '../auth/middleware.js';
import { audioContentTypeForExt } from '../uploads/audioValidation.js';
import { countProjectsUsingAsset } from '../projects/projectAudio.js';
import { recalculateUserStorageStats } from '../storage/stats.js';

export default async function audioAssetRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);
  app.addHook('preHandler', requireVerifiedEmail);

  // GET / — account audio assets referenced by at least one project
  app.get<{ Querystring: { omitProjectId?: string } }>('/', async (request, reply) => {
    const userId = request.userId!;

    const assetProjectRows = db
      .select({
        assetId: projects.audioAssetId,
        projectId: projects.id,
        projectName: projects.name,
      })
      .from(projects)
      .where(and(eq(projects.userId, userId), isNotNull(projects.audioAssetId)))
      .all();

    const byAsset = new Map<string, { projectIds: string[]; projectNames: string[] }>();
    for (const row of assetProjectRows) {
      const aid = row.assetId as string;
      if (!aid) continue;
      let g = byAsset.get(aid);
      if (!g) {
        g = { projectIds: [], projectNames: [] };
        byAsset.set(aid, g);
      }
      g.projectIds.push(row.projectId);
      g.projectNames.push(row.projectName);
    }

    const assetIds = [...byAsset.keys()];
    const assetRows =
      assetIds.length === 0
        ? []
        : db
          .select()
          .from(userAudioAssets)
          .where(and(eq(userAudioAssets.userId, userId), inArray(userAudioAssets.id, assetIds)))
          .all();

    const items: Array<{
      id: string;
      fileName: string;
      createdAt: number;
      linkedProjectIds: string[];
      linkedProjectNames: string[];
    }> = [];

    for (const a of assetRows) {
      const links = byAsset.get(a.id);
      if (!links) continue;
      items.push({
        id: a.id,
        fileName: a.fileName,
        createdAt: a.createdAt,
        linkedProjectIds: links.projectIds,
        linkedProjectNames: links.projectNames,
      });
    }

    items.sort((a, b) => b.createdAt - a.createdAt);

    const omitRaw = request.query?.omitProjectId?.trim();
    let out = items;
    if (omitRaw) {
      const owned = db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, omitRaw), eq(projects.userId, userId)))
        .get();
      if (owned) {
        out = items.filter((item) => !item.linkedProjectIds.includes(omitRaw));
      }
    }

    return reply.send({ items: out });
  });

  // GET /:id/stream — account audio file
  app.get<{ Params: { id: string } }>('/:id/stream', async (request, reply) => {
    const userId = request.userId!;
    const asset = db
      .select()
      .from(userAudioAssets)
      .where(and(eq(userAudioAssets.id, request.params.id), eq(userAudioAssets.userId, userId)))
      .get();

    if (!asset) {
      return reply.status(404).send({ error: 'Audio not found' });
    }

    if (countProjectsUsingAsset(request.params.id) === 0) {
      return reply.status(404).send({ error: 'Audio not found' });
    }

    if (!existsSync(asset.filePath)) {
      return reply.status(404).send({ error: 'Audio file missing' });
    }

    const ext = extname(asset.filePath);
    const stream = createReadStream(asset.filePath);
    stream.on('error', () => {});
    return reply
      .header('Content-Type', audioContentTypeForExt(ext))
      .header('Content-Disposition', buildSafeInlineContentDisposition(asset.fileName))
      .header('Cache-Control', 'private, max-age=3600')
      .send(stream);
  });

  // DELETE /:id — remove an account audio asset. Any of the user's projects referencing it are
  // just unlinked (audioAssetId/audioFileName/audioPath cleared) — the project itself is untouched.
  app.delete<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const userId = request.userId!;
    const asset = db
      .select()
      .from(userAudioAssets)
      .where(and(eq(userAudioAssets.id, request.params.id), eq(userAudioAssets.userId, userId)))
      .get();

    if (!asset) {
      return reply.status(404).send({ error: 'Audio not found' });
    }

    // Deliberately does NOT bump `updatedAt` — this is an automatic side effect of deleting the
    // audio from the library, not a project edit, and the projects list is sorted by updatedAt
    // desc: bumping it would jump untouched projects to the top just because they lost an asset.
    db.update(projects)
      .set({ audioAssetId: null, audioFileName: null, audioPath: null })
      .where(and(eq(projects.userId, userId), eq(projects.audioAssetId, asset.id)))
      .run();

    if (existsSync(asset.filePath)) {
      try {
        rmSync(asset.filePath, { force: true });
      } catch {
        /* ignore */
      }
    }
    db.delete(userAudioAssets).where(eq(userAudioAssets.id, asset.id)).run();

    recalculateUserStorageStats(userId);

    return reply.send({ ok: true });
  });
}

function buildSafeInlineContentDisposition(filename: string): string {
  const asciiFallback = filename
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/["\\]/g, '')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/\s+/g, ' ')
    .trim() || 'audio.bin';

  const encodedUtf8 = encodeURIComponent(filename);
  return `inline; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}
