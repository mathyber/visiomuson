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
  maxRenderWidth: Number(process.env.MAX_RENDER_WIDTH ?? 1280),
  maxRenderHeight: Number(process.env.MAX_RENDER_HEIGHT ?? 720),
  maxRenderFps: Number(process.env.MAX_RENDER_FPS ?? 30),
  maxRenderVideoBitrate: Number(process.env.MAX_RENDER_VIDEO_BITRATE ?? 6_000_000),
  renderFrameWorkers: Number(process.env.RENDER_FRAME_WORKERS ?? 1),
  renderPreflightTier: process.env.RENDER_PREFLIGHT_TIER ?? '',
};
