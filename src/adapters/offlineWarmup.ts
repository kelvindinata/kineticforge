import { EXERCISES } from '../data/exercises';

let warmupStarted = false;

/**
 * Quietly warms the Service Worker's CacheFirst caches for MediaPipe WASM/model
 * and exercise start-position photos AFTER initial app boot & SW activation,
 * so Android Chrome installs the PWA in <1s while still achieving 100% Airplane Mode offline readiness.
 */
export function scheduleOfflineAssetWarmup(): void {
  if (warmupStarted) return;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  if (/jsdom/i.test(navigator.userAgent)) return;
  if (!('serviceWorker' in navigator) || !navigator.onLine) return;

  warmupStarted = true;

  const base = import.meta.env.BASE_URL || '/';
  const urls = [
    `${base}mediapipe/pose_landmarker_lite.task`,
    `${base}mediapipe/wasm/vision_wasm_internal.js`,
    `${base}mediapipe/wasm/vision_wasm_internal.wasm`,
    ...Array.from(new Set(EXERCISES.map((ex) => `${base}${ex.startPhotoPath}`))),
  ];

  const run = async () => {
    try {
      await navigator.serviceWorker.ready;
      for (const url of urls) {
        if (!navigator.onLine) break;
        try {
          await fetch(url, { cache: 'default' });
        } catch {
          // Ignore transient offline errors; next online launch will retry
        }
      }
    } catch {
      // Service worker unavailable
    }
  };

  window.setTimeout(() => {
    void run();
  }, 2500);
}
