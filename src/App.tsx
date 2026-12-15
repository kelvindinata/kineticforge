import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Dumbbell,
  Play,
  Scale,
  Utensils,
} from 'lucide-react';
import { scheduleOfflineAssetWarmup } from './adapters/offlineWarmup';
import { SafeUpdateBanner } from './components/layout/SafeUpdateBanner';
import { SettingsBackupModal } from './components/layout/SettingsBackupModal';
import { TopHudBar } from './components/layout/TopHudBar';
import { MealsView } from './components/meals/MealsView';
import { PlanView } from './components/plan/PlanView';
import { ProgressView } from './components/progress/ProgressView';
import { TrainArena } from './components/train/TrainArena';
import { VaultDrawer } from './components/train/VaultDrawer';
import { ZeppView } from './components/zepp/ZeppView';
import { AppStoreProvider, useAppStore } from './state/useAppStore';

type TabId = 'train' | 'plan' | 'meals' | 'zepp' | 'progress';

function KineticForgeShell() {
  const {
    corruptRecovery,
    interruptedDraft,
    confirmResumeInterruptedDraft,
    dismissInterruptedDraft,
    selectTrainExercise,
  } = useAppStore();
  const [activeTab, setActiveTab] = useState<TabId>('train');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);

  useEffect(() => {
    scheduleOfflineAssetWarmup();
  }, []);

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
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-[#090D16] text-slate-100">
      <TopHudBar
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenVault={() => setVaultOpen(true)}
      />
      <SafeUpdateBanner />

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

      {interruptedDraft && (
        <div
          data-testid="interrupted-draft-banner"
          role="region"
          aria-label="Interrupted Workout Recovery"
          className="mx-auto mt-2 flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-100"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold text-amber-300">
              Interrupted Workout Found: {interruptedDraft.exerciseName}
            </p>
            <p className="text-slate-300">
              {interruptedDraft.focusLabel} · {interruptedDraft.completedSetsCount} sets completed · Camera and rep tracking stay off until you confirm.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('train');
                void confirmResumeInterruptedDraft();
              }}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-500 px-3 font-semibold text-[#090D16] hover:bg-amber-400"
            >
              <Play className="h-3.5 w-3.5" />
              Resume Workout
            </button>
            <button
              type="button"
              onClick={() => void dismissInterruptedDraft()}
              className="min-h-[36px] rounded-lg border border-white/15 px-3 text-slate-200 hover:bg-white/5"
            >
              Discard Draft
            </button>
          </div>
        </div>
      )}

      {/* Keep TrainArena mounted across all tab switches so active timers, camera & Vault recordings never die */}
      <main className="w-full min-w-0 flex-1">
        <div className={activeTab === 'train' ? '' : 'hidden'}>
          <TrainArena
            visible={activeTab === 'train'}
            onOpenProgress={() => setActiveTab('progress')}
          />
        </div>
        {activeTab === 'plan' && <PlanView onLaunchTrain={() => setActiveTab('train')} />}
        {activeTab === 'meals' && <MealsView />}
        {activeTab === 'zepp' && <ZeppView />}
        {activeTab === 'progress' && (
          <ProgressView
            onOpenTrainWithExercise={(exerciseId) => {
              selectTrainExercise(exerciseId);
              setActiveTab('train');
            }}
          />
        )}
      </main>

      {/* Bottom Mobile Navigation (5 tabs, >=44px targets, safe-area padding; Vault & Backup stay in TopHudBar) */}
      <nav
        aria-label="Primary Navigation"
        className="safe-bottom fixed bottom-0 left-0 right-0 z-30 border-t border-white/10 bg-[#090D16]/95 backdrop-blur-md"
      >
        <div className="mx-auto grid max-w-5xl grid-cols-5 gap-1 px-1.5 pt-1.5">
          {(
            [
              { id: 'train', label: 'Train', Icon: Dumbbell },
              { id: 'plan', label: 'Plan', Icon: Calendar },
              { id: 'meals', label: 'Meals', Icon: Utensils },
              { id: 'zepp', label: 'Zepp', Icon: Scale },
              { id: 'progress', label: 'Progress', Icon: BarChart3 },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex min-h-[48px] flex-col items-center justify-center rounded-xl text-[11px] font-semibold ${
                activeTab === id ? 'text-amber-400' : 'text-slate-400'
              }`}
            >
              <Icon className="mb-0.5 h-5 w-5" />
              {label}
            </button>
          ))}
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
