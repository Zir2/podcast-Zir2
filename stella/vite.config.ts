import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

// Stella-Oberflaeche. Entwicklung: Port 5174, API auf 3002 (npm run dev:stella).
// changeOrigin: false wie bei der Webseite - sonst lehnt die API Schreibzugriffe ab.
export default defineConfig({
  root,
  // Eigener Zwischenspeicher: ohne eigenes package.json fiele Stella auf node_modules/.vite
  // der Webseite zurück, und beide Dev-Server überschrieben sich gegenseitig (weiße/schwarze Seite).
  cacheDir: path.join(root, '..', 'node_modules', '.vite-stella'),
  plugins: [react()],
  css: { postcss: path.join(root, 'postcss.config.js') },
  build: { outDir: path.join(root, 'dist'), emptyOutDir: true },
  server: {
    port: 5174,
    strictPort: true,
    proxy: { '/api': { target: 'http://localhost:3002', changeOrigin: false } },
  },
});
