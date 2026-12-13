import { useEffect, useMemo, useState } from 'react';
import { HardDrive, Settings, Wifi, WifiOff, AlertTriangle, Download, Cloud, Share2, X } from 'lucide-react';
import { detectPlatformCapabilities } from '../../adapters/platformCapabilities';
import { useAppStore } from '../../state/useAppStore';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface TopHudBarProps {
  onOpenSettings: () => void;
  onOpenVault: () => void;
}

export function TopHudBar({ onOpenSettings, onOpenVault }: TopHudBarProps) {
  const { backupReminder, vaultStorage, cloudSync } = useAppStore();
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissedIosHint, setDismissedIosHint] = useState(false);
  const platformCaps = useMemo(() => detectPlatformCapabilities(), []);

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => setInstallPrompt(null);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  return (
    <header className="safe-top safe-x sticky top-0 z-30 border-b border-white/10 bg-[#090D16]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 font-bold text-sm"
            style={{
              background: 'linear-gradient(135deg, var(--accent-primary), var(--accent-secondary))',
              color: '#090D16',
            }}
          >
            KF
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold tracking-wide text-slate-100">
              KINETICFORGE
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              {online ? (
                <>
                  <Wifi className="h-3 w-3 text-emerald-400" />
                  <span>Online · PWA Ready</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3 text-amber-400" />
                  <span>Offline Mode</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {cloudSync.configured && cloudSync.user && (
            <span
              data-testid="top-sync-pill"
              title={`Cloud Sync: ${cloudSync.status}`}
              className="hidden sm:inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-teal-500/30 bg-teal-500/10 px-2.5 text-[11px] font-semibold text-teal-200"
            >
              <Cloud className="h-3.5 w-3.5" />
              {cloudSync.status === 'syncing'
                ? 'Syncing'
                : cloudSync.status === 'offline'
                  ? 'Offline'
                  : 'Synced'}
            </span>
          )}
          {installPrompt && (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              aria-label="Install KineticForge App"
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-amber-500 px-3 text-xs font-bold text-[#090D16] transition hover:bg-amber-400"
            >
              <Download className="h-4 w-4" />
              <span>Install</span>
            </button>
          )}
          {!installPrompt && platformCaps.requiresManualAddToHomeScreen && !dismissedIosHint && (
            <div className="flex items-center gap-1 rounded-xl border border-teal-500/30 bg-teal-500/10 px-2.5 py-1.5 text-[11px] text-teal-200">
              <Share2 className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Share &rarr; Add to Home Screen</span>
              <span className="sm:hidden">Add App</span>
              <button
                type="button"
                aria-label="Dismiss install hint"
                onClick={() => setDismissedIosHint(true)}
                className="ml-0.5 rounded p-0.5 text-teal-200 hover:bg-white/10"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onOpenVault}
            aria-label="Open 7-Day Video Vault"
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/10 bg-[#111827] px-3 text-xs font-medium text-slate-200 transition hover:bg-[#1E293B]"
          >
            <HardDrive className="h-4 w-4 text-cyan-400" />
            <span className="tabular-nums">{vaultStorage.clipCount}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings and Backup"
            className="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/10 bg-[#111827] px-3 text-xs font-medium text-slate-200 transition hover:bg-[#1E293B]"
          >
            <Settings className="h-4 w-4 text-slate-200" />
            {backupReminder.show && (
              <span
                title={backupReminder.reason ?? 'Backup recommended'}
                className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[#090D16]"
              >
                <AlertTriangle className="h-2.5 w-2.5" />
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
