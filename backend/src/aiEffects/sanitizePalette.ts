// Kept in sync by hand with frontend/src/visualizer/palettes.ts's FALLBACK keys — the backend
// never imports frontend `shared/` code (see CLAUDE.md's "shared/ lives inside frontend/ now" note).
const KNOWN_PALETTE_NAMES = new Set(['neon', 'ocean', 'fire', 'forest', 'synthwave', 'mono']);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{3}$|^#[0-9a-fA-F]{6}$/;
const MIN_CUSTOM_COLORS = 2;
const MAX_CUSTOM_COLORS = 8;

/**
 * Best-effort, never throws: an unrecognized shape just means "no suggestion" (the caller falls
 * back to 'neon', same as an effect with no opinion) rather than failing the whole generation over
 * a palette hiccup — the code is the primary value, this is a bonus, same posture as
 * sanitizeParamSchema.ts.
 */
export function sanitizePalette(raw: unknown): string | string[] | undefined {
  if (typeof raw === 'string') {
    const name = raw.trim().toLowerCase();
    return KNOWN_PALETTE_NAMES.has(name) ? name : undefined;
  }
  if (Array.isArray(raw)) {
    const colors = raw
      .filter((c): c is string => typeof c === 'string' && HEX_COLOR_RE.test(c.trim()))
      .map((c) => c.trim())
      .slice(0, MAX_CUSTOM_COLORS);
    return colors.length >= MIN_CUSTOM_COLORS ? colors : undefined;
  }
  return undefined;
}
