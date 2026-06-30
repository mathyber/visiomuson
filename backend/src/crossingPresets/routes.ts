import type { FastifyInstance } from 'fastify';
import { eq, desc } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { crossingPresets } from '../db/schema.js';
import { authenticate, optionalAuth, requireAdmin, requireVerifiedEmail } from '../auth/middleware.js';

interface CreateBody {
  name?: string;
  config?: unknown;
}

interface RenameBody {
  name?: string;
}

type PresetRow = typeof crossingPresets.$inferSelect;

function toDto(row: PresetRow) {
  return {
    id: row.id,
    name: row.name,
    config: safeParseConfig(row.config),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function isValidDto(dto: ReturnType<typeof toDto>): dto is typeof dto & { config: Record<string, unknown> } {
  const c = dto.config;
  return c !== null && typeof c.freqMin === 'number' && typeof c.freqMax === 'number' && typeof c.threshold === 'number';
}

function safeParseConfig(value: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      // Legacy format: array — promote first element if it looks like a CrossingConfig
      const first = parsed[0];
      return first && typeof first === 'object' && !Array.isArray(first) ? first as Record<string, unknown> : null;
    }
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

function normalizeName(value: unknown): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return (trimmed || 'Untitled').slice(0, 255);
}

export default async function crossingPresetsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: optionalAuth }, async (_request, reply) => {
    const rows = db
      .select()
      .from(crossingPresets)
      .orderBy(desc(crossingPresets.updatedAt), desc(crossingPresets.id))
      .all();

    return reply.send({ items: rows.map(toDto).filter(isValidDto) });
  });

  app.post<{ Body: CreateBody }>(
    '/',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const name = normalizeName(request.body?.name);
      const rawConfig = request.body?.config;
      if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
        return reply.status(400).send({ error: 'config must be a CrossingConfig object' });
      }
      const config = rawConfig;

      const id = nanoid();
      const now = Date.now();

      db.insert(crossingPresets)
        .values({
          id,
          name,
          config: JSON.stringify(config),
          createdByUserId: request.userId ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const created = db
        .select()
        .from(crossingPresets)
        .where(eq(crossingPresets.id, id))
        .get()!;

      return reply.status(201).send(toDto(created));
    },
  );

  app.patch<{ Params: { id: string }; Body: RenameBody }>(
    '/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select()
        .from(crossingPresets)
        .where(eq(crossingPresets.id, request.params.id))
        .get();

      if (!existing) {
        return reply.status(404).send({ error: 'Preset not found' });
      }

      const name = normalizeName(request.body?.name ?? existing.name);

      db.update(crossingPresets)
        .set({ name, updatedAt: Date.now() })
        .where(eq(crossingPresets.id, existing.id))
        .run();

      const updated = db
        .select()
        .from(crossingPresets)
        .where(eq(crossingPresets.id, existing.id))
        .get()!;

      return reply.send(toDto(updated));
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db
        .select()
        .from(crossingPresets)
        .where(eq(crossingPresets.id, request.params.id))
        .get();

      if (!existing) {
        return reply.status(404).send({ error: 'Preset not found' });
      }

      db.delete(crossingPresets).where(eq(crossingPresets.id, existing.id)).run();
      return reply.send({ ok: true });
    },
  );
}
