import 'dotenv/config';
import { randomBytes } from 'crypto';

const isDev = process.env.NODE_ENV !== 'production';

function requireSecret(name: string, devFallback: string): string {
  const value = process.env[name];
  if (value) return value;
  if (isDev) return devFallback;
  throw new Error(
    `[config] Missing required environment variable: ${name}\n` +
    `Set it in your .env file or environment before starting in production.`
  );
}

// JWT signing secrets are never allowed to fall back to a hardcoded constant — unlike the other
// dev fallbacks above, a known secret lets anyone mint a valid access token for any userId
// (including an admin's), bypassing every role check. In dev, generate a random one per process
// start instead so a misconfigured deploy (NODE_ENV left unset) can't end up signing tokens with
// a publicly known key.
function requireOrGenerateSecret(name: string): string {
  const value = process.env[name];
  if (value) return value;
  if (isDev) return randomBytes(32).toString('hex');
  throw new Error(
    `[config] Missing required environment variable: ${name}\n` +
    `Set it in your .env file or environment before starting in production.`
  );
}

function optionalString(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function optionalNumber(name: string): number | undefined {
  const raw = optionalString(name);
  if (!raw) return undefined;
  const value = Number(raw);
  if (Number.isFinite(value)) return value;
  throw new Error(`[config] Invalid numeric environment variable: ${name}`);
}

function optionalBoolean(name: string): boolean | undefined {
  const raw = optionalString(name);
  if (!raw) return undefined;
  if (/^(1|true|yes|on)$/i.test(raw)) return true;
  if (/^(0|false|no|off)$/i.test(raw)) return false;
  throw new Error(`[config] Invalid boolean environment variable: ${name}. Use true/false.`);
}

const smtpHost = optionalString('SMTP_HOST');
const smtpPort = optionalNumber('SMTP_PORT') ?? (smtpHost ? 587 : undefined);

export const config = {
  port: Number(process.env.PORT ?? 43119),
  jwtAccessSecret: requireOrGenerateSecret('JWT_ACCESS_SECRET'),
  jwtRefreshSecret: requireOrGenerateSecret('JWT_REFRESH_SECRET'),
  // Dev fallback is Cloudflare's published "always passes" test secret key, paired with the
  // matching test sitekey (see frontend/src/config/turnstile.ts) — real bot protection requires
  // a real key pair in production, same as the JWT secrets above.
  turnstileSecretKey: requireSecret('TURNSTILE_SECRET_KEY', '1x0000000000000000000000000000000AA'),
  uploadsDir: process.env.UPLOADS_DIR ?? './data/uploads',
  dbPath: process.env.DB_PATH ?? './data/db.sqlite',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:43117',
  maxStorageBytesPerUser: Number(process.env.MAX_STORAGE_BYTES_PER_USER ?? 20 * 1024 * 1024 * 1024),
  smtpHost,
  smtpPort,
  smtpSecure: optionalBoolean('SMTP_SECURE') ?? (smtpPort === 465),
  smtpUser: optionalString('SMTP_USER'),
  smtpPass: optionalString('SMTP_PASS'),
  smtpFrom: optionalString('SMTP_FROM'),
  smtpReplyTo: optionalString('SMTP_REPLY_TO'),
  /** Recipient for the "suggest an improvement" guide form. Falls back to verified admins when unset. */
  feedbackEmail: optionalString('FEEDBACK_EMAIL'),
  smtpRequireTls: optionalBoolean('SMTP_REQUIRE_TLS') ?? false,
  smtpTlsRejectUnauthorized: optionalBoolean('SMTP_TLS_REJECT_UNAUTHORIZED') ?? true,
  smtpConnectionTimeoutMs: optionalNumber('SMTP_CONNECTION_TIMEOUT_MS') ?? 10_000,
  smtpGreetingTimeoutMs: optionalNumber('SMTP_GREETING_TIMEOUT_MS') ?? 10_000,
  smtpSocketTimeoutMs: optionalNumber('SMTP_SOCKET_TIMEOUT_MS') ?? 20_000,
  alertsEnabled: optionalBoolean('ALERTS_ENABLED') ?? !isDev,
  alertsPollMs: optionalNumber('ALERTS_POLL_MS') ?? 60_000,
  alertsCooldownMs: optionalNumber('ALERTS_COOLDOWN_MS') ?? 15 * 60_000,
  /**
   * Experimental AI-generated custom effects feature (allowlisted via ai_effects_enabled).
   * Bootstrap fallback only — the admin panel's "AI Effects" settings tab (`ai_effects_settings`
   * DB row, see `backend/src/aiEffects/settings.ts`) takes priority when set, so the key/model
   * can be changed without a redeploy.
   */
  openaiApiKey: optionalString('OPENAI_API_KEY'),
  aiEffectModel: optionalString('AI_EFFECT_MODEL') ?? 'gpt-4.1-mini',
};
