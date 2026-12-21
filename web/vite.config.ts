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
      manifest: {
        name: 'Krikbuzz Live',
        short_name: 'Krikbuzz',
        description: 'Live cricket match centre with AI commentary, predictions and fan chat',
        theme_color: '#0a0f14',
        background_color: '#0a0f14',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
        ]
      },
      workbox: {
        importScripts: ['push-sw.js'],
        navigateFallbackDenylist: [/^\/api/, /^\/ws/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /^\/api\/matches(\/[\w-]+)?$/.test(url.pathname),
            handler: 'NetworkFirst',
            options: { cacheName: 'match-api', networkTimeoutSeconds: 3, expiration: { maxEntries: 10 } }
          },
          {
            urlPattern: ({ url }) => /^\/api\/matches\/[\w-]+\/(summaries|leaderboard)$/.test(url.pathname),
            handler: 'NetworkFirst',
            options: { cacheName: 'match-extras', networkTimeoutSeconds: 3, expiration: { maxEntries: 10 } }
          }
        ]
      }
    })
  ],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true }
    }
  },
  build: { sourcemap: false }
})
