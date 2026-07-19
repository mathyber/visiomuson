import { config } from '../config.js';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

// Server-to-server check against Cloudflare — the only place this can't be forged, since the
// secret key never reaches the client. A request hitting the API directly (skipping the widget)
// has no token to present and is rejected here before any DB/bcrypt work runs.
export async function verifyTurnstileToken(token: unknown, ip: string): Promise<boolean> {
  if (!token || typeof token !== 'string') return false;

  try {
    const res = await fetch(VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: config.turnstileSecretKey, response: token, remoteip: ip }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
