import { setTimeout as delay } from 'node:timers/promises';

const port = Number(process.env.SMOKE_PORT ?? 43119);
const baseUrl = `http://127.0.0.1:${port}`;
const startupTimeoutMs = 45_000;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function httpJson(url, expectedStatus) {
  const res = await fetch(url);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (res.status !== expectedStatus) {
    throw new Error(`Unexpected status for ${url}: got ${res.status}, expected ${expectedStatus}, body: ${JSON.stringify(body)}`);
  }
  return body;
}

async function httpResponse(url, expectedStatus) {
  const res = await fetch(url);
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (res.status !== expectedStatus) {
    throw new Error(`Unexpected status for ${url}: got ${res.status}, expected ${expectedStatus}, body: ${JSON.stringify(body)}`);
  }
  return { res, body };
}

async function waitForHealth(url, timeoutMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    try {
      const body = await httpJson(url, 200);
      if (body?.ok === true) return;
    } catch {
      // Keep polling until timeout.
    }
    await delay(500);
  }
  throw new Error(`Backend did not become healthy within ${timeoutMs}ms`);
}

async function runSmoke() {
  await waitForHealth(`${baseUrl}/api/health`, startupTimeoutMs);

  const { res: healthRes, body: health } = await httpResponse(`${baseUrl}/api/health`, 200);
  assert(health?.ok === true, 'Health endpoint must return { ok: true }');
  assert(healthRes.headers.get('x-content-type-options') === 'nosniff', 'Missing or invalid X-Content-Type-Options');
  assert(healthRes.headers.get('x-frame-options') === 'DENY', 'Missing or invalid X-Frame-Options');
  assert(
    healthRes.headers.get('referrer-policy') === 'strict-origin-when-cross-origin',
    'Missing or invalid Referrer-Policy'
  );
  const permissionsPolicy = healthRes.headers.get('permissions-policy');
  assert(
    typeof permissionsPolicy === 'string' &&
      permissionsPolicy.includes('microphone=(self)') &&
      permissionsPolicy.includes('display-capture=(self)'),
    'Missing or invalid Permissions-Policy'
  );

  const config = await httpJson(`${baseUrl}/api/config`, 200);
  assert(config?.palettes && typeof config.palettes === 'object', '/api/config must return palettes object');
  assert(Array.isArray(config?.effects), '/api/config must return effects array');

  const unauthorized = await httpJson(`${baseUrl}/api/auth/me`, 401);
  assert(unauthorized?.error === 'Unauthorized', '/api/auth/me without token must return { error: "Unauthorized" }');

  console.log('Smoke checks passed: health, security headers, config, unauthorized auth/me');
}

runSmoke().catch((err) => {
  console.error(`Smoke test failed: ${err.message}`);
  process.exit(1);
});
