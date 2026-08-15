import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-wasmfile-release-sync';

// Lazy per-realm singleton: the main thread (VisualizerEngine.ts) and the OfflineRenderWorker
// Worker scope each import this module independently and get their own WASM instance — expected,
// since they're separate JS globals with no shared memory.
let modulePromise: Promise<QuickJSWASMModule> | null = null;

export function getQuickJSModule(): Promise<QuickJSWASMModule> {
  if (!modulePromise) modulePromise = newQuickJSWASMModuleFromVariant(variant);
  return modulePromise;
}

/**
 * Drops the cached module so the next `getQuickJSModule()` call boots a fresh WASM instance.
 * A native-level failure (e.g. a QuickJS internal assertion aborting mid-`JS_FreeRuntime`) can
 * leave the whole shared Emscripten module unusable for every runtime built from it — not just
 * the one that triggered it — so every other AI-effect layer in this session would otherwise
 * keep failing too. Called from `AiCustomEffect.dispose()`'s catch path; every *future* compile
 * gets a clean module, though instances already running on the old one may still be affected.
 */
export function resetQuickJSModule(): void {
  modulePromise = null;
}
