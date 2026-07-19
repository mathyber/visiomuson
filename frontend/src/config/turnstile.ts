// Cloudflare Turnstile sitekey is public by design (unlike the backend's secret key). The
// fallback is Cloudflare's published "always passes" test sitekey, paired with the matching
// test secret key in backend/src/config.ts — set VITE_TURNSTILE_SITE_KEY for a real deployment.
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? '1x00000000000000000000AA';
