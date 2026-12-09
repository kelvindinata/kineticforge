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
        includeAssets: ['mediapipe/assets-manifest.json'],
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,wasm,task}'],
          maximumFileSizeToCacheInBytes: 25 * 1024 * 1024,
          cleanupOutdatedCaches: true,
        },
        manifest: {
          name: 'KineticForge — Offline Strength & Pose Coach',
          short_name: 'KineticForge',
          description: 'Offline-first home strength training logger, Squat pose form coach, and 7-day video vault.',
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
              purpose: 'any maskable',
            },
            {
              src: `${base}icons/icon-512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
            {
              src: `${base}icons/icon-192.svg`,
              sizes: '192x192',
              type: 'image/svg+xml',
              purpose: 'any',
            },
            {
              src: `${base}icons/icon-512.svg`,
              sizes: '512x512',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        },
      }),
    ],
    worker: {
      format: 'iife',
    },
  };
});
