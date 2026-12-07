import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Palette,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { PoseEngineController } from '../../adapters/poseEngine';
import { useAppStore } from '../../state/useAppStore';
import type { AppState, ArchetypeId, BackupPreview, PerformanceMode } from '../../types/domain';

interface SettingsBackupModalProps {
  open: boolean;
  onClose: () => void;
}

const ARCHETYPES: Array<{ id: ArchetypeId; name: string; subtitle: string; swatch: string }> = [
  { id: 'iron_vanguard', name: 'Iron Vanguard', subtitle: 'Strength & Hypertrophy', swatch: '#F59E0B' },
  { id: 'all_rounder', name: 'All-Rounder', subtitle: 'Hybrid & Calisthenics', swatch: '#8B5CF6' },
  { id: 'court_striker', name: 'Court Striker', subtitle: 'Athletic & Agility', swatch: '#10B981' },
];

export function SettingsBackupModal({ open, onClose }: SettingsBackupModalProps) {
  const {
    state,
    backupReminder,
    corruptRecovery,
    updateSettings,
    exportBackup,
    previewBackup,
    applyBackupReplace,
  } = useAppStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importCandidate, setImportCandidate] = useState<{
    state: AppState;
    preview: BackupPreview;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagResult, setDiagResult] = useState<string | null>(null);

  if (!open) return null;

  const handleRunPoseSelfTest = async () => {
    setDiagRunning(true);
    setDiagResult(null);
    const runProbe = async (forceFallback: boolean) => {
      const ctrl = new PoseEngineController();
      try {
        const status = await ctrl.initPoseBackend({ forceMainThreadFallback: forceFallback });
        if (status.modelState !== 'ready') {
          return { mode: forceFallback ? 'fallback' : 'worker', ok: false, status };
        }
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 240;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#090D16';
          ctx.fillRect(0, 0, 320, 240);
        }
        const bitmap = await createImageBitmap(canvas);
        const probe = await ctrl.runSingleBitmapProbe(bitmap);
        return { mode: status.workerMode, delegate: status.delegate, ok: !probe.error, probe };
      } finally {
        ctrl.dispose();
      }
    };

    try {
      const workerRes = await runProbe(false);
      const fallbackRes = await runProbe(true);
      setDiagResult(
        `Worker: ${workerRes.ok ? `PASS (${workerRes.mode}/${workerRes.delegate ?? 'CPU'})` : `FAIL (${JSON.stringify(workerRes)})`} | Fallback: ${fallbackRes.ok ? `PASS (${fallbackRes.mode}/${fallbackRes.delegate ?? 'CPU'})` : `FAIL (${JSON.stringify(fallbackRes)})`}`,
      );
    } catch (err) {
      setDiagResult(`Self-test error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDiagRunning(false);
    }
  };

  const handleExport = () => {
    const { json, filename, persistOk, error } = exportBackup();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);

    setStatusMsg(
      persistOk
        ? { kind: 'ok', text: `Exported ${filename} (structured data only; video clips excluded).` }
        : { kind: 'err', text: `Exported file, but could not update local backup timestamp: ${error}` },
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const res = previewBackup(text);
    if (!res.ok) {
      setImportCandidate(null);
      setStatusMsg({ kind: 'err', text: res.error });
      return;
    }
    setStatusMsg(null);
    setImportCandidate({ state: res.state, preview: res.preview });
  };

  const handleConfirmRestore = () => {
    if (!importCandidate) return;
    const res = applyBackupReplace(importCandidate.state);
    if (!res.ok) {
      setStatusMsg({ kind: 'err', text: res.error ?? 'Failed to restore backup.' });
      return;
    }
    setImportCandidate(null);
    setStatusMsg({
      kind: 'ok',
      text: `Replaced local data with backup (${importCandidate.preview.workoutLogCount} sets restored).`,
    });
  };

  const handleDownloadCorruptSnapshot = () => {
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
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Settings and Backup"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center sm:p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/10 bg-[#111827] p-4 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold tracking-tight">Settings & Local Backup</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-[#1E293B] text-slate-300 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {corruptRecovery.recovered && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-100">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <div className="space-y-2">
                <p className="font-semibold">Corrupt local data was detected on startup.</p>
                <p className="text-rose-200/80">
                  Your original raw data has NOT been overwritten yet. Export it for manual inspection or restore a JSON backup below.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadCorruptSnapshot}
                    className="rounded-lg bg-rose-500 px-3 py-1.5 font-semibold text-white"
                  >
                    Download Raw Snapshot
                  </button>
                  <button
                    type="button"
                    onClick={corruptRecovery.dismiss}
                    className="rounded-lg border border-white/15 px-3 py-1.5 text-slate-200"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* JSON Backup & Restore */}
        <section className="mb-5 rounded-xl border border-white/10 bg-[#090D16] p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-100">JSON Data Backup & Restore</h3>
            <span className="tabular-nums text-[11px] text-slate-400">
              Last backup:{' '}
              {state.lastBackupAtIso
                ? new Date(state.lastBackupAtIso).toLocaleDateString()
                : 'Never'}
            </span>
          </div>

          {backupReminder.show && (
            <p className="mb-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-200">
              {backupReminder.reason}
            </p>
          )}

          <p className="mb-3 text-xs leading-relaxed text-slate-400">
            JSON backups save all workout logs, PRs, saved weights, and settings.{' '}
            <strong className="text-slate-200">Recorded video clips are excluded</strong> — download important clips individually from the Video Vault.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 text-xs font-semibold text-[#090D16] hover:bg-amber-400"
            >
              <Download className="h-4 w-4" />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/15 bg-[#1E293B] px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700"
            >
              <Upload className="h-4 w-4" />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {importCandidate && (
            <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
              <p className="font-semibold text-amber-200">
                Replace all current local data with this backup?
              </p>
              <ul className="mt-1.5 space-y-0.5 text-slate-300 tabular-nums">
                <li>• Exported: {new Date(importCandidate.preview.exportedAtIso).toLocaleString()}</li>
                <li>• Workout sets: {importCandidate.preview.workoutLogCount}</li>
                <li>• Saved weights: {importCandidate.preview.savedWeightCount}</li>
                <li>• Mode: Replace all current local data (videos untouched)</li>
              </ul>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={handleConfirmRestore}
                  className="min-h-[40px] flex-1 rounded-lg bg-amber-500 px-3 font-semibold text-[#090D16]"
                >
                  Confirm Replace Restore
                </button>
                <button
                  type="button"
                  onClick={() => setImportCandidate(null)}
                  className="min-h-[40px] rounded-lg border border-white/15 px-3 text-slate-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {statusMsg && (
            <div
              className={`mt-3 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs ${
                statusMsg.kind === 'ok'
                  ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border border-rose-500/30 bg-rose-500/10 text-rose-200'
              }`}
            >
              {statusMsg.kind === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}
        </section>

        {/* Workout Preferences */}
        <section className="mb-4 space-y-3 rounded-xl border border-white/10 bg-[#090D16] p-3.5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Volume2 className="h-4 w-4 text-amber-400" />
            Workout & Pose Preferences
          </h3>

          <label className="flex min-h-[44px] items-center justify-between gap-3 text-xs">
            <span className="text-slate-300">Voice cues (Web Speech rep & form callouts)</span>
            <input
              type="checkbox"
              checked={state.settings.voiceCuesEnabled}
              onChange={(e) => updateSettings({ voiceCuesEnabled: e.target.checked })}
              className="h-5 w-5 accent-amber-500"
            />
          </label>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="block text-slate-400">Walk-back countdown</span>
              <select
                value={state.settings.walkBackSeconds}
                onChange={(e) => updateSettings({ walkBackSeconds: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#1E293B] px-3 text-slate-100"
              >
                <option value={0}>0s (Immediate)</option>
                <option value={3}>3 seconds</option>
                <option value={5}>5 seconds</option>
                <option value={8}>8 seconds</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-slate-400">Default rest timer</span>
              <select
                value={state.settings.defaultRestSeconds}
                onChange={(e) => updateSettings({ defaultRestSeconds: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#1E293B] px-3 text-slate-100"
              >
                <option value={45}>45 seconds</option>
                <option value={60}>60 seconds</option>
                <option value={90}>90 seconds</option>
                <option value={120}>120 seconds</option>
                <option value={180}>180 seconds</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="block text-slate-400">Pose tracking performance mode</span>
            <select
              value={state.settings.performanceMode}
              onChange={(e) => updateSettings({ performanceMode: e.target.value as PerformanceMode })}
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#1E293B] px-3 text-slate-100"
            >
              <option value="smooth_15">Smooth (15 FPS — recommended)</option>
              <option value="battery_10">Battery Saver (10 FPS — lower thermal load)</option>
              <option value="mirror_only">Mirror Only (No AI inference)</option>
            </select>
          </label>
          <div className="pt-1">
            <button
              type="button"
              disabled={diagRunning}
              onClick={() => void handleRunPoseSelfTest()}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 disabled:opacity-50"
            >
              <Cpu className="h-4 w-4" />
              {diagRunning ? 'Testing Local MediaPipe Worker + Fallback…' : 'Run Offline Pose Self-Test (Worker + Fallback)'}
            </button>
            {diagResult && (
              <p
                data-testid="pose-selftest-result"
                className="mt-2 rounded-lg border border-white/10 bg-[#111827] px-2.5 py-2 font-mono text-[11px] text-slate-200"
              >
                {diagResult}
              </p>
            )}
          </div>
        </section>
        <section className="rounded-xl border border-white/10 bg-[#090D16] p-3.5">
          <h3 className="mb-2.5 flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Palette className="h-4 w-4 text-amber-400" />
            HUD Accent Theme
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {ARCHETYPES.map((arch) => {
              const active = state.settings.archetype === arch.id;
              return (
                <button
                  key={arch.id}
                  type="button"
                  onClick={() => updateSettings({ archetype: arch.id })}
                  className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl border p-2 text-left transition ${
                    active
                      ? 'border-white/40 bg-[#1E293B]'
                      : 'border-white/10 bg-[#111827] hover:bg-[#1E293B]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: arch.swatch }}
                    />
                    {arch.name.split(' ')[0]}
                  </span>
                  <span className="mt-0.5 text-[10px] text-slate-400">{arch.subtitle}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-[11px] text-slate-500">
            Milestone 1 Core Build — Calendar/Meals/Zepp (Milestone 2) and Evolving Hero RPG (Milestone 3) unlock after real-phone acceptance checks pass.
          </p>
        </section>
      </div>
    </div>
  );
}
