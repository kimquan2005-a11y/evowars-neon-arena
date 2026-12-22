import { defineConfig } from 'vite';

// GitHub Pages serves project sites from /<repo>/ — a relative base keeps the
// exact same build working locally, at a custom domain and on Pages.
export default defineConfig({
  base: './',
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173 },
  build: {
    target: 'es2020',
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          peer: ['peerjs'],
          socket: ['socket.io-client'],
        },
      },
    },
  },
});
