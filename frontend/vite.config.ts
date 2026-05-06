import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@shared': path.resolve(__dirname, '../shared') },
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        browserRenderHost: path.resolve(__dirname, 'browser-render-host.html'),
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
