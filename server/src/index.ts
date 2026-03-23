import Fastify from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import { mkdirSync } from 'fs';
import { config } from './config.js';
import { PALETTES } from './render/palettes.js';

const app = Fastify({ logger: true });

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
  effects: ['spectrum', 'waveform', 'circular'] as const,
}));

// Route plugins
await app.register((await import('./auth/routes.js')).default, { prefix: '/api/auth' });
await app.register((await import('./projects/routes.js')).default, { prefix: '/api/projects' });
await app.register((await import('./render/routes.js')).default, { prefix: '/api/render' });

app.get('/api/health', async () => ({ ok: true }));

await app.listen({ port: config.port, host: '0.0.0.0' });
