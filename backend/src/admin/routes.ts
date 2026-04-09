import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { authenticate, requireAdmin } from '../auth/middleware.js';
import { deleteUserAccountData } from '../auth/userDeletion.js';
import { rollbackRenderPolicy, updateRenderPolicy, getRenderPolicySnapshot, type RenderPolicyConfig } from '../render/policy.js';

interface BanBody {
  durationMinutes?: number;
  permanent?: boolean;
  clear?: boolean;
}

interface UpdateRenderPolicyBody {
  policy?: Partial<RenderPolicyConfig>;
}

interface RollbackRenderPolicyBody {
  historyId?: string;
}

export default async function adminRoutes(app: FastifyInstance): Promise<void> {
  app.get('/users', { preHandler: [authenticate, requireAdmin] }, async (_request, reply) => {
    const allUsers = db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        emailVerified: users.emailVerified,
        createdAt: users.createdAt,
        banPermanent: users.banPermanent,
        bannedUntil: users.bannedUntil,
      })
      .from(users)
      .orderBy(desc(users.createdAt))
      .all();

    return reply.send({
      users: allUsers.map((user) => ({
        ...user,
        role: user.role === 'admin' ? 'admin' : 'user',
      })),
    });
  });

  app.patch<{ Params: { userId: string }; Body: BanBody }>(
    '/users/:userId/ban',
    { preHandler: [authenticate, requireAdmin] },
    async (request, reply) => {
      const { userId } = request.params;
      const { durationMinutes, permanent, clear } = request.body ?? {};

      const target = db
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.id, userId))
        .get();
      if (!target) return reply.status(404).send({ error: 'User not found' });

      if (target.role === 'admin' && clear !== true) {
        return reply.status(409).send({ error: 'Admin users cannot be banned' });
      }

      if (clear) {
        db.update(users)
          .set({ bannedUntil: null, banPermanent: false })
          .where(eq(users.id, userId))
          .run();
        return reply.send({ ok: true });
      }

      if (permanent) {
        db.update(users)
          .set({ banPermanent: true, bannedUntil: null })
          .where(eq(users.id, userId))
          .run();
        return reply.send({ ok: true });
      }

      if (!Number.isFinite(durationMinutes) || (durationMinutes ?? 0) <= 0) {
        return reply.status(400).send({ error: 'durationMinutes must be a positive number' });
      }

      const bannedUntil = Date.now() + Math.round(durationMinutes! * 60 * 1000);
      db.update(users)
        .set({ banPermanent: false, bannedUntil })
        .where(eq(users.id, userId))
        .run();
      return reply.send({ ok: true });
    },
  );

  app.delete<{ Params: { userId: string } }>(
    '/users/:userId',
    { preHandler: [authenticate, requireAdmin] },
    async (request, reply) => {
      const { userId } = request.params;
      if (userId === request.userId) {
        return reply.status(409).send({ error: 'You cannot delete your own account from admin panel' });
      }

      const target = db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, userId)).get();
      if (!target) return reply.status(404).send({ error: 'User not found' });
      if (target.role === 'admin') return reply.status(409).send({ error: 'Admin users cannot be deleted' });

      deleteUserAccountData(userId);
      return reply.send({ ok: true });
    },
  );

  app.get('/render-policy', { preHandler: [authenticate, requireAdmin] }, async (_request, reply) => {
    return reply.send(getRenderPolicySnapshot());
  });

  app.put<{ Body: UpdateRenderPolicyBody }>(
    '/render-policy',
    { preHandler: [authenticate, requireAdmin] },
    async (request, reply) => {
      const patch = request.body?.policy;
      if (!patch || typeof patch !== 'object') {
        return reply.status(400).send({ error: 'policy object is required' });
      }
      const updated = updateRenderPolicy(patch, request.userId ?? null);
      return reply.send(updated);
    },
  );

  app.post<{ Body: RollbackRenderPolicyBody }>(
    '/render-policy/rollback',
    { preHandler: [authenticate, requireAdmin] },
    async (request, reply) => {
      const historyId = request.body?.historyId;
      if (!historyId || typeof historyId !== 'string') {
        return reply.status(400).send({ error: 'historyId is required' });
      }
      try {
        const rolled = rollbackRenderPolicy(historyId, request.userId ?? null);
        return reply.send(rolled);
      } catch (err) {
        return reply.status(404).send({ error: err instanceof Error ? err.message : 'History entry not found' });
      }
    },
  );
}
