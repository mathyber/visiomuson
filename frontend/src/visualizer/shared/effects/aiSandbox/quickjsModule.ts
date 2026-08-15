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
