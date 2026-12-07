import { useState } from 'react';
import { Dumbbell, HardDrive, History, Settings } from 'lucide-react';
import { SafeUpdateBanner } from './components/layout/SafeUpdateBanner';
import { SettingsBackupModal } from './components/layout/SettingsBackupModal';
import { TopHudBar } from './components/layout/TopHudBar';
import { HistoryView } from './components/history/HistoryView';
import { TrainArena } from './components/train/TrainArena';
import { VaultDrawer } from './components/train/VaultDrawer';
import { AppStoreProvider } from './state/useAppStore';

type TabId = 'train' | 'history';

function KineticForgeShell() {
  const [activeTab, setActiveTab] = useState<TabId>('train');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-[#090D16] text-slate-100">
      <TopHudBar
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenVault={() => setVaultOpen(true)}
      />
      <SafeUpdateBanner />

      <main className="flex-1">
        {activeTab === 'train' ? <TrainArena /> : <HistoryView />}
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
