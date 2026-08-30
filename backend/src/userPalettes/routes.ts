import type { FastifyInstance } from 'fastify';
import { nanoid } from 'nanoid';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { userPalettes } from '../db/schema.js';
import { authenticate, requireVerifiedEmail } from '../auth/middleware.js';

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
const MAX_COLORS_PER_PALETTE = 32;
const MAX_NAME_LENGTH = 60;
// Abuse guard, not a UX limit — a generous personal palette library is nowhere near this size.
const MAX_PALETTES_PER_USER = 200;

interface CreateBody {
  name?: string;
  colors?: unknown;
}

interface RenameBody {
  name?: string;
}

type PaletteRow = typeof userPalettes.$inferSelect;

function toDto(row: PaletteRow) {
  return {
    id: row.id,
    name: row.name,
    colors: safeParseColors(row.colors),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function safeParseColors(value: string): string[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((c): c is string => typeof c === 'string') : [];
  } catch {
    return [];
  }
}

function normalizeName(value: unknown): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  return (trimmed || 'Untitled').slice(0, MAX_NAME_LENGTH);
}

function normalizeColors(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_COLORS_PER_PALETTE) return null;
  const colors = value.map((c) => (typeof c === 'string' ? c.toLowerCase() : ''));
  if (!colors.every((c) => HEX_COLOR_RE.test(c))) return null;
  return colors;
}

export default async function userPalettesRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', { preHandler: [authenticate, requireVerifiedEmail] }, async (request, reply) => {
    const rows = db
      .select()
      .from(userPalettes)
      .where(eq(userPalettes.userId, request.userId!))
      .orderBy(desc(userPalettes.createdAt))
      .all();
    return reply.send({ items: rows.map(toDto) });
  });

  app.post<{ Body: CreateBody }>(
    '/',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const userId = request.userId!;
      const colors = normalizeColors(request.body?.colors);
      if (!colors) {
        return reply.status(400).send({ error: `colors must be 1-${MAX_COLORS_PER_PALETTE} hex strings` });
      }
      const name = normalizeName(request.body?.name);

      const existingCount = db
        .select({ id: userPalettes.id })
        .from(userPalettes)
        .where(eq(userPalettes.userId, userId))
        .all().length;
      if (existingCount >= MAX_PALETTES_PER_USER) {
        return reply.status(400).send({ error: `You can save up to ${MAX_PALETTES_PER_USER} palettes` });
      }

      const id = nanoid();
      const now = Date.now();
      db.insert(userPalettes)
        .values({ id, userId, name, colors: JSON.stringify(colors), createdAt: now, updatedAt: now })
        .run();

      const created = db.select().from(userPalettes).where(eq(userPalettes.id, id)).get()!;
      return reply.status(201).send(toDto(created));
    },
  );

  app.patch<{ Params: { id: string }; Body: RenameBody }>(
    '/:id',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      const existing = db
        .select()
        .from(userPalettes)
        .where(and(eq(userPalettes.id, request.params.id), eq(userPalettes.userId, request.userId!)))
        .get();
      if (!existing) {
        return reply.status(404).send({ error: 'Palette not found' });
      }

      const name = normalizeName(request.body?.name ?? existing.name);
      db.update(userPalettes)
        .set({ name, updatedAt: Date.now() })
        .where(eq(userPalettes.id, existing.id))
        .run();

      const updated = db.select().from(userPalettes).where(eq(userPalettes.id, existing.id)).get()!;
      return reply.send(toDto(updated));
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/:id',
    { preHandler: [authenticate, requireVerifiedEmail] },
    async (request, reply) => {
      db.delete(userPalettes)
        .where(and(eq(userPalettes.id, request.params.id), eq(userPalettes.userId, request.userId!)))
        .run();
      return reply.send({ ok: true });
    },
  );
}
