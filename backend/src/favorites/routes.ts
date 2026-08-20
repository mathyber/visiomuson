import type { FastifyInstance } from 'fastify';
import { nanoid } from 'nanoid';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { favoriteEffects } from '../db/schema.js';
import { authenticate, requireVerifiedEmail } from '../auth/middleware.js';

const FAVORITE_KINDS = new Set(['effect', '3d', 'spectrum', 'saved', 'global']);
const MAX_REF_ID_LENGTH = 100;
// Abuse guard, not a UX limit — favoriting every built-in effect plus a generous personal AI
// library is nowhere near this size.
const MAX_FAVORITES_PER_USER = 300;

interface FavoriteBody {
  kind?: string;
  refId?: string;
}

type FavoriteRow = typeof favoriteEffects.$inferSelect;

function toDto(row: FavoriteRow) {
  return { kind: row.kind, refId: row.refId, createdAt: row.createdAt };
}

// Favoriting applies to built-in effects too, so this is gated by ordinary account
// verification only — not requireAiEffectsAccess, which would wrongly block starring a
// hand-written effect for a user without AI-effects access.
export default async function favoritesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [authenticate, requireVerifiedEmail] }, async (request, reply) => {
    const rows = db
      .select()
      .from(favoriteEffects)
      .where(eq(favoriteEffects.userId, request.userId!))
      .all();
    return reply.send({ items: rows.map(toDto) });
  });

  app.post<{ Body: FavoriteBody }>(
    '/',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const userId = request.userId!;
      const kind = request.body?.kind;
      const refId = request.body?.refId;
      if (typeof kind !== 'string' || !FAVORITE_KINDS.has(kind)) {
        return reply.status(400).send({ error: 'kind must be one of effect/3d/spectrum/saved/global' });
      }
      if (typeof refId !== 'string' || !refId.trim() || refId.length > MAX_REF_ID_LENGTH) {
        return reply.status(400).send({ error: 'refId is required' });
      }

      const existingCount = db
        .select({ id: favoriteEffects.id })
        .from(favoriteEffects)
        .where(eq(favoriteEffects.userId, userId))
        .all().length;
      if (existingCount >= MAX_FAVORITES_PER_USER) {
        return reply.status(400).send({ error: `You can favorite up to ${MAX_FAVORITES_PER_USER} items` });
      }

      db.insert(favoriteEffects)
        .values({ id: nanoid(), userId, kind: kind as FavoriteRow['kind'], refId, createdAt: Date.now() })
        .onConflictDoNothing()
        .run();
      return reply.status(201).send({ ok: true });
    },
  );

  app.delete<{ Params: { kind: string; refId: string } }>(
    '/:kind/:refId',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const { kind, refId } = request.params;
      if (!FAVORITE_KINDS.has(kind)) {
        return reply.status(400).send({ error: 'kind must be one of effect/3d/spectrum/saved/global' });
      }
      db.delete(favoriteEffects)
        .where(and(
          eq(favoriteEffects.userId, request.userId!),
          eq(favoriteEffects.kind, kind as FavoriteRow['kind']),
          eq(favoriteEffects.refId, refId),
        ))
        .run();
      return reply.send({ ok: true });
    },
  );
}
