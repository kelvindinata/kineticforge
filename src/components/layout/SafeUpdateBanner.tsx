import { RefreshCw } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useAppStore } from '../../state/useAppStore';

interface SafeUpdateBannerProps {
  /** Optional test hook to inject simulated SW update state without real SW */
  overrideNeedRefresh?: boolean;
  onOverrideReload?: () => void;
}

export function SafeUpdateBanner({
  overrideNeedRefresh,
  onOverrideReload,
}: SafeUpdateBannerProps) {
  const { isUpdateBlocked, setBanner } = useAppStore();
  const sw = useRegisterSW();
  const needRefresh = overrideNeedRefresh ?? sw.needRefresh[0];

  const handleReload = () => {
    // Re-check guard at click time so an update can never discard an active or pending set
    if (isUpdateBlocked) {
      setBanner({
        kind: 'warning',
        text: 'Finish or save your current set before applying the app update.',
      });
      return;
    }
    if (onOverrideReload) {
      onOverrideReload();
    } else {
      void sw.updateServiceWorker(true);
    }
  };

  // Defer showing the reload prompt whenever a workout, timer, recording, or pending confirmation is active
  if (!needRefresh || isUpdateBlocked) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex max-w-5xl items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/15 px-3 py-2 text-xs text-amber-100"
    >
      <span>A new version of KineticForge is ready. Reload safely now?</span>
      <button
        type="button"
        onClick={handleReload}
        className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-amber-500 px-3 font-semibold text-[#090D16] hover:bg-amber-400"
      >
        <RefreshCw className="h-3.5 w-3.5" />
        Reload
      </button>
    </div>
  );
}
