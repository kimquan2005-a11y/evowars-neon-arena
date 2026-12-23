import os from 'node:os';
import { defineConfig, type Plugin } from 'vite';

/**
 * In các URL LAN (http://<IP>:5173) ra console khi dev/preview để mở game
 * trên điện thoại cùng mạng Wi-Fi. Dùng os.networkInterfaces() của Node.
 */
function lanUrlsPlugin(): Plugin {
  const printUrls = (port: number): void => {
    const urls: string[] = [];
    const nets = os.networkInterfaces();
    for (const list of Object.values(nets)) {
      for (const net of list ?? []) {
        if (net.family === 'IPv4' && !net.internal) urls.push(`http://${net.address}:${port}`);
      }
    }
    if (urls.length === 0) urls.push(`http://localhost:${port}`);
    console.log('\n  ➜  Điện thoại cùng Wi-Fi mở:');
    for (const url of urls) console.log(`     ${url}`);
  };
  const portOf = (fallback: number, address: unknown): number => {
    if (address && typeof address === 'object' && 'port' in address) {
      const p = Number((address as { port?: unknown }).port);
      if (Number.isFinite(p) && p > 0) return p;
    }
    return fallback;
  };
  return {
    name: 'evowars-lan-urls',
    configureServer(server) {
      const fallback = Number(server.config.server.port) || 5173;
      server.httpServer?.once('listening', () => {
        printUrls(portOf(fallback, server.httpServer?.address()));
      });
    },
    configurePreviewServer(server) {
      const fallback = Number(server.config.preview.port) || 4173;
      server.httpServer?.once('listening', () => {
        printUrls(portOf(fallback, server.httpServer?.address()));
      });
    },
  };
}

// GitHub Pages serves project sites from /<repo>/ — a relative base keeps the
// exact same build working locally, at a custom domain and on Pages.
export default defineConfig({
  base: './',
  plugins: [lanUrlsPlugin()],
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
