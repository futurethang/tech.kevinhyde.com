import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', '*.svg', '*.png'],
      manifest: {
        name: 'Dice Baseball V2',
        short_name: 'Dice Baseball',
        description: 'Stats-driven multiplayer baseball game with real MLB players',
        theme_color: '#1a1a2e',
        background_color: '#1a1a2e',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          {
            src: 'icon-baseball.svg',
            sizes: '192x192',
            type: 'image/svg+xml'
          },
          {
            src: 'icon-baseball.svg',
            sizes: '512x512',
            type: 'image/svg+xml'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // The API shares the origin; never answer it with the app shell
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            // MLB player data is safe to serve briefly from cache; game,
            // team and auth responses must always come from the network
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/mlb/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api-cache',
              expiration: {
                maxEntries: 10,
                maxAgeSeconds: 5 * 60 // 5 minutes
              }
            }
          }
        ]
      }
    })
  ],
  base: '/',
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
    },
  },
})
