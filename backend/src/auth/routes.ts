import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { nanoid } from 'nanoid';
import { eq } from 'drizzle-orm';
import { existsSync, rmSync } from 'fs';
import { join } from 'path';
import { db } from '../db/client.js';
import { users, projects, renderJobs } from '../db/schema.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from './jwt.js';
import { authenticate } from './middleware.js';
import { sendVerificationEmail, sendPasswordResetEmail } from './email.js';
import { config } from '../config.js';

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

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
  secure: process.env.NODE_ENV === 'production',
};

export default async function authRoutes(app: FastifyInstance): Promise<void> {
  // POST /register
  app.post<{ Body: RegisterBody }>('/register', async (request, reply) => {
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
    return reply.send({ user: { id: user.id, email: user.email, emailVerified: user.emailVerified } });
  });

  // POST /send-verification — (re)send verification email for the current user
  app.post('/send-verification', { preHandler: [authenticate] }, async (request, reply) => {
    const userId = request.userId!;
    const user = db.select().from(users).where(eq(users.id, userId)).get();
    if (!user) return reply.status(404).send({ error: 'User not found' });
    if (user.emailVerified) return reply.send({ ok: true });

    const token = nanoid(32);
    const expiry = Date.now() + TOKEN_TTL_MS;
    db.update(users)
      .set({ verificationToken: token, verificationTokenExpiry: expiry })
      .where(eq(users.id, userId))
      .run();

    await sendVerificationEmail(user.email, token);
    return reply.send({ ok: true });
  });

  // POST /verify-email — validate token and mark email as verified
  app.post<{ Body: { token: string } }>('/verify-email', async (request, reply) => {
    const { token } = request.body ?? {};
    if (!token || typeof token !== 'string') {
      return reply.status(400).send({ error: 'Token is required' });
    }

    const user = db.select().from(users).where(eq(users.verificationToken, token)).get();
    if (!user) return reply.status(400).send({ error: 'Invalid token' });
    if (!user.verificationTokenExpiry || Date.now() > user.verificationTokenExpiry) {
      return reply.status(400).send({ error: 'Token expired' });
    }

    db.update(users)
      .set({ emailVerified: true, verificationToken: null, verificationTokenExpiry: null })
      .where(eq(users.id, user.id))
      .run();

    return reply.send({ ok: true });
  });

  // POST /forgot-password — send password reset link
  app.post<{ Body: { email: string } }>('/forgot-password', async (request, reply) => {
    const { email } = request.body ?? {};
    if (!email || typeof email !== 'string') {
      return reply.status(400).send({ error: 'Email is required' });
    }

    // Always return ok to not leak whether the email exists
    const user = db.select().from(users).where(eq(users.email, email)).get();
    if (user) {
      const token = nanoid(32);
      const expiry = Date.now() + TOKEN_TTL_MS;
      db.update(users)
        .set({ resetToken: token, resetTokenExpiry: expiry })
        .where(eq(users.id, user.id))
        .run();
      await sendPasswordResetEmail(user.email, token);
    }

    return reply.send({ ok: true });
  });

  // POST /reset-password — use reset token to set a new password
  app.post<{ Body: { token: string; newPassword: string } }>('/reset-password', async (request, reply) => {
    const { token, newPassword } = request.body ?? {};
    if (!token || typeof token !== 'string') {
      return reply.status(400).send({ error: 'Token is required' });
    }
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      return reply.status(400).send({ error: 'Password must be at least 8 characters' });
    }

    const user = db.select().from(users).where(eq(users.resetToken, token)).get();
    if (!user) return reply.status(400).send({ error: 'Invalid token' });
    if (!user.resetTokenExpiry || Date.now() > user.resetTokenExpiry) {
      return reply.status(400).send({ error: 'Token expired' });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    db.update(users)
      .set({ passwordHash, resetToken: null, resetTokenExpiry: null })
      .where(eq(users.id, user.id))
      .run();

    return reply.send({ ok: true });
  });

  // POST /change-password — change password for authenticated user
  app.post<{ Body: { currentPassword: string; newPassword: string } }>(
    '/change-password',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { currentPassword, newPassword } = request.body ?? {};
      if (!currentPassword || !newPassword || typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
        return reply.status(400).send({ error: 'currentPassword and newPassword are required' });
      }
      if (newPassword.length < 8) {
        return reply.status(400).send({ error: 'New password must be at least 8 characters' });
      }

      const userId = request.userId!;
      const user = db.select().from(users).where(eq(users.id, userId)).get();
      if (!user) return reply.status(404).send({ error: 'User not found' });

      const valid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!valid) return reply.status(401).send({ error: 'Current password is incorrect' });

      const passwordHash = await bcrypt.hash(newPassword, 10);
      db.update(users).set({ passwordHash }).where(eq(users.id, userId)).run();

      return reply.send({ ok: true });
    }
  );

  // DELETE /account — permanently delete the current user's account and all associated data
  app.delete<{ Body: { password: string } }>(
    '/account',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const { password } = request.body ?? {};
      if (!password || typeof password !== 'string') {
        return reply.status(400).send({ error: 'Password is required to confirm deletion' });
      }

      const userId = request.userId!;
      const user = db.select().from(users).where(eq(users.id, userId)).get();
      if (!user) return reply.status(404).send({ error: 'User not found' });

      const valid = await bcrypt.compare(password, user.passwordHash);
      if (!valid) return reply.status(401).send({ error: 'Incorrect password' });

      // 1. Delete render job output files
      const jobs = db.select().from(renderJobs).where(eq(renderJobs.userId, userId)).all();
      for (const job of jobs) {
        const jobDir = join(config.outputsDir, job.id);
        if (existsSync(jobDir)) {
          try { rmSync(jobDir, { recursive: true, force: true }); } catch { /* ignore */ }
        }
      }

      // 2. Delete all project upload files (audio + images) in one shot
      const userUploadsDir = join(config.uploadsDir, userId);
      if (existsSync(userUploadsDir)) {
        try { rmSync(userUploadsDir, { recursive: true, force: true }); } catch { /* ignore */ }
      }

      // 3. Delete render_jobs records
      db.delete(renderJobs).where(eq(renderJobs.userId, userId)).run();

      // 4. Delete projects (would cascade on user delete, but explicit is safer)
      db.delete(projects).where(eq(projects.userId, userId)).run();

      // 5. Delete user record
      db.delete(users).where(eq(users.id, userId)).run();

      // 6. Clear auth cookie
      reply.clearCookie('refreshToken', { path: '/' });
      return reply.send({ ok: true });
    }
  );
}
