import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // App-shell caching only, per spec: cache the built shell/static assets, never API
      // responses — data must always be fetched live.
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallbackDenylist: [/^\/api\//, /^\/share\//, /^\/files\//],
        // Web push handlers (push + notificationclick) live in public/push-sw.js.
        importScripts: ['/push-sw.js'],
      },
      // Manifest is served dynamically at /api/manifest.webmanifest (see institution_handler.go's
      // GetManifest) so admin-configured name/logo apply without a rebuild — index.html links to
      // it directly instead of vite-plugin-pwa's own generated one.
      manifest: false,
    }),
  ],
  server: {
    proxy: {
      '/api': 'http://localhost:8080',
      '/share': 'http://localhost:8080',
      '/files': 'http://localhost:8080',
    },
  },
})
