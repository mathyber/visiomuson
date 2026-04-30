import 'dotenv/config';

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
  jwtAccessSecret: requireSecret('JWT_ACCESS_SECRET', 'dev-access-secret'),
  jwtRefreshSecret: requireSecret('JWT_REFRESH_SECRET', 'dev-refresh-secret'),
  uploadsDir: process.env.UPLOADS_DIR ?? './data/uploads',
  outputsDir: process.env.OUTPUTS_DIR ?? './data/outputs',
  dbPath: process.env.DB_PATH ?? './data/db.sqlite',
  ffmpegPath: process.env.FFMPEG_PATH ?? 'ffmpeg',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:43117',
  maxProjectsPerUser: Number(process.env.MAX_PROJECTS_PER_USER ?? 100),
  maxQueuedRenderJobsPerUser: Number(process.env.MAX_QUEUED_RENDER_JOBS_PER_USER ?? 20),
  maxProcessingRenderJobsPerUser: Number(process.env.MAX_PROCESSING_RENDER_JOBS_PER_USER ?? 2),
  maxRenderRetries: Number(process.env.MAX_RENDER_RETRIES ?? 2),
  maxRenderWidth: Number(process.env.MAX_RENDER_WIDTH ?? (isDev ? 7680 : 1280)),
  maxRenderHeight: Number(process.env.MAX_RENDER_HEIGHT ?? (isDev ? 4320 : 720)),
  maxRenderFps: Number(process.env.MAX_RENDER_FPS ?? (isDev ? 240 : 30)),
  maxRenderVideoBitrate: Number(process.env.MAX_RENDER_VIDEO_BITRATE ?? (isDev ? 100_000_000 : 6_000_000)),
  maxStorageBytesPerUser: Number(process.env.MAX_STORAGE_BYTES_PER_USER ?? 20 * 1024 * 1024 * 1024),
  aiProjectGenerationDailyLimit: Number(process.env.AI_PROJECT_GENERATION_DAILY_LIMIT ?? 3),
  aiProjectGenerationAdminDailyLimit: Number(process.env.AI_PROJECT_GENERATION_ADMIN_DAILY_LIMIT ?? 1000),
  aiLlmApiKey: optionalString('XAI_API_KEY') ?? optionalString('AI_LLM_API_KEY'),
  aiLlmBaseUrl: optionalString('AI_LLM_BASE_URL') ?? 'https://api.x.ai/v1',
  aiLlmModel: optionalString('AI_LLM_MODEL') ?? 'grok-4.20-reasoning',
  aiLlmTimeoutMs: optionalNumber('AI_LLM_TIMEOUT_MS') ?? 120_000,
  aiLlmMaxTokens: optionalNumber('AI_LLM_MAX_TOKENS') ?? 6000,
  renderFrameWorkers: Number(process.env.RENDER_FRAME_WORKERS ?? 1),
  renderSegmentDurationSec: Number(process.env.RENDER_SEGMENT_DURATION_SEC ?? 30),
  renderPreflightTier: process.env.RENDER_PREFLIGHT_TIER ?? '',
  smtpHost,
  smtpPort,
  smtpSecure: optionalBoolean('SMTP_SECURE') ?? (smtpPort === 465),
  smtpUser: optionalString('SMTP_USER'),
  smtpPass: optionalString('SMTP_PASS'),
  smtpFrom: optionalString('SMTP_FROM'),
  smtpReplyTo: optionalString('SMTP_REPLY_TO'),
  smtpRequireTls: optionalBoolean('SMTP_REQUIRE_TLS') ?? false,
  smtpTlsRejectUnauthorized: optionalBoolean('SMTP_TLS_REJECT_UNAUTHORIZED') ?? true,
  smtpConnectionTimeoutMs: optionalNumber('SMTP_CONNECTION_TIMEOUT_MS') ?? 10_000,
  smtpGreetingTimeoutMs: optionalNumber('SMTP_GREETING_TIMEOUT_MS') ?? 10_000,
  smtpSocketTimeoutMs: optionalNumber('SMTP_SOCKET_TIMEOUT_MS') ?? 20_000,
  alertsEnabled: optionalBoolean('ALERTS_ENABLED') ?? !isDev,
  alertsPollMs: optionalNumber('ALERTS_POLL_MS') ?? 60_000,
  alertsCooldownMs: optionalNumber('ALERTS_COOLDOWN_MS') ?? 15 * 60_000,
  alertsQueueStuckMs: optionalNumber('ALERTS_QUEUE_STUCK_MS') ?? 10 * 60_000,
  alertsProcessingStuckMs: optionalNumber('ALERTS_PROCESSING_STUCK_MS') ?? 30 * 60_000,
};
