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
};
