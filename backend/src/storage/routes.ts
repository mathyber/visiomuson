import type { FastifyInstance } from 'fastify';
import { authenticate } from '../auth/middleware.js';
import { getUserStorageUsage } from './stats.js';

export default async function storageRoutes(app: FastifyInstance): Promise<void> {
  app.get('/me', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.userId ?? '';
    if (!userId) return reply.status(401).send({ error: 'Unauthorized' });

    const usage = getUserStorageUsage(userId);
    return reply.send({ usage });
  });
}

