import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT ?? 3001),
  jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-secret',
  uploadsDir: process.env.UPLOADS_DIR ?? './data/uploads',
  outputsDir: process.env.OUTPUTS_DIR ?? './data/outputs',
  dbPath: process.env.DB_PATH ?? './data/db.sqlite',
  ffmpegPath: process.env.FFMPEG_PATH ?? 'ffmpeg',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5173',
};
