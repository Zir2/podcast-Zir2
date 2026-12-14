import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    // In der Entwicklung laeuft die API separat (npm run dev startet beides).
    // Gleiche Origin fuer den Browser, damit Session-Cookie und
    // Herkunftspruefung wie in Produktion funktionieren.
    // changeOrigin: false ist wichtig - die Kurzschreibweise ('/api': url)
    // schreibt den Host-Header um, und die API lehnt Schreibzugriffe dann als
    // "fremde Seite" ab.
    proxy: {
      '/api': { target: 'http://localhost:3001', changeOrigin: false },
      '/sitemap.xml': { target: 'http://localhost:3001', changeOrigin: false },
    },
  },
})
