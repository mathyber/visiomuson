import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { config } from '../config.js';

const HEARTBEAT_FILE = join(config.outputsDir, '.worker-heartbeat.json');
const STALE_MS = 15_000;

export function writeWorkerHeartbeat(): void {
  mkdirSync(dirname(HEARTBEAT_FILE), { recursive: true });
  writeFileSync(
    HEARTBEAT_FILE,
    JSON.stringify({ ts: Date.now(), pid: process.pid }),
    'utf8',
  );
}

export function readWorkerHeartbeatStatus(): { ok: boolean; reason?: string; ageMs?: number } {
  try {
    const raw = readFileSync(HEARTBEAT_FILE, 'utf8');
    const parsed = JSON.parse(raw) as { ts?: unknown };
    const ts = typeof parsed.ts === 'number' ? parsed.ts : 0;
    if (!ts) return { ok: false, reason: 'invalid heartbeat payload' };
    const ageMs = Date.now() - ts;
    if (ageMs > STALE_MS) return { ok: false, reason: 'heartbeat stale', ageMs };
    return { ok: true, ageMs };
  } catch {
    return { ok: false, reason: 'heartbeat missing' };
  }
}
