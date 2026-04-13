import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { spawnSync } from 'child_process';
import { sql } from 'drizzle-orm';
import { config } from './config.js';
import { PALETTES } from './render/palettes.js';
import { effectNames } from '@shared/effects/registry.js';
import { getRenderPreflightCapabilities } from './render/preflightCapabilities.js';
import { db } from './db/client.js';
import { readWorkerHeartbeatStatus } from './render/workerHeartbeat.js';
import { recalculateAllUsersStorageStats } from './storage/stats.js';
import { startOperationalAlerts } from './ops/alerts.js';

const VISIOMUSON_LOGO_PNG = 'data:image/png;base64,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';

const app = Fastify({ logger: true });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../../../../frontend/dist');
const hasFrontendBuild = existsSync(path.join(distDir, 'index.html'));

// Ensure data directories exist on startup
mkdirSync(config.uploadsDir, { recursive: true });
mkdirSync(config.outputsDir, { recursive: true });
recalculateAllUsersStorageStats();

const allowedOrigins = config.frontendUrl
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const isDev = process.env.NODE_ENV !== 'production';

function buildContentSecurityPolicyHeader(): string {
  // Keep CSP pragmatic for current UI stack: React inline styles and media/blob usage
  // are required for editor/runtime features.
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "connect-src 'self'",
  ];
  return directives.join('; ');
}

app.addHook('onSend', async (_request, reply, payload) => {
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('X-Frame-Options', 'DENY');
  reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  reply.header(
    'Permissions-Policy',
    'camera=(), geolocation=(), payment=(), usb=(), microphone=(self), display-capture=(self), fullscreen=(self)'
  );

  if (!isDev) {
    reply.header('Content-Security-Policy', buildContentSecurityPolicyHeader());
  }

  return payload;
});

await app.register(cors, {
  origin: (origin, cb) => {
    // Allow requests with no origin (same-origin, curl, server-to-server)
    if (!origin) return cb(null, true);
    // In dev, allow any localhost origin regardless of port
    if (isDev && /^https?:\/\/localhost(:\d+)?$/.test(origin)) return cb(null, true);
    if (allowedOrigins.includes(origin)) return cb(null, true);
    cb(new Error('CORS: origin not allowed: ' + origin), false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

await app.register(cookie);

function checkWritableDir(dir: string): { ok: boolean; reason?: string } {
  const probe = join(dir, `.ready-${process.pid}-${Date.now()}`);
  try {
    writeFileSync(probe, 'ok', 'utf8');
    rmSync(probe, { force: true });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: String(err) };
  }
}

function checkDatabase(): { ok: boolean; reason?: string } {
  try {
    db.run(sql`select 1`);
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: String(err) };
  }
}

function checkFfmpeg(): { ok: boolean; reason?: string } {
  const result = spawnSync(config.ffmpegPath, ['-version'], { stdio: 'ignore' });
  if (result.status === 0) return { ok: true };
  return { ok: false, reason: result.error ? String(result.error) : `ffmpeg exit code ${result.status}` };
}

app.get('/api/config', async () => ({
  palettes: PALETTES,
  effects: effectNames,
  renderPreflight: getRenderPreflightCapabilities(),
}));

// Route plugins
await app.register((await import('./auth/routes.js')).default, { prefix: '/api/auth' });
await app.register((await import('./admin/routes.js')).default, { prefix: '/api/admin' });
await app.register((await import('./projects/routes.js')).default, { prefix: '/api/projects' });
await app.register((await import('./render/routes.js')).default, { prefix: '/api/render' });
await app.register((await import('./storage/routes.js')).default, { prefix: '/api/storage' });

startOperationalAlerts(app.log);

app.get('/api/health', async () => ({ ok: true }));
app.get('/api/readiness', async (_request, reply) => {
  const dbCheck = checkDatabase();
  const uploadsCheck = checkWritableDir(config.uploadsDir);
  const outputsCheck = checkWritableDir(config.outputsDir);
  const ffmpegCheck = checkFfmpeg();
  const workerCheck = readWorkerHeartbeatStatus();

  const checks = {
    db: dbCheck,
    uploadsDirWritable: uploadsCheck,
    outputsDirWritable: outputsCheck,
    ffmpeg: ffmpegCheck,
    worker: workerCheck,
  };

  const ok = dbCheck.ok && uploadsCheck.ok && outputsCheck.ok && ffmpegCheck.ok && workerCheck.ok;
  if (!ok) {
    return reply.status(503).send({ ok: false, checks });
  }

  return reply.send({ ok: true, checks });
});

// Public demo project — no auth required, read-only
app.get('/api/projects/demo', async () => ({
  id: 'demo',
  name: 'Demo',
  audioFileName: undefined,
  createdAt: 0,
  updatedAt: 0,
  settings: {
    backgroundColor: '#060615',
    sensitivity: 1.1,
    smoothing: 0.82,
    aspectRatio: '16:9',
    transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 },
    layers: [
      // — background: hypnotic vortex, scaled up, low opacity
      { id: 'demo-1', layerType: 'effect', effect: 'hypnovortex', palette: 'synthwave', opacity: 0.38, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1.4, scaleX: 1, scaleY: 1 } },
      // — atmospheric color smoke
      { id: 'demo-2', layerType: 'effect', effect: 'colorsmoke', palette: 'fire', opacity: 0.55, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — tunnel depth effect
      { id: 'demo-3', layerType: 'effect', effect: 'tunnelribbons', palette: 'ocean', opacity: 0.42, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — circular spectrum ring, slightly scaled down so it fits inside
      { id: 'demo-4', layerType: 'effect', effect: 'circular', palette: 'neon', opacity: 0.8, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 0.72, scaleX: 1, scaleY: 1 } },
      // — spectrum bars (audio-reactive)
      { id: 'demo-5', layerType: 'effect', effect: 'spectrum', palette: 'neon', opacity: 0.88, blendMode: 'screen', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — waveform (hidden — shows the layer system)
      { id: 'demo-6', layerType: 'effect', effect: 'waveform', palette: 'synthwave', opacity: 0.5, blendMode: 'screen', visible: false,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — fire (hidden — toggle it on to see!)
      { id: 'demo-7', layerType: 'effect', effect: 'fire', palette: 'fire', opacity: 0.55, blendMode: 'lighter', visible: false,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — neon grid (hidden)
      { id: 'demo-8', layerType: 'effect', effect: 'neongrid', palette: 'ocean', opacity: 0.3, blendMode: 'screen', visible: false,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 0, scale: 1, scaleX: 1, scaleY: 1 } },
      // — logo image (visiomuson wordmark, white SVG)
      { id: 'demo-9', layerType: 'image', imageDataUrl: VISIOMUSON_LOGO_PNG, imageName: 'visiomuson.png',
        fit: 'contain', pulse: true, pulseIntensity: 0.2, opacity: 0.92, blendMode: 'source-over', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: -15, scale: 0.55, scaleX: 1, scaleY: 1 } },
      // — subtitle text
      { id: 'demo-10', layerType: 'text', text: 'drop audio · press play', fontFamily: 'Arial', fontSize: 22, fontWeight: 'normal', fontStyle: 'normal',
        textColor: '#8888cc', textAlign: 'center', textDecoration: 'none',
        textStrokeEnabled: false, textStrokeColor: '#000000', textStrokeWidth: 3, textStrokeOpacity: 1,
        pulse: false, pulseIntensity: 0, opacity: 0.7, blendMode: 'source-over', visible: true,
        transform: { rotation: 0, mirrorX: false, mirrorY: false, offsetX: 0, offsetY: 18, scale: 1, scaleX: 1, scaleY: 1 } },
    ],
  },
}));

// Serve built frontend (same-origin) when available
if (hasFrontendBuild) {
  await app.register(fastifyStatic, {
    root: distDir,
    prefix: '/',
  });

  app.setNotFoundHandler((request, reply) => {
    if (request.method === 'GET' && !request.url.startsWith('/api')) {
      return reply.sendFile('index.html');
    }
    return reply.status(404).send({ error: 'Not found' });
  });
}

await app.listen({ port: config.port, host: '0.0.0.0' });
