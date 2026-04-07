import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { existsSync, mkdirSync, readFileSync, rmSync, readdirSync } from 'fs';
import { join, extname } from 'path';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { renderJobs, projects } from '../db/schema.js';
import { eq, and, lt, isNotNull, desc, sql } from 'drizzle-orm';
import { authenticate } from '../auth/middleware.js';
import { queue } from './queue.js';
import type { RenderSettings } from './worker.js';
import { runRenderJobOutOfProcess } from './childProcess.js';
import type { Transform, Layer } from './types.js';
import { effectNames, type EffectName } from '@shared/effects/registry.js';
import { config } from '../config.js';

const DEFAULT_TRANSFORM: Transform = {
  rotation: 0,
  mirrorX: false,
  mirrorY: false,
  offsetX: 0,
  offsetY: 0,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
};

const DEFAULT_LAYER: Layer = {
  id: 'default',
  effect: 'spectrum',
  palette: 'neon',
  opacity: 1,
  blendMode: 'source-over',
  transform: { ...DEFAULT_TRANSFORM },
};

type DbRenderStatus = 'queued' | 'processing' | 'done' | 'error' | 'cancelled';

const progressPersistTs = new Map<string, number>();

function isTerminalStatus(status: unknown): status is DbRenderStatus {
  return status === 'done' || status === 'error' || status === 'cancelled';
}

function normalizeEffect(raw: unknown): EffectName {
  const v = typeof raw === 'string' ? raw : 'spectrum';
  return (effectNames as string[]).includes(v) ? (v as EffectName) : 'spectrum';
}

function parseSettings(raw: unknown): RenderSettings {
  if (!raw || typeof raw !== 'object') {
    throw new Error('settings must be a JSON object');
  }

  const s = raw as Record<string, unknown>;

  const width = typeof s.width === 'number' ? s.width : 1280;
  const height = typeof s.height === 'number' ? s.height : 720;
  const fps = typeof s.fps === 'number' ? s.fps : 30;
  const sensitivity = typeof s.sensitivity === 'number' ? s.sensitivity : 1.0;
  const smoothing = typeof s.smoothing === 'number' ? s.smoothing : 0.8;
  const videoBitrate = typeof s.videoBitrate === 'number' ? s.videoBitrate : 4000000;
  const quality = typeof s.quality === 'string' ? s.quality : 'high';
  const backgroundColor = typeof s.backgroundColor === 'string' ? s.backgroundColor : '#0a0a0f';

  const normalizeTransform = (raw: unknown): Transform => {
    const r = raw && typeof raw === 'object' ? (raw as Partial<Transform>) : {};
    return {
      rotation: typeof r.rotation === 'number' ? r.rotation : DEFAULT_TRANSFORM.rotation,
      mirrorX: typeof r.mirrorX === 'boolean' ? r.mirrorX : DEFAULT_TRANSFORM.mirrorX,
      mirrorY: typeof r.mirrorY === 'boolean' ? r.mirrorY : DEFAULT_TRANSFORM.mirrorY,
      offsetX: typeof r.offsetX === 'number' ? r.offsetX : DEFAULT_TRANSFORM.offsetX,
      offsetY: typeof r.offsetY === 'number' ? r.offsetY : DEFAULT_TRANSFORM.offsetY,
      scale: typeof r.scale === 'number' ? r.scale : DEFAULT_TRANSFORM.scale,
      scaleX: typeof r.scaleX === 'number' ? r.scaleX : DEFAULT_TRANSFORM.scaleX,
      scaleY: typeof r.scaleY === 'number' ? r.scaleY : DEFAULT_TRANSFORM.scaleY,
    };
  };

  const transform = normalizeTransform(s.transform);

  let layers: Layer[];
  if (Array.isArray(s.layers) && s.layers.length > 0) {
    layers = (s.layers as Layer[]).map((l) => {
      const normCrop = (v: unknown) => typeof v === 'number' ? Math.max(0, Math.min(1, v)) : 0;
      const base = {
        id: String(l.id ?? 'layer'),
        opacity: typeof l.opacity === 'number' ? Math.max(0, Math.min(1, l.opacity)) : 1,
        blendMode: String(l.blendMode ?? 'source-over'),
        transform: normalizeTransform(l.transform),
        cropLeft: normCrop(l.cropLeft),
        cropRight: normCrop(l.cropRight),
        cropTop: normCrop(l.cropTop),
        cropBottom: normCrop(l.cropBottom),
        layerSensitivity: typeof l.layerSensitivity === 'number' ? Math.max(0.2, Math.min(3, l.layerSensitivity)) : undefined,
        layerSmoothing: typeof l.layerSmoothing === 'number' ? Math.max(0, Math.min(0.99, l.layerSmoothing)) : undefined,
        startTime: typeof l.startTime === 'number' ? l.startTime : null,
        endTime: typeof l.endTime === 'number' ? l.endTime : null,
      };
      if (l.layerType === 'image') {
        return {
          ...base,
          layerType: 'image' as const,
          imageDataUrl: typeof l.imageDataUrl === 'string' ? l.imageDataUrl : '',
          imageName: typeof l.imageName === 'string' ? l.imageName : undefined,
          fit: (['contain', 'cover', 'fill', 'none'] as const).includes(l.fit as 'contain')
            ? l.fit
            : 'contain' as const,
          pulse: typeof l.pulse === 'boolean' ? l.pulse : false,
          pulseIntensity: typeof l.pulseIntensity === 'number' ? l.pulseIntensity : 0.3,
        };
      }
      if (l.layerType === 'text') {
        return {
          ...base,
          layerType: 'text' as const,
          text: typeof l.text === 'string' ? l.text : '',
          fontFamily: typeof l.fontFamily === 'string' ? l.fontFamily : 'Arial',
          fontSize: typeof l.fontSize === 'number' ? l.fontSize : 64,
          fontWeight: (l.fontWeight === 'bold' ? 'bold' : 'normal') as 'normal' | 'bold',
          fontStyle: (l.fontStyle === 'italic' ? 'italic' : 'normal') as 'normal' | 'italic',
          textColor: typeof l.textColor === 'string' ? l.textColor : '#ffffff',
          textDecoration: (['none', 'underline', 'line-through'] as const).includes(l.textDecoration as 'none')
            ? l.textDecoration as 'none' | 'underline' | 'line-through'
            : 'none' as const,
          textStrokeEnabled: typeof l.textStrokeEnabled === 'boolean' ? l.textStrokeEnabled : false,
          textStrokeColor: typeof l.textStrokeColor === 'string' ? l.textStrokeColor : '#000000',
          textStrokeOpacity: typeof l.textStrokeOpacity === 'number' ? Math.max(0, Math.min(1, l.textStrokeOpacity)) : 1,
          textStrokeWidth: typeof l.textStrokeWidth === 'number' ? l.textStrokeWidth : 3,
          textAlign: (['left', 'center', 'right'] as const).includes(l.textAlign as 'left')
            ? l.textAlign as 'left' | 'center' | 'right'
            : 'center' as const,
          pulse: typeof l.pulse === 'boolean' ? l.pulse : false,
          pulseIntensity: typeof l.pulseIntensity === 'number' ? l.pulseIntensity : 0.3,
        };
      }
      return {
        ...base,
        effect: normalizeEffect(l.effect),
        palette: String(l.palette ?? 'neon'),
        customPalette: Array.isArray(l.customPalette)
          ? (l.customPalette as unknown[]).filter(c => typeof c === 'string') as string[]
          : undefined,
        effectParams: l.effectParams !== null && typeof l.effectParams === 'object' && !Array.isArray(l.effectParams)
          ? l.effectParams as Record<string, unknown>
          : undefined,
      };
    });
  } else {
    // Backwards compat: single effect/palette fields map to a single default layer
    layers = [{
      ...DEFAULT_LAYER,
      effect: normalizeEffect((s as { effect?: unknown }).effect),
      palette: String(s.palette ?? 'neon'),
    }];
  }

  const removeWatermark = typeof s.removeWatermark === 'boolean' ? s.removeWatermark : false;
  const timelineMode = typeof s.timelineMode === 'boolean' ? s.timelineMode : false;

  return { layers, transform, backgroundColor, sensitivity, smoothing, width, height, fps, videoBitrate, quality, removeWatermark, timelineMode };
}

async function resolveProjectImagePaths(settings: RenderSettings, userId: string | null): Promise<void> {
  for (const layer of settings.layers) {
    if (layer.layerType !== 'image' || !layer.imageDataUrl) continue;
    const resolved = await resolveProjectImagePath(layer.imageDataUrl, userId);
    layer.imageDataUrl = resolved;
  }
}

async function resolveProjectImagePath(url: string, userId: string | null): Promise<string> {
  const match = url.match(/^(?:https?:\/\/[^/]+)?\/api\/projects\/([^/]+)\/images\/([^/]+)$/);
  if (!match) return url;
  if (!userId) throw new Error('Authentication required for project images');
  const [, projectId, fileName] = match;
  const project = db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .get();
  if (!project) throw new Error('Project not found');
  const imagePath = join(config.uploadsDir, userId, projectId, 'images', fileName);
  if (!existsSync(imagePath)) throw new Error('Image not found');
  return imagePath;
}

function findInputAudioPath(jobId: string): string | null {
  const jobDir = join(config.outputsDir, jobId);
  if (!existsSync(jobDir)) return null;
  const fileName = readdirSync(jobDir).find(name => name.startsWith('input'));
  if (!fileName) return null;
  return join(jobDir, fileName);
}

function parseStoredSettings(raw: string): RenderSettings | null {
  try {
    const parsed = JSON.parse(raw);
    return parseSettings(parsed);
  } catch {
    return null;
  }
}

function queuePositionFromDb(jobId: string): number {
  const job = db.select().from(renderJobs).where(eq(renderJobs.id, jobId)).get();
  if (!job || job.status !== 'queued') return 0;
  const before = db
    .select({ count: sql<number>`count(*)` })
    .from(renderJobs)
    .where(and(eq(renderJobs.status, 'queued'), lt(renderJobs.createdAt, job.createdAt)))
    .get();
  return (before?.count ?? 0) + 1;
}

function persistQueuePatch(jobId: string, patch: Partial<{ status: DbRenderStatus; progress: number; error?: string; outputPath?: string }>): void {
  const now = Date.now();
  const status = patch.status;
  const isTerminal = isTerminalStatus(status);
  const shouldPersistProgress = typeof patch.progress === 'number' && (
    isTerminal || now - (progressPersistTs.get(jobId) ?? 0) >= 1000
  );

  if (!status && !shouldPersistProgress && patch.error === undefined && patch.outputPath === undefined) return;

  const dbPatch: Partial<{
    status: DbRenderStatus;
    progress: number;
    error: string | null;
    outputPath: string | null;
    completedAt: number | null;
  }> = {};

  if (status) dbPatch.status = status;
  if (shouldPersistProgress && typeof patch.progress === 'number') {
    dbPatch.progress = patch.progress;
    progressPersistTs.set(jobId, now);
  }
  if (patch.error !== undefined) dbPatch.error = patch.error ?? null;
  if (patch.outputPath !== undefined) dbPatch.outputPath = patch.outputPath ?? null;
  if (isTerminal) dbPatch.completedAt = now;

  if (Object.keys(dbPatch).length > 0) {
    db.update(renderJobs).set(dbPatch).where(eq(renderJobs.id, jobId)).run();
    if (isTerminal) progressPersistTs.delete(jobId);
  }
}

function submitPersistedJob(jobId: string, audioFilePath: string, settings: RenderSettings, outputPath: string): void {
  queue.add(jobId);
  queue.submit(jobId, (signal) => runRenderJobOutOfProcess(
    jobId,
    audioFilePath,
    settings,
    outputPath,
    signal,
    {
      onUpdate: (patch) => queue.update(jobId, patch),
    },
  ))
    .catch((err: unknown) => {
      const memJob = queue.get(jobId);
      if (memJob?.status === 'cancelled') {
        persistQueuePatch(jobId, { status: 'cancelled' });
      } else {
        persistQueuePatch(jobId, { status: 'error', error: String(err) });
      }
    });
}

function restoreJobsOnStartup(): void {
  db.update(renderJobs)
    .set({ status: 'queued' })
    .where(eq(renderJobs.status, 'processing'))
    .run();

  const restorable = db
    .select()
    .from(renderJobs)
    .where(eq(renderJobs.status, 'queued'))
    .orderBy(renderJobs.createdAt)
    .all();

  for (const job of restorable) {
    const settings = parseStoredSettings(job.settings);
    const audioFilePath = findInputAudioPath(job.id);
    const outputPath = join(config.outputsDir, job.id, 'output.mp4');

    if (!settings || !audioFilePath) {
      persistQueuePatch(job.id, { status: 'error', error: 'Failed to restore render job' });
      continue;
    }
    submitPersistedJob(job.id, audioFilePath, settings, outputPath);
  }
}

function startCleanupJob(): void {
  const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
  const run = () => {
    const cutoff = Date.now() - TTL_MS;
    const expired = db
      .select()
      .from(renderJobs)
      .where(
        and(
          isNotNull(renderJobs.completedAt),
          lt(renderJobs.completedAt, cutoff),
        ),
      )
      .all();

    for (const job of expired) {
      const jobDir = join(config.outputsDir, job.id);
      try { rmSync(jobDir, { recursive: true, force: true }); } catch { /* ignore */ }
      db.update(renderJobs)
        .set({ outputPath: null })
        .where(eq(renderJobs.id, job.id))
        .run();
    }
  };
  run(); // clean up leftovers on startup
  setInterval(run, 60 * 60 * 1000); // then every hour
}

export default async function renderRoutes(app: FastifyInstance): Promise<void> {
  queue.setUpdateHandler((id, patch) => {
    persistQueuePatch(id, {
      status: patch.status as DbRenderStatus | undefined,
      progress: patch.progress,
      error: patch.error,
      outputPath: patch.outputPath,
    });
  });
  restoreJobsOnStartup();

  await app.register(multipart, {
    limits: {
      fileSize: 500 * 1024 * 1024,  // 500MB for audio files
      fieldSize: 50 * 1024 * 1024,  // 50MB for settings JSON (covers 3×5MB images as base64)
    },
  });

  // POST / — create a render job
  app.post('/', { preHandler: [authenticate] }, async (request, reply) => {
    const jobId = nanoid();
    const jobOutputDir = join(config.outputsDir, jobId);
    mkdirSync(jobOutputDir, { recursive: true });

    // Parse multipart: audio file + settings JSON field
    const parts = request.parts();
    let audioFilePath: string | null = null;
    let rawSettings: unknown = null;

    for await (const part of parts) {
      if (part.type === 'file' && part.fieldname === 'audio') {
        const ext = extname(part.filename) || '.bin';
        audioFilePath = join(jobOutputDir, `input${ext}`);

        const { createWriteStream } = await import('fs');
        const { pipeline } = await import('stream/promises');
        await pipeline(part.file, createWriteStream(audioFilePath));
      } else if (part.type === 'field' && part.fieldname === 'settings') {
        try {
          rawSettings = JSON.parse(part.value as string);
        } catch {
          return reply.status(400).send({ error: 'settings must be valid JSON' });
        }
      }
    }

    if (!audioFilePath) {
      return reply.status(400).send({ error: 'audio file is required' });
    }

    let settings: RenderSettings;
    try {
      settings = parseSettings(rawSettings ?? {});
      await resolveProjectImagePaths(settings, request.userId ?? null);
    } catch (err) {
      return reply.status(400).send({ error: String(err) });
    }

    const outputPath = join(jobOutputDir, 'output.mp4');
    const now = Date.now();

    // Persist job to DB
    db.insert(renderJobs)
      .values({
        id: jobId,
        projectId: null,
        userId: request.userId,
        status: 'queued',
        progress: 0,
        settings: JSON.stringify(settings),
        createdAt: now,
      })
      .run();

    submitPersistedJob(jobId, audioFilePath, settings, outputPath);

    return reply.status(202).send({ jobId });
  });

  app.get(
    '/',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const userId = request.userId ?? '';
      if (!userId) return reply.status(401).send({ error: 'Unauthorized' });

      const jobs = db
        .select()
        .from(renderJobs)
        .where(eq(renderJobs.userId, userId))
        .orderBy(desc(renderJobs.createdAt))
        .limit(50)
        .all()
        .map((job) => ({
          id: job.id,
          status: job.status,
          progress: job.progress,
          error: job.error,
          createdAt: job.createdAt,
          completedAt: job.completedAt,
          hasOutput: !!job.outputPath && existsSync(job.outputPath),
        }));

      return reply.send(jobs);
    },
  );

  // GET /:jobId — get job status
  app.get<{ Params: { jobId: string } }>(
    '/:jobId',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { jobId } = request.params;

      const dbJob = db
        .select()
        .from(renderJobs)
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .get();

      if (!dbJob) {
        return reply.status(404).send({ error: 'Job not found' });
      }

      // Prefer in-memory state for live progress
      const memJob = queue.get(jobId);
      if (memJob) {
        const queuePosition = memJob.status === 'queued'
          ? (queue.queuePosition(jobId) || queuePositionFromDb(jobId))
          : undefined;
        return reply.send({
          status: memJob.status,
          progress: memJob.progress,
          error: memJob.error,
          ...(memJob.status === 'queued' && { queuePosition }),
        });
      }

      return reply.send({
        status: dbJob.status,
        progress: dbJob.progress,
        error: dbJob.error,
        ...(dbJob.status === 'queued' && { queuePosition: queuePositionFromDb(jobId) }),
      });
    },
  );

  // GET /:jobId/download — download rendered video
  app.get<{ Params: { jobId: string } }>(
    '/:jobId/download',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { jobId } = request.params;

      const dbJob = db
        .select()
        .from(renderJobs)
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .get();

      if (!dbJob) {
        return reply.status(404).send({ error: 'Job not found' });
      }

      // Check in-memory queue first
      const memJob = queue.get(jobId);

      const status = memJob?.status ?? dbJob?.status;
      const outputPath = memJob?.outputPath ?? dbJob?.outputPath;

      if (status !== 'done') {
        return reply.status(409).send({ error: `Job is not done (status: ${status})` });
      }

      if (!outputPath || !existsSync(outputPath)) {
        return reply.status(404).send({ error: 'Output file not found' });
      }

      const buffer = readFileSync(outputPath);
      return reply
        .header('Content-Type', 'video/mp4')
        .header('Content-Disposition', `attachment; filename="render-${jobId}.mp4"`)
        .header('Content-Length', buffer.length)
        .send(buffer);
    },
  );

  // DELETE /:jobId — cancel a queued or in-progress render job
  app.delete<{ Params: { jobId: string } }>(
    '/:jobId',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { jobId } = request.params;

      const dbJob = db
        .select()
        .from(renderJobs)
        .where(and(eq(renderJobs.id, jobId), eq(renderJobs.userId, request.userId ?? '')))
        .get();

      if (!dbJob) {
        return reply.status(404).send({ error: 'Job not found' });
      }

      const cancelled = queue.cancel(jobId);

      if (!cancelled) {
        const memJob = queue.get(jobId);
        const status = memJob?.status ?? dbJob.status;
        return reply.status(409).send({ error: `Cannot cancel job with status: ${status}` });
      }

      persistQueuePatch(jobId, { status: 'cancelled' });

      return reply.send({ ok: true });
    },
  );

  startCleanupJob();
}
