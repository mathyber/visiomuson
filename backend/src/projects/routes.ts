import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { eq, and } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { mkdirSync, unlinkSync, existsSync } from 'fs';
import { join, extname } from 'path';
import { pipeline } from 'stream/promises';
import { createWriteStream } from 'fs';
import { db } from '../db/client.js';
import { projects } from '../db/schema.js';
import { authenticate } from '../auth/middleware.js';
import { config } from '../config.js';

interface ProjectBody {
  name?: string;
  settings?: Record<string, unknown>;
}

export default async function projectRoutes(app: FastifyInstance): Promise<void> {
  await app.register(multipart, { limits: { fileSize: 500 * 1024 * 1024 } });

  // All routes require auth
  app.addHook('preHandler', authenticate);

  // GET / — list user's projects
  app.get('/', async (request, reply) => {
    const userId = request.userId!;
    const rows = db
      .select()
      .from(projects)
      .where(eq(projects.userId, userId))
      .all();

    const result = rows.map((p) => ({
      id: p.id,
      name: p.name,
      audioFileName: p.audioFileName,
      settings: safeParseJson(p.settings),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }));

    return reply.send(result);
  });

  // POST / — create project
  app.post<{ Body: ProjectBody }>('/', async (request, reply) => {
    const userId = request.userId!;
    const { name = 'Untitled', settings = {} } = request.body ?? {};

    const id = nanoid();
    const now = Date.now();

    db.insert(projects)
      .values({
        id,
        userId,
        name: String(name),
        settings: JSON.stringify(settings),
        createdAt: now,
        updatedAt: now,
      })
      .run();

    const project = db.select().from(projects).where(eq(projects.id, id)).get()!;

    return reply.status(201).send({
      id: project.id,
      name: project.name,
      audioFileName: project.audioFileName,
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

    return reply.send({
      id: project.id,
      name: project.name,
      audioFileName: project.audioFileName,
      settings: safeParseJson(project.settings),
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
    });
  });

  // PUT /:id — update project
  app.put<{ Params: { id: string }; Body: ProjectBody }>('/:id', async (request, reply) => {
    const userId = request.userId!;
    const { name, settings } = request.body ?? {};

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

    db.update(projects)
      .set(patch)
      .where(eq(projects.id, request.params.id))
      .run();

    const updated = db.select().from(projects).where(eq(projects.id, request.params.id)).get()!;

    return reply.send({
      id: updated.id,
      name: updated.name,
      audioFileName: updated.audioFileName,
      settings: safeParseJson(updated.settings),
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    });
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

    // Delete audio file if it exists
    if (project.audioPath && existsSync(project.audioPath)) {
      try {
        unlinkSync(project.audioPath);
      } catch {
        // Non-fatal — continue deletion
      }
    }

    db.delete(projects).where(eq(projects.id, request.params.id)).run();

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

    const ext = extname(data.filename) || '.bin';
    const dir = join(config.uploadsDir, userId, request.params.id);
    mkdirSync(dir, { recursive: true });

    const audioFileName = `audio${ext}`;
    const audioPath = join(dir, audioFileName);

    // Delete old audio file if present
    if (project.audioPath && existsSync(project.audioPath)) {
      try {
        unlinkSync(project.audioPath);
      } catch {
        // Non-fatal
      }
    }

    await pipeline(data.file, createWriteStream(audioPath));

    db.update(projects)
      .set({
        audioFileName: data.filename,
        audioPath,
        updatedAt: Date.now(),
      })
      .where(eq(projects.id, request.params.id))
      .run();

    return reply.send({ ok: true, audioFileName: data.filename });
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
