import type { FastifyInstance } from 'fastify';
import { and, desc, eq, notInArray } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../db/client.js';
import { announcementDismissals, announcements } from '../db/schema.js';
import { authenticate, optionalAuth, requireAdmin, requireVerifiedEmail } from '../auth/middleware.js';

type Severity = 'info' | 'warning' | 'critical';
const SEVERITIES: Severity[] = ['info', 'warning', 'critical'];

interface CreateBody {
  title?: string;
  message?: string;
  titleRu?: string;
  messageRu?: string;
  severity?: string;
  active?: boolean;
}

interface UpdateBody {
  title?: string;
  message?: string;
  titleRu?: string;
  messageRu?: string;
  severity?: string;
  active?: boolean;
}

type AnnouncementRow = typeof announcements.$inferSelect;

function toDto(row: AnnouncementRow) {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    titleRu: row.titleRu ?? '',
    messageRu: row.messageRu ?? '',
    severity: row.severity,
    active: row.active,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function normalizeTitle(value: unknown): string {
  return (typeof value === 'string' ? value : '').trim().slice(0, 200);
}

function normalizeSeverity(value: unknown, fallback: Severity = 'info'): Severity {
  return typeof value === 'string' && SEVERITIES.includes(value as Severity) ? (value as Severity) : fallback;
}

export default async function announcementsRoutes(app: FastifyInstance): Promise<void> {
  // Public feed: active notices, minus the ones this signed-in user already dismissed.
  // Logged-out visitors get the full active list — dismissal for them is tracked client-side only.
  app.get('/', { preHandler: optionalAuth }, async (request, reply) => {
    const dismissedIds = request.userId
      ? db
          .select({ announcementId: announcementDismissals.announcementId })
          .from(announcementDismissals)
          .where(eq(announcementDismissals.userId, request.userId))
          .all()
          .map((row) => row.announcementId)
      : [];

    const rows = db
      .select()
      .from(announcements)
      .where(
        dismissedIds.length > 0
          ? and(eq(announcements.active, true), notInArray(announcements.id, dismissedIds))
          : eq(announcements.active, true),
      )
      .orderBy(desc(announcements.createdAt))
      .all();

    return reply.send({ items: rows.map(toDto) });
  });

  app.post<{ Params: { id: string } }>(
    '/:id/dismiss',
    { preHandler: authenticate },
    async (request, reply) => {
      const { id } = request.params;
      const existing = db.select({ id: announcements.id }).from(announcements).where(eq(announcements.id, id)).get();
      if (!existing) return reply.status(404).send({ error: 'Notice not found' });

      db.insert(announcementDismissals)
        .values({
          id: nanoid(),
          userId: request.userId!,
          announcementId: id,
          dismissedAt: Date.now(),
        })
        .onConflictDoNothing()
        .run();

      return reply.send({ ok: true });
    },
  );

  app.get('/admin', { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] }, async (_request, reply) => {
    const rows = db.select().from(announcements).orderBy(desc(announcements.createdAt)).all();
    return reply.send({ items: rows.map(toDto) });
  });

  app.post<{ Body: CreateBody }>(
    '/',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const message = (request.body?.message ?? '').trim();
      if (!message) {
        return reply.status(400).send({ error: 'message is required' });
      }

      const id = nanoid();
      const now = Date.now();
      db.insert(announcements)
        .values({
          id,
          title: normalizeTitle(request.body?.title),
          message,
          titleRu: normalizeTitle(request.body?.titleRu),
          messageRu: (request.body?.messageRu ?? '').trim(),
          severity: normalizeSeverity(request.body?.severity),
          active: request.body?.active !== false,
          createdByUserId: request.userId ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const created = db.select().from(announcements).where(eq(announcements.id, id)).get()!;
      return reply.status(201).send(toDto(created));
    },
  );

  app.patch<{ Params: { id: string }; Body: UpdateBody }>(
    '/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db.select().from(announcements).where(eq(announcements.id, request.params.id)).get();
      if (!existing) return reply.status(404).send({ error: 'Notice not found' });

      const { title, message, titleRu, messageRu, severity, active } = request.body ?? {};
      if (message !== undefined && !message.trim()) {
        return reply.status(400).send({ error: 'message cannot be empty' });
      }

      db.update(announcements)
        .set({
          ...(title !== undefined ? { title: normalizeTitle(title) } : {}),
          ...(message !== undefined ? { message: message.trim() } : {}),
          ...(titleRu !== undefined ? { titleRu: normalizeTitle(titleRu) } : {}),
          ...(messageRu !== undefined ? { messageRu: messageRu.trim() } : {}),
          ...(severity !== undefined ? { severity: normalizeSeverity(severity, existing.severity as Severity) } : {}),
          ...(active !== undefined ? { active } : {}),
          updatedAt: Date.now(),
        })
        .where(eq(announcements.id, existing.id))
        .run();

      const updated = db.select().from(announcements).where(eq(announcements.id, existing.id)).get()!;
      return reply.send(toDto(updated));
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/:id',
    { preHandler: [authenticate, requireVerifiedEmail, requireAdmin] },
    async (request, reply) => {
      const existing = db.select({ id: announcements.id }).from(announcements).where(eq(announcements.id, request.params.id)).get();
      if (!existing) return reply.status(404).send({ error: 'Notice not found' });

      db.delete(announcementDismissals).where(eq(announcementDismissals.announcementId, existing.id)).run();
      db.delete(announcements).where(eq(announcements.id, existing.id)).run();
      return reply.send({ ok: true });
    },
  );
}
