// essentia.js ships no package.json "types" field for its deep dist/*.js entry points,
// so bundler-mode TS resolution can't find declarations for them on its own. The instance is
// typed `any` on purpose — this is an experimental engine with ~200 loosely-documented
// algorithm methods, not something worth hand-typing for a comparison feature.

declare module 'essentia.js/dist/essentia-wasm.web.js' {
  const EssentiaWASMFactory: (moduleOverrides?: Record<string, unknown>) => Promise<unknown>;
  export default EssentiaWASMFactory;
}

declare module 'essentia.js/dist/essentia.js-core.es.js' {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const Essentia: new (wasmModule: unknown, isDebug?: boolean) => any;
  export default Essentia;
}
