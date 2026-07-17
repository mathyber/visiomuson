import { api, type ClientErrorSource } from './api/client.js';

const MAX_REPORTS_PER_SESSION = 20;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_STACK_LENGTH = 8000;

const reportedFingerprints = new Set<string>();
let reportCount = 0;

function fingerprintOf(message: string, stack: string | undefined): string {
  const topFrames = (stack ?? '').split('\n').slice(1, 3).join('\n');
  return `${message}\n${topFrames}`;
}

export function reportClientError(error: unknown, source: ClientErrorSource): void {
  if (reportCount >= MAX_REPORTS_PER_SESSION) return;

  const message = (error instanceof Error ? error.message : String(error)) || 'Unknown error';
  const stack = error instanceof Error ? error.stack : undefined;

  const fingerprint = fingerprintOf(message, stack);
  if (reportedFingerprints.has(fingerprint)) return;
  reportedFingerprints.add(fingerprint);
  reportCount += 1;

  api.clientErrors.report({
    message: message.slice(0, MAX_MESSAGE_LENGTH),
    stack: stack?.slice(0, MAX_STACK_LENGTH),
    source,
    url: window.location.href,
    userAgent: navigator.userAgent,
  });
}

/** Call once at startup, after installChunkLoadRecovery() so its preventDefault() on stale-chunk rejections is visible here. */
export function initErrorReporting(): void {
  window.addEventListener('error', (event) => {
    // Cross-origin script errors carry no message/stack ("Script error.") — nothing actionable to report.
    if (event.message === 'Script error.' && !event.error) return;
    reportClientError(event.error ?? event.message, 'window_error');
  });

  window.addEventListener('unhandledrejection', (event) => {
    // Already handled (and page is reloading) as a stale-chunk-after-deploy case — not a real bug.
    if (event.defaultPrevented) return;
    reportClientError(event.reason, 'unhandled_rejection');
  });
}
