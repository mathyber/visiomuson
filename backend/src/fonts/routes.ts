import type { FastifyInstance, FastifyReply } from 'fastify';
import multipart from '@fastify/multipart';
import { eq } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync } from 'fs';
import { open } from 'fs/promises';
import { pipeline } from 'stream/promises';
import { join } from 'path';
import { db } from '../db/client.js';
import { adminFonts, userFonts } from '../db/schema.js';
import { authenticate, optionalAuth, requireAdmin, requireVerifiedEmail } from '../auth/middleware.js';
import { config } from '../config.js';
import {
  MAX_FONT_FILE_SIZE_BYTES,
  contentTypeForFontExt,
  isValidAdminFontLicenseType,
  validateFontFileSignature,
  validateFontUploadMeta,
} from '../uploads/fontValidation.js';
import { checkStorageQuota, getFileSizeBytes, recalculateUserStorageStats } from '../storage/stats.js';
import { detectEmbeddedFontLicense } from './licenseDetect.js';

function userFontsDir(userId: string): string {
  return join(config.uploadsDir, userId, 'fonts');
}

function adminFontsDir(): string {
  return join(config.uploadsDir, 'admin-fonts');
}

function labelFromFileName(fileName: string, ext: string): string {
  const base = fileName.slice(0, Math.max(0, fileName.length - ext.length));
  return (base.trim() || 'Custom font').slice(0, 120);
}

async function readFileHeader(path: string, length = 12): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buf = Buffer.alloc(length);
    await handle.read(buf, 0, length, 0);
    return buf;
  } finally {
    await handle.close();
  }
}

function sendStorageQuotaExceeded(reply: FastifyReply, quota: {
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

export default async function fontRoutes(app: FastifyInstance): Promise<void> {
  await app.register(multipart, { limits: { fileSize: MAX_FONT_FILE_SIZE_BYTES } });

  // GET / — public admin-curated library + (if authenticated) the caller's own private fonts.
  // Never includes other users' private fonts, and admins get no visibility into user uploads here.
  app.get('/', { preHandler: optionalAuth }, async (request, reply) => {
    const library = db.select().from(adminFonts).all();
    const mine = request.userId
      ? db.select().from(userFonts).where(eq(userFonts.userId, request.userId)).all()
      : [];

    return reply.send({
      library: library.map((row) => ({
        id: row.id,
        family: row.family,
        label: row.label,
        licenseType: row.licenseType,
        detectedLicense: row.detectedLicense ?? undefined,
        detectedLicenseUrl: row.detectedLicenseUrl ?? undefined,
        fileUrl: `/api/fonts/${row.id}/file`,
      })),
      mine: mine.map((row) => ({
        id: row.id,
        family: row.family,
        label: row.label,
        fileUrl: `/api/fonts/${row.id}/file`,
      })),
    });
  });

  // GET /:id/file — admin fonts stream publicly; user fonts stream only to their owner.
  app.get<{ Params: { id: string } }>('/:id/file', { preHandler: optionalAuth }, async (request, reply) => {
    const { id } = request.params;

    const adminRow = db.select().from(adminFonts).where(eq(adminFonts.id, id)).get();
    if (adminRow) {
      if (!existsSync(adminRow.filePath)) return reply.status(404).send({ error: 'Font not found' });
      const ext = adminRow.fileName.slice(adminRow.fileName.lastIndexOf('.'));
      const stream = createReadStream(adminRow.filePath);
      stream.on('error', () => {});
      return reply
        .header('Content-Type', contentTypeForFontExt(ext))
        .header('Cache-Control', 'public, max-age=86400')
        .send(stream);
    }

    const userRow = db.select().from(userFonts).where(eq(userFonts.id, id)).get();
    if (userRow && userRow.userId === request.userId) {
      if (!existsSync(userRow.filePath)) return reply.status(404).send({ error: 'Font not found' });
      const ext = userRow.fileName.slice(userRow.fileName.lastIndexOf('.'));
      const stream = createReadStream(userRow.filePath);
      stream.on('error', () => {});
      return reply
        .header('Content-Type', contentTypeForFontExt(ext))
        .header('Cache-Control', 'private, max-age=3600')
        .send(stream);
    }

    return reply.status(404).send({ error: 'Font not found' });
  });

  // POST /mine — private, per-user font upload. Never surfaced to other users or to admins.
  app.post('/mine', { preHandler: [authenticate, requireVerifiedEmail] }, async (request, reply) => {
    const userId = request.userId!;
    const data = await request.file();
    if (!data) return reply.status(400).send({ error: 'No file uploaded' });

    const meta = validateFontUploadMeta({ filename: data.filename });
    if (!meta.ok) return reply.status(400).send({ error: meta.error });

    const id = nanoid();
    const dir = userFontsDir(userId);
    mkdirSync(dir, { recursive: true });
    const finalPath = join(dir, `${id}${meta.ext}`);
    const tempPath = join(dir, `upload-${nanoid()}${meta.ext}`);

    try {
      await pipeline(data.file, createWriteStream(tempPath));
    } catch {
      try { rmSync(tempPath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: 'Failed to read uploaded font' });
    }

    const size = getFileSizeBytes(tempPath);
    if (data.file.truncated || size > MAX_FONT_FILE_SIZE_BYTES) {
      try { rmSync(tempPath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: `Font file exceeds ${Math.floor(MAX_FONT_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
    }

    const header = await readFileHeader(tempPath);
    if (!validateFontFileSignature(header)) {
      try { rmSync(tempPath, { force: true }); } catch { /* ignore */ }
      return reply.status(400).send({ error: 'Invalid font file' });
    }

    const quota = checkStorageQuota(userId, size);
    if (!quota.ok) {
      try { rmSync(tempPath, { force: true }); } catch { /* ignore */ }
      return sendStorageQuotaExceeded(reply, quota);
    }

    renameSync(tempPath, finalPath);

    const family = `uf_${id}`;
    const label = labelFromFileName(data.filename, meta.ext);
    const now = Date.now();
    db.insert(userFonts)
      .values({ id, userId, family, label, filePath: finalPath, fileName: data.filename, byteSize: size, createdAt: now })
      .run();

    recalculateUserStorageStats(userId);

    return reply.status(201).send({ id, family, label, fileUrl: `/api/fonts/${id}/file` });
  });

  // DELETE /mine/:id — owner-only.
  app.delete<{ Params: { id: string } }>('/mine/:id', { preHandler: authenticate }, async (request, reply) => {
    const userId = request.userId!;
    const row = db.select().from(userFonts).where(eq(userFonts.id, request.params.id)).get();
    if (!row || row.userId !== userId) return reply.status(404).send({ error: 'Font not found' });

    if (existsSync(row.filePath)) {
      try { rmSync(row.filePath, { force: true }); } catch { /* ignore */ }
    }
    db.delete(userFonts).where(eq(userFonts.id, row.id)).run();
    recalculateUserStorageStats(userId);

    return reply.send({ ok: true });
  });

  // POST /admin?licenseType=ofl|apache2|ufl|cc0 — global library, admin-only, open-license white-list enforced.
  app.post<{ Querystring: { licenseType?: string } }>(
    '/admin',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const licenseType = request.query?.licenseType;
      if (!isValidAdminFontLicenseType(licenseType)) {
        return reply.status(400).send({ error: 'licenseType must be one of: ofl, apache2, ufl, cc0' });
      }

      const data = await request.file();
      if (!data) return reply.status(400).send({ error: 'No file uploaded' });

      const meta = validateFontUploadMeta({ filename: data.filename });
      if (!meta.ok) return reply.status(400).send({ error: meta.error });

      const id = nanoid();
      const dir = adminFontsDir();
      mkdirSync(dir, { recursive: true });
      const finalPath = join(dir, `${id}${meta.ext}`);
      const tempPath = join(dir, `upload-${nanoid()}${meta.ext}`);

      try {
        await pipeline(data.file, createWriteStream(tempPath));
      } catch {
        try { rmSync(tempPath, { force: true }); } catch { /* ignore */ }
        return reply.status(400).send({ error: 'Failed to read uploaded font' });
      }

      const size = getFileSizeBytes(tempPath);
      if (data.file.truncated || size > MAX_FONT_FILE_SIZE_BYTES) {
        try { rmSync(tempPath, { force: true }); } catch { /* ignore */ }
        return reply.status(400).send({ error: `Font file exceeds ${Math.floor(MAX_FONT_FILE_SIZE_BYTES / (1024 * 1024))}MB limit` });
      }

      const header = await readFileHeader(tempPath);
      if (!validateFontFileSignature(header)) {
        try { rmSync(tempPath, { force: true }); } catch { /* ignore */ }
        return reply.status(400).send({ error: 'Invalid font file' });
      }

      renameSync(tempPath, finalPath);

      const family = `af_${id}`;
      const label = labelFromFileName(data.filename, meta.ext);
      const now = Date.now();
      const { detectedLicense, detectedLicenseUrl } = detectEmbeddedFontLicense(finalPath);
      db.insert(adminFonts)
        .values({
          id,
          family,
          label,
          filePath: finalPath,
          fileName: data.filename,
          licenseType,
          detectedLicense,
          detectedLicenseUrl,
          uploadedByUserId: request.userId,
          createdAt: now,
        })
        .run();

      return reply.status(201).send({
        id,
        family,
        label,
        licenseType,
        detectedLicense,
        detectedLicenseUrl,
        fileUrl: `/api/fonts/${id}/file`,
      });
    },
  );

  // DELETE /admin/:id — admin-only.
  app.delete<{ Params: { id: string } }>(
    '/admin/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const row = db.select().from(adminFonts).where(eq(adminFonts.id, request.params.id)).get();
      if (!row) return reply.status(404).send({ error: 'Font not found' });

      if (existsSync(row.filePath)) {
        try { rmSync(row.filePath, { force: true }); } catch { /* ignore */ }
      }
      db.delete(adminFonts).where(eq(adminFonts.id, row.id)).run();

      return reply.send({ ok: true });
    },
  );
}
