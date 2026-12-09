import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5000,
    strictPort: true,
    host: true,
    allowedHosts: true,
    watch: {
      // Internal tooling templates are not app source. Watching their
      // tsconfig/index files triggers unnecessary full preview reloads.
      ignored: ['**/.local/**'],
    },
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        // Preserve the browser-facing Host for the API's same-origin guard.
        changeOrigin: false,
      }
    }
  },
  optimizeDeps: {
    esbuildOptions: {
      target: 'esnext'
    }
  },
  build: {
    target: 'esnext',
    sourcemap: false,
    outDir: 'dist',
    // scripts/prerender/run.mjs reads this to find the landing chunk's CSS and
    // JS, so the prerendered HTML can link them itself instead of waiting for
    // the lazy import to discover them.
    manifest: true
  }
});
