/**
 * Deterministic 32-bit seed from a stable string (e.g. `layer.id`).
 * Same input → same bits in any JS runtime build.
 */
export function layerKeyToSeed32(layerKey: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < layerKey.length; i++) {
    h ^= layerKey.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
