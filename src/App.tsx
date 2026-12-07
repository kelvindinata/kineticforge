import { useState } from 'react';
import { AlertTriangle, Dumbbell, HardDrive, History, Settings } from 'lucide-react';
import { SafeUpdateBanner } from './components/layout/SafeUpdateBanner';
import { SettingsBackupModal } from './components/layout/SettingsBackupModal';
import { TopHudBar } from './components/layout/TopHudBar';
import { HistoryView } from './components/history/HistoryView';
import { TrainArena } from './components/train/TrainArena';
import { VaultDrawer } from './components/train/VaultDrawer';
import { AppStoreProvider, useAppStore } from './state/useAppStore';

type TabId = 'train' | 'history';

function KineticForgeShell() {
  const { corruptRecovery } = useAppStore();
  const [activeTab, setActiveTab] = useState<TabId>('train');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);

  const handleDownloadCorruptRaw = () => {
    if (!corruptRecovery.rawSnapshot) return;
    const blob = new Blob([corruptRecovery.rawSnapshot], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kineticforge-corrupt-raw-recovery.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#090D16] text-slate-100">
      <TopHudBar
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenVault={() => setVaultOpen(true)}
      />
      <SafeUpdateBanner />

      {/* C4: Prominent main-screen recovery banner so corrupt JSON is never hidden or silently overwritten */}
      {corruptRecovery.recovered && (
        <div
          role="alert"
          className="mx-auto mt-2 flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 border border-rose-500/40 bg-rose-500/15 px-3 py-2.5 text-xs text-rose-100"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span>
              <strong>Corrupt local data detected on startup.</strong> Your original stored data is preserved and writes are paused until you download/restore or dismiss.
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownloadCorruptRaw}
              className="min-h-[36px] rounded-lg bg-rose-500 px-3 font-semibold text-white"
            >
              Download Raw
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="min-h-[36px] rounded-lg border border-white/20 px-3 font-semibold text-slate-100"
            >
              Restore Backup
            </button>
            <button
              type="button"
              onClick={corruptRecovery.dismiss}
              className="min-h-[36px] rounded-lg border border-white/15 px-3 text-slate-200"
            >
              Dismiss & Start Fresh
            </button>
          </div>
        </div>
      )}

      {/* C1: Keep TrainArena mounted across tab switches so active timers, camera & Vault recordings never die */}
      <main className="flex-1">
        <div className={activeTab === 'train' ? '' : 'hidden'}>
          <TrainArena />
        </div>
        {activeTab === 'history' && <HistoryView />}
      </main>

      {/* Bottom Mobile Navigation (4 items, >=44px targets, safe-area padding) */}
      <nav
        aria-label="Primary Navigation"
        className="safe-bottom fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#090D16]/95 backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-5xl grid-cols-4 gap-1 px-2 pt-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('train')}
            className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl text-[11px] font-semibold ${
              activeTab === 'train' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <Dumbbell className="mb-0.5 h-5 w-5" />
            Train
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl text-[11px] font-semibold ${
              activeTab === 'history' ? 'text-amber-400' : 'text-slate-400'
            }`}
          >
            <History className="mb-0.5 h-5 w-5" />
            History
          </button>
          <button
            type="button"
            onClick={() => setVaultOpen(true)}
            className="flex min-h-[48px] flex-col items-center justify-center rounded-xl text-[11px] font-semibold text-slate-400 hover:text-cyan-300"
          >
            <HardDrive className="mb-0.5 h-5 w-5" />
            Vault
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex min-h-[48px] flex-col items-center justify-center rounded-xl text-[11px] font-semibold text-slate-400 hover:text-slate-200"
          >
            <Settings className="mb-0.5 h-5 w-5" />
            Backup
          </button>
        </div>
      </nav>

      <SettingsBackupModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <VaultDrawer open={vaultOpen} onClose={() => setVaultOpen(false)} />
    </div>
  );
}

export function App() {
  return (
    <AppStoreProvider>
      <KineticForgeShell />
    </AppStoreProvider>
  );
}
