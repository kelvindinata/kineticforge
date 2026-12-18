import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ANATOMY_GUIDES } from '../../data/anatomyGuides';

/** Pre-rendered anatomy clip; no WebGL, no extra AI inference, and no audio track. */
export function AnatomyGuide({ id, title, active, speed = 1, loop = true, done, fallback }: {
  id: string; title: string; active: boolean; speed?: number; loop?: boolean;
  done?: () => void; fallback: ReactNode;
}) {
  const manifest = ANATOMY_GUIDES[id];
  const demoTitle = id === 'archer_pushup' ? 'Decline push-up' : title;
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  const video = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const changed = () => setReduced(media.matches);
    media.addEventListener?.('change', changed);
    return () => media.removeEventListener?.('change', changed);
  }, []);
  useEffect(() => {
    setUrl(null); setFailed(false);
    if (!manifest || reduced || /jsdom/i.test(navigator.userAgent)) return;
    const ctrl = new AbortController();
    let current: string | null = null;
    // Fetch the full, small asset (rather than relying on range requests);
    // it can then be served from the service-worker cache in airplane mode.
    void fetch(import.meta.env.BASE_URL + manifest.clip, { signal: ctrl.signal })
      .then(res => {
        if (!res.ok || !res.headers.get('content-type')?.includes('video/mp4')) throw new Error('Guide unavailable');
        return res.blob();
      }).then(blob => {
        if (ctrl.signal.aborted) return;
        current = URL.createObjectURL(blob);
        setUrl(current);
      }).catch(() => { if (!ctrl.signal.aborted) setFailed(true); });
    return () => { ctrl.abort(); if (current) URL.revokeObjectURL(current); };
  }, [manifest, reduced]);
  useEffect(() => {
    const el = video.current;
    if (!el || !url || failed) return;
    el.playbackRate = speed;
    const sync = () => {
      if (active && !reduced && !document.hidden) void el.play().catch(() => { /* Poster and controls still available. */ });
      else el.pause();
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { el.pause(); document.removeEventListener('visibilitychange', sync); };
  }, [active, reduced, url, speed, failed]);
  if (!manifest) return <>{fallback}</>;
  if (failed) return <div className="relative h-full w-full" aria-label={demoTitle + ' offline fallback'}>
    {fallback}<span className="absolute bottom-1 left-1 rounded bg-slate-900/90 px-1 py-0.5 text-[9px] text-slate-200">2D fallback</span>
  </div>;
  if (reduced || !url) return <img role="img" aria-label={demoTitle + ' anatomical guide'}
    src={import.meta.env.BASE_URL + manifest.poster} alt={demoTitle + ' anatomical guide'}
    onError={() => setFailed(true)} className="h-full w-full object-contain" />;
  return <video ref={video} src={url} poster={import.meta.env.BASE_URL + manifest.poster}
    data-testid="anatomy-video" aria-label={demoTitle + ' anatomical demonstration'} muted playsInline
    loop={loop} preload="auto" disablePictureInPicture controls={false}
    onEnded={done} onError={() => setFailed(true)} className="h-full w-full object-contain" />;
}
