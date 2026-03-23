import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from './jwt.js';
import { authenticate } from './middleware.js';

interface RegisterBody {
  email: string;
  password: string;
}

interface LoginBody {
  email: string;
  password: string;
}

const COOKIE_OPTS = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: 60 * 60 * 24 * 30, // 30 days in seconds
};

export default async function authRoutes(app: FastifyInstance): Promise<void> {
  // POST /register
  app.post<{ Body: RegisterBody }>('/register', async (request, reply) => {
    console.log('[register] content-type:', request.headers['content-type']);
    console.log('[register] body:', request.body);
    const { email, password } = request.body ?? {};

    if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return reply.status(400).send({ error: 'Valid email is required' });
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return reply.status(400).send({ error: 'Password must be at least 8 characters' });
    }

    const existing = db.select().from(users).where(eq(users.email, email)).get();
    if (existing) {
      return reply.status(409).send({ error: 'Email already registered' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const id = nanoid();
    const now = Date.now();

    db.insert(users).values({ id, email, passwordHash, createdAt: now }).run();

    const accessToken = await signAccessToken(id);
    const refreshToken = await signRefreshToken(id);

    reply.setCookie('refreshToken', refreshToken, COOKIE_OPTS);
    return reply.status(201).send({ user: { id, email }, accessToken });
  });

  // POST /login
  app.post<{ Body: LoginBody }>('/login', async (request, reply) => {
    const { email, password } = request.body ?? {};

    if (!email || !password) {
      return reply.status(400).send({ error: 'Email and password are required' });
    }

    const user = db.select().from(users).where(eq(users.email, email)).get();
    if (!user) {
      return reply.status(401).send({ error: 'Invalid credentials' });
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return reply.status(401).send({ error: 'Invalid credentials' });
    }

    const accessToken = await signAccessToken(user.id);
    const refreshToken = await signRefreshToken(user.id);

    reply.setCookie('refreshToken', refreshToken, COOKIE_OPTS);
    return reply.send({ user: { id: user.id, email: user.email }, accessToken });
  });

  // POST /logout
  app.post('/logout', async (_request, reply) => {
    reply.clearCookie('refreshToken', { path: '/' });
    return reply.send({ ok: true });
  });

  // POST /refresh
  app.post('/refresh', async (request, reply) => {
    const token = request.cookies.refreshToken;
    if (!token) {
      return reply.status(401).send({ error: 'No refresh token' });
    }

    let userId: string;
    try {
      const payload = await verifyRefreshToken(token);
      userId = payload.userId;
    } catch {
      return reply.status(401).send({ error: 'Invalid refresh token' });
    }

    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) {
      return reply.status(401).send({ error: 'User not found' });
    }

    const accessToken = await signAccessToken(userId);
    const newRefreshToken = await signRefreshToken(userId);

    reply.setCookie('refreshToken', newRefreshToken, COOKIE_OPTS);
    return reply.send({ accessToken });
  });

  // GET /me
  app.get('/me', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.userId!;
    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) {
      return reply.status(404).send({ error: 'User not found' });
    }
    return reply.send({ user: { id: user.id, email: user.email } });
  });
}
