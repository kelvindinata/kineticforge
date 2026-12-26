import { useEffect, useRef, useState, type ReactNode } from 'react';
import { VIDEO_GUIDES } from '../../data/videoGuides';

/**
 * Self-hosted CC0-1.0 looping 720p exercise demo video.
 * Fetches the full clip as a Blob so Workbox `CacheFirst` serves it reliably offline
 * without relying on byte-range requests. Falls back cleanly while loading, when
 * `prefers-reduced-motion` is enabled, or when offline before first cache warm.
 */
export function ExerciseVideoGuide({
  id,
  title,
  active,
  loop = true,
  fallback,
}: {
  id: string;
  title: string;
  active: boolean;
  loop?: boolean;
  fallback: ReactNode;
}) {
  const guide = VIDEO_GUIDES[id];
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false),
  );
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const media = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)') : undefined;
    if (!media) return;
    const onChange = () => setReduced(media.matches);
    media.addEventListener?.('change', onChange);
    return () => media.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    setUrl(null);
    setFailed(false);
    if (!guide || reduced || /jsdom/i.test(navigator.userAgent)) return;
    const ctrl = new AbortController();
    let objectUrl: string | null = null;
    void fetch(import.meta.env.BASE_URL + guide.file, { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok || !res.headers.get('content-type')?.includes('video/mp4')) {
          throw new Error('Video guide unavailable');
        }
        return res.blob();
      })
      .then((blob) => {
        if (ctrl.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => {
      ctrl.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [guide, reduced]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !url || failed) return;
    const sync = () => {
      if (active && !reduced && !document.hidden) {
        void el.play().catch(() => {
          /* Ignore autoplay blocks; fallback remains visible on error */
        });
      } else {
        el.pause();
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      el.pause();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [active, reduced, url, failed]);

  if (!guide || reduced || failed || !url) {
    return <>{fallback}</>;
  }

  return (
    <video
      ref={videoRef}
      src={url}
      data-testid="exercise-video-guide"
      aria-label={`${title} video demonstration`}
      muted
      playsInline
      loop={loop}
      autoPlay={active}
      preload="auto"
      disablePictureInPicture
      controls={false}
      onError={() => setFailed(true)}
      className="h-full w-full object-contain"
    />
  );
}
