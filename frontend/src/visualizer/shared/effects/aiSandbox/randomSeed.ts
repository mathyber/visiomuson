import type { QuickJSContext } from 'quickjs-emscripten-core';

// FNV-1a — cheap, stable, good-enough distribution for turning a layer id string into a seed.
function hashStringToSeed(str: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

// mulberry32 — small, fast, deterministic PRNG. Same seed -> same sequence, every time.
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Replaces the sandboxed `Math.random` with a PRNG seeded from `layerKey`, so the same layer
 * produces the same "random" visuals every time it's rendered — in live preview, in a recording,
 * and across every separate export — matching how every hand-written stateful effect already
 * behaves via `reseedFromLayerKey`. Without this, `Math.random()` inside the sandbox would still
 * work (QuickJS's default intrinsics include it) but be effectively arbitrary per compile, so
 * re-exporting the same project would produce a visually different result each time.
 */
export function installSeededRandom(context: QuickJSContext, layerKey: string): void {
  const random = createMulberry32(hashStringToSeed(layerKey));
  const mathHandle = context.getProp(context.global, 'Math');
  const randomFn = context.newFunction('random', () => context.newNumber(random()));
  context.setProp(mathHandle, 'random', randomFn);
  randomFn.dispose();
  mathHandle.dispose();
}
