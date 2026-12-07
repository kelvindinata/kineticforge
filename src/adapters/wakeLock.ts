interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

let activeSentinel: WakeLockSentinelLike | null = null;

export async function acquireWakeLock(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const wl = (navigator as unknown as { wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
  if (!wl) return false;
  try {
    if (activeSentinel && !activeSentinel.released) return true;
    activeSentinel = await wl.request('screen');
    return true;
  } catch {
    return false;
  }
}

export async function releaseWakeLock(): Promise<void> {
  if (!activeSentinel) return;
  try {
    await activeSentinel.release();
  } catch {
    // ignore
  } finally {
    activeSentinel = null;
  }
}

export function bindWakeLockVisibility(isActive: () => boolean): () => void {
  if (typeof document === 'undefined') return () => {};
  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && isActive()) {
      void acquireWakeLock();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  return () => document.removeEventListener('visibilitychange', onVisibilityChange);
}
