import type { FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import { config } from '../config.js';
import { sendFeedbackEmail } from '../auth/email.js';
import { verifyTurnstileToken } from '../auth/turnstile.js';
import { getVerifiedAdminEmails } from '../ops/alerts.js';
import {
  MAX_FEEDBACK_ATTACHMENT_SIZE_BYTES,
  MAX_FEEDBACK_MESSAGE_LENGTH,
  validateFeedbackAttachmentMeta,
} from '../uploads/feedbackValidation.js';

const ONE_MINUTE_MS = 60 * 1000;
const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 30 * ONE_MINUTE_MS;

const buckets = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const key = `feedback:${ip}`;
  const existing = buckets.get(key);
  const bucket = !existing || existing.resetAt <= now
    ? { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS }
    : existing;

  if (bucket.count >= RATE_LIMIT_MAX) {
    buckets.set(key, bucket);
    return true;
  }

  bucket.count += 1;
  buckets.set(key, bucket);

  if (buckets.size > 10_000) {
    for (const [k, b] of buckets) {
      if (b.resetAt <= now) buckets.delete(k);
    }
  }

  return false;
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function feedbackRecipients(): string[] {
  if (config.feedbackEmail) return [config.feedbackEmail];
  return getVerifiedAdminEmails();
}

export default async function feedbackRoutes(app: FastifyInstance): Promise<void> {
  await app.register(multipart, {
    limits: { fileSize: MAX_FEEDBACK_ATTACHMENT_SIZE_BYTES, files: 1, fields: 5 },
  });

  app.post('/', async (request, reply) => {
    if (isRateLimited(request.ip)) {
      reply.header('Retry-After', Math.ceil(RATE_LIMIT_WINDOW_MS / 1000));
      return reply.status(429).send({ error: 'Too many requests. Try again later.' });
    }

    const recipients = feedbackRecipients();
    if (recipients.length === 0) {
      request.log.warn('[feedback] No recipient configured (FEEDBACK_EMAIL / verified admins); dropping submission');
      return reply.status(503).send({ error: 'Feedback is not accepting submissions right now' });
    }

    let message = '';
    let fromEmail = '';
    let captchaToken = '';
    let attachment: { filename: string; content: Buffer; contentType: string } | undefined;

    try {
      for await (const part of request.parts()) {
        if (part.type === 'file') {
          if (attachment) continue; // only one attachment is used
          const meta = validateFeedbackAttachmentMeta({ filename: part.filename, mimetype: part.mimetype });
          if (!meta.ok) {
            return reply.status(400).send({ error: meta.error });
          }
          const buffer = await part.toBuffer();
          if (buffer.length > MAX_FEEDBACK_ATTACHMENT_SIZE_BYTES) {
            return reply.status(400).send({
              error: `Attachment exceeds ${Math.floor(MAX_FEEDBACK_ATTACHMENT_SIZE_BYTES / (1024 * 1024))}MB limit`,
            });
          }
          attachment = { filename: part.filename, content: buffer, contentType: part.mimetype };
        } else if (part.fieldname === 'message' && typeof part.value === 'string') {
          message = part.value;
        } else if (part.fieldname === 'email' && typeof part.value === 'string') {
          fromEmail = part.value.trim();
        } else if (part.fieldname === 'captchaToken' && typeof part.value === 'string') {
          captchaToken = part.value;
        }
      }
    } catch {
      return reply.status(400).send({ error: 'Attachment exceeds the size limit or the upload was interrupted' });
    }

    message = message.trim();
    if (!message) {
      return reply.status(400).send({ error: 'Message is required' });
    }
    if (message.length > MAX_FEEDBACK_MESSAGE_LENGTH) {
      return reply.status(400).send({ error: `Message exceeds ${MAX_FEEDBACK_MESSAGE_LENGTH} characters` });
    }
    if (fromEmail && !isValidEmail(fromEmail)) {
      return reply.status(400).send({ error: 'Invalid email address' });
    }

    const captchaOk = await verifyTurnstileToken(captchaToken, request.ip);
    if (!captchaOk) {
      return reply.status(400).send({ error: 'Captcha verification failed', errorCode: 'CAPTCHA_FAILED' });
    }

    try {
      await Promise.all(
        recipients.map((to) =>
          sendFeedbackEmail(to, { message, fromEmail: fromEmail || undefined, attachment }),
        ),
      );
    } catch (err) {
      request.log.error({ err }, '[feedback] Failed to send feedback email');
      return reply.status(502).send({ error: 'Failed to send feedback. Try again later.' });
    }

    return reply.send({ ok: true });
  });
}
