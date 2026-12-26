import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

function normalizeBasePath(raw: string | undefined): string {
  if (!raw || raw.trim() === '') return '/';
  let base = raw.trim();
  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base = `${base}/`;
  return base;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const base = normalizeBasePath(env.VITE_BASE_PATH);

  return {
    base,
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: 'auto',
        includeAssets: [],
        includeManifestIcons: false,
        workbox: {
          // Keep initial SW precache small (<850 KiB) so Android Chrome installs & activates in <1s.
          // Large MediaPipe WASM/model and exercise photos are cached permanently via CacheFirst runtimeCaching + background warm-up.
          globPatterns: ['**/*.{js,css,html,png,svg,bin}', 'coach-preview/*.webp'],
          globIgnores: ['**/mediapipe/**', '**/exercise-guides/**', '**/video-guides/**', '**/audio/voice/**', '**/firebase-sync-*.js'],
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: /\/mediapipe\/.+\.(?:wasm|task|js|json)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kineticforge-mediapipe-v1',
                expiration: {
                  maxEntries: 16,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/exercise-guides\/.+\.(?:jpg|jpeg|png|svg|webp)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kineticforge-guides-v1',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/anatomy-v1\/.+\.(?:mp4|webp)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kineticforge-anatomy-v1',
                expiration: { maxEntries: 160, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              urlPattern: /\/video-guides\/.+\.mp4$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kineticforge-video-guides-v1',
                expiration: { maxEntries: 64, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [200] },
              },
            },
            {
              urlPattern: /\/audio\/voice\/.+\.(?:mp3|json)(?:\?.*)?$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kineticforge-voice-brian-v1',
                expiration: {
                  maxEntries: 256,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        manifest: {
          id: base,
          name: 'KineticForge — Offline Strength & Pose Coach',
          short_name: 'KineticForge',
          description: 'Offline-first home strength training logger, Pose AI form coach, and 7-day video vault.',
          display: 'standalone',
          orientation: 'any',
          background_color: '#090D16',
          theme_color: '#090D16',
          start_url: base,
          scope: base,
          icons: [
            {
              src: `${base}icons/icon-192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}icons/icon-192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              src: `${base}icons/icon-512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}icons/icon-512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
            {
              urlPattern: /\/audio\/voice\/.+\.(?:mp3|json)(?:\?.*)?$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'kineticforge-voice-brian-v1',
                expiration: {
                  maxEntries: 256,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
      }),
    ],
    worker: {
      format: 'iife',
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'firebase-sync';
            }
            return undefined;
          },
        },
      },
    },
  };
});
