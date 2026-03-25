import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import path from 'path';
import { fileURLToPath } from 'url';
import { existsSync, mkdirSync } from 'fs';
import { config } from './config.js';
import { PALETTES } from './render/palettes.js';

const app = Fastify({ logger: true });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../../dist');
const hasFrontendBuild = existsSync(path.join(distDir, 'index.html'));

// Ensure data directories exist on startup
mkdirSync(config.uploadsDir, { recursive: true });
mkdirSync(config.outputsDir, { recursive: true });

await app.register(cors, {
  origin: true, // reflects request Origin back — required for credentials: true
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

await app.register(cookie);

app.get('/api/config', async () => ({
  palettes: PALETTES,
  effects: ['spectrum', 'waveform', 'circular', 'neongrid', 'hypnovortex', 'colorsmoke', 'fire', 'tunnelribbons'] as const,
}));

// Route plugins
await app.register((await import('./auth/routes.js')).default, { prefix: '/api/auth' });
await app.register((await import('./projects/routes.js')).default, { prefix: '/api/projects' });
await app.register((await import('./render/routes.js')).default, { prefix: '/api/render' });

app.get('/api/health', async () => ({ ok: true }));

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
