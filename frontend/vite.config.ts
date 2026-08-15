import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  // ES format (vs default iife) is required so OfflineRenderWorker's dynamic
  // import('three') (lazy-loaded only for 3D test layers) can be code-split.
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    // Both @huggingface/transformers and quickjs-emscripten load a .wasm file at a path
    // resolved relative to their own JS — esbuild's dev-server pre-bundling relocates that JS
    // into node_modules/.vite/deps, which breaks the relative lookup and makes the .wasm fetch
    // hit a wrong URL (falls through to the SPA's index.html fallback, so the "wasm" response is
    // actually HTML). Excluding them from pre-bundling keeps their own asset resolution intact.
    exclude: ['@huggingface/transformers', 'quickjs-emscripten-core', '@jitl/quickjs-wasmfile-release-sync'],
  },
  resolve: {
    alias: { '@shared': path.resolve(__dirname, './src/visualizer/shared') },
  },
  build: {
    rollupOptions: {
      // ru.html is a locale variant of index.html (same app shell, translated
      // <head> meta) that the backend serves for "/" based on Accept-Language —
      // see backend/src/index.ts. Not a separate route/URL.
      input: {
        main: path.resolve(__dirname, 'index.html'),
        ru: path.resolve(__dirname, 'ru.html'),
      },
    },
  },
  server: {
    port: 43117,
    proxy: {
      '/api': {
        target: 'http://localhost:43119',
        changeOrigin: true,
      },
    },
  },
})
