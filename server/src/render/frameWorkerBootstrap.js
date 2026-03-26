// Bootstrap for dev (tsx) mode: registers the tsx/esm loader hook so that
// worker_threads can import .ts files with proper extension remapping.
// In production this file is never used — compiled frameWorker.js is used directly.
import { register } from 'node:module';

// tsx/esm's initialize() throws if called without data (it treats that as
// "loaded via deprecated --loader flag"). Pass an empty object so the check
// passes while letting tsx auto-detect tsconfig normally.
register('tsx/esm', import.meta.url, { data: {} });

await import('./frameWorker.ts');
