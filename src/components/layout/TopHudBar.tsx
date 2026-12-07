import { useEffect, useState } from 'react';
import { HardDrive, Settings, Wifi, WifiOff, AlertTriangle } from 'lucide-react';
import { useAppStore } from '../../state/useAppStore';

interface TopHudBarProps {
  onOpenSettings: () => void;
  onOpenVault: () => void;
}

export function TopHudBar({ onOpenSettings, onOpenVault }: TopHudBarProps) {
  const { backupReminder, vaultStorage } = useAppStore();
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <header className="safe-top sticky top-0 z-30 border-b border-white/10 bg-[#090D16]/95 backdrop-blur-md">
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
