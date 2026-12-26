import { anatomyAssetUrls, ANATOMY_GUIDES } from '../data/anatomyGuides';
import { videoGuideUrls } from '../data/videoGuides';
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
      // Low-cost rendered guide assets are cached in batches after essential pose files.
      const anatomy = anatomyAssetUrls(base);
      for (let i = 0; i < anatomy.length && navigator.onLine; i += 4) {
        await Promise.all(anatomy.slice(i, i + 4).map(url => fetch(url, { cache: 'default' }).catch(() => undefined)));
      }
    } catch {
      // Service worker unavailable
    }
  };

  window.setTimeout(() => {
    void run();
  }, 2500);
}

/** Prioritize the selected workout's images/clips without delaying its start. */
export function prefetchAnatomyGuides(ids: readonly string[]): void {
  if (typeof navigator === 'undefined' || !navigator.onLine || /jsdom/i.test(navigator.userAgent)) return;
  const base=import.meta.env.BASE_URL || '/';
  const urls=[...new Set(ids.flatMap(id=>{const g=ANATOMY_GUIDES[id];return g ? [base+g.clip,base+g.poster]:[];}))];
  void (async()=>{
    for(let i=0;i<urls.length && navigator.onLine;i+=3) await Promise.all(urls.slice(i,i+3).map(url=>fetch(url).catch(()=>undefined)));
  })();
}

/** Quietly cache self-hosted CC0 video guides for a selected circuit without blocking start. */
export function prefetchVideoGuides(ids: readonly string[]): void {
  if (typeof navigator === 'undefined' || !navigator.onLine || /jsdom/i.test(navigator.userAgent)) return;
  const base = import.meta.env.BASE_URL || '/';
  const urls = videoGuideUrls(ids, base);
  void (async () => {
    for (let i = 0; i < urls.length && navigator.onLine; i += 3) {
      await Promise.all(urls.slice(i, i + 3).map((url) => fetch(url).catch(() => undefined)));
    }
  })();
}
