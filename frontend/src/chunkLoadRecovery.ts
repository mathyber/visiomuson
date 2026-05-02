/**
 * After a deploy, open tabs still run an old JS shell that references removed hashed chunks.
 * Recover by reloading once (user would do it manually otherwise).
 */
const RELOAD_COOLDOWN_MS = 2500;
const STORAGE_TS_KEY = 'vm-chunk-recover-ts';

function isStaleChunkReason(reason: unknown): boolean {
  if (reason == null) return false;
  if (typeof reason === 'object' && 'name' in reason && (reason as { name: string }).name === 'ChunkLoadError') {
    return true;
  }
  const msg =
    typeof reason === 'object' && reason !== null && 'message' in reason
      ? String((reason as Error).message)
      : String(reason);
  return /Failed to fetch dynamically imported module|Loading chunk \d+ failed|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS for/i.test(
    msg,
  );
}

function shouldAttemptReload(): boolean {
  const last = Number(sessionStorage.getItem(STORAGE_TS_KEY) || '0');
  return Date.now() - last > RELOAD_COOLDOWN_MS;
}

function markReloadAttempt(): void {
  sessionStorage.setItem(STORAGE_TS_KEY, String(Date.now()));
}

export function installChunkLoadRecovery(): void {
  if (typeof window === 'undefined') return;

  window.addEventListener('vite:preloadError', (event: Event) => {
    if (!shouldAttemptReload()) return;
    event.preventDefault();
    markReloadAttempt();
    window.location.reload();
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (!isStaleChunkReason(event.reason)) return;
    if (!shouldAttemptReload()) return;
    event.preventDefault();
    markReloadAttempt();
    window.location.reload();
  });

  window.addEventListener(
    'error',
    (event) => {
      const t = event.target;
      if (!(t instanceof HTMLScriptElement)) return;
      const src = t.src || '';
      if (!src.includes('/assets/')) return;
      if (!shouldAttemptReload()) return;
      event.preventDefault();
      markReloadAttempt();
      window.location.reload();
    },
    true,
  );
}
