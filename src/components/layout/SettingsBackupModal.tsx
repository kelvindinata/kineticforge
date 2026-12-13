import { Equipment } from '../Library';
import license from '../../../THIRD_PARTY_LICENSES.md?raw';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  Palette,
  RefreshCw,
  Shield,
  Smartphone,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  buildVoiceScripts,
  isSpeechSupported,
  listAvailableVoices,
  scoreVoiceNaturalness,
  selectBestVoice,
  subscribeVoicesChanged,
  voiceCoach,
  voiceConfigFromSettings,
  type VoiceDescriptor,
} from '../../adapters/audioCoach';
import { getCloudSyncConfigStatus } from '../../adapters/cloudSync';
import { detectPlatformCapabilities } from '../../adapters/platformCapabilities';
import { PoseEngineController } from '../../adapters/poseEngine';
import { useAppStore } from '../../state/useAppStore';
import type {
  AppState,
  ArchetypeId,
  BackupPreview,
  PerformanceMode,
  VoiceCoachMode,
  VoiceLanguage,
  VoiceTone,
} from '../../types/domain';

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
    cloudSync,
    signInCloud,
    signOutCloudAccount,
    syncNow,
  } = useAppStore();

  const platformCaps = useMemo(() => detectPlatformCapabilities(), [open]);
  const cloudCfgStatus = useMemo(() => getCloudSyncConfigStatus(), []);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importCandidate, setImportCandidate] = useState<{
    state: AppState;
    preview: BackupPreview;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [diagResult, setDiagResult] = useState<string | null>(null);
  const [voices, setVoices] = useState<VoiceDescriptor[]>(() => listAvailableVoices());
  const [voiceTestNote, setVoiceTestNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setVoices(listAvailableVoices());
    return subscribeVoicesChanged((next) => setVoices(next));
  }, [open]);

  const sortedVoices = useMemo(() => {
    const langPrefix = state.settings.voiceLanguage.slice(0, 2).toLowerCase();
    return [...voices].sort((a, b) => {
      const aMatch = a.lang.toLowerCase().startsWith(langPrefix) ? 1 : 0;
      const bMatch = b.lang.toLowerCase().startsWith(langPrefix) ? 1 : 0;
      if (aMatch !== bMatch) return bMatch - aMatch;
      if (a.localService !== b.localService) return a.localService ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [voices, state.settings.voiceLanguage]);

  if (!open) return null;

  const handleTestVoice = () => {
    voiceCoach.unlock();
    const cfg = voiceConfigFromSettings(state.settings);
    const effectiveCfg = cfg.mode === 'off' ? { ...cfg, mode: 'essential' as const } : cfg;
    const scripts = buildVoiceScripts(effectiveCfg.language, effectiveCfg.tone);
    const chosen = selectBestVoice(voices, effectiveCfg.language, effectiveCfg.voiceUri);
    const outcome = voiceCoach.announce(
      {
        key: `test_voice:${Date.now()}`,
        category: 'test',
        priority: 'critical',
        clipId: 'test_welcome',
        text: scripts.testSample(),
        maxAgeMs: 4000,
        fallbackBeep: 'work_start',
      },
      effectiveCfg,
    );
    if (outcome.source === 'neural_brian' && outcome.status === 'spoken') {
      setVoiceTestNote(
        `Playing Microsoft Brian Neural (en-US-BrianNeural offline MP3) at ${Math.round((effectiveCfg.volume ?? 0.9) * 100)}% volume.`,
      );
    } else if (outcome.status === 'fallback' || outcome.source === 'beep_caption') {
      setVoiceTestNote('Audio playback unavailable here — fell back to beep + caption.');
    } else if (chosen.voice) {
      setVoiceTestNote(
        `Playing via "${chosen.voice.name}" (${chosen.isLocal ? 'Local offline voice' : 'Network voice'}) at ${effectiveCfg.rate.toFixed(2)}×.`,
      );
    } else {
      setVoiceTestNote(
        `Triggered system speech (${effectiveCfg.language}) at ${effectiveCfg.rate.toFixed(2)}×.`,
      );
    }
  };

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

  const handleExport = async () => {
    const data = await exportBackup().catch(err => {
      setStatusMsg({ kind: 'err', text: String(err) });
      return null;
    });
    if (!data) return;
    const { json, filename, persistOk, error } = data;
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

  const handleConfirmRestore = async () => {
    if (!importCandidate) return;
    const res = await applyBackupReplace(importCandidate.state);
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

        <Equipment />
        <details className="mb-3 text-xs"><summary className="cursor-pointer py-3 text-teal-200">About &amp; Licenses</summary><pre className="whitespace-pre-wrap">{license}</pre></details>
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={!!state.settings.autoCompleteAtTargetReps} onChange={e=>updateSettings({autoCompleteAtTargetReps:e.target.checked})}/>Auto-finish stable Pose AI reps at target</label>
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
                <li>• Meal logs: {importCandidate.preview.mealLogCount} · Weigh-ins: {importCandidate.preview.bodyMetricCount}</li>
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

        {/* Voice Coach Settings */}
        <section
          data-testid="voice-coach-settings-section"
          className="mb-4 space-y-3 rounded-xl border border-white/10 bg-[#090D16] p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Volume2 className="h-4 w-4 text-cyan-400" />
              Voice Coach
            </h3>
            <span className="rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-200">
              {state.settings.voiceLanguage === 'en-US'
                ? 'Brian Neural · Offline MP3'
                : isSpeechSupported()
                  ? 'Device TTS · Bahasa ID'
                  : 'Beep/Text Fallback'}
            </span>
          </div>

          {/* Coaching Mode: Off / Essential / Full */}
          <div className="space-y-1 text-xs">
            <span className="block text-slate-400">Coaching mode</span>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#111827] p-1">
              {(
                [
                  { id: 'off', label: 'Off' },
                  { id: 'essential', label: 'Essential' },
                  { id: 'full', label: 'Full' },
                ] as Array<{ id: VoiceCoachMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateSettings({ voiceCoachMode: opt.id })}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition ${
                    state.settings.voiceCoachMode === opt.id
                      ? 'bg-cyan-500 text-[#090D16]'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-400">
              {state.settings.voiceCoachMode === 'off'
                ? 'Voice muted — uses audio beeps and on-screen captions only.'
                : state.settings.voiceCoachMode === 'essential'
                  ? 'Countdowns, rest transitions, framing alerts, and post-set summary.'
                  : 'Adds exercise setup guides, rate-limited form corrections, and motivation.'}
            </p>
          </div>

          {/* Language & Voice Volume */}
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <label className="space-y-1">
              <span className="block text-slate-400">Coach language</span>
              <select
                aria-label="Coach language"
                value={state.settings.voiceLanguage}
                onChange={(e) =>
                  updateSettings({
                    voiceLanguage: e.target.value as VoiceLanguage,
                    voiceUri: null,
                  })
                }
                className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#1E293B] px-3 text-slate-100"
              >
                <option value="en-US">English (US — Brian Neural)</option>
                <option value="id-ID">Bahasa Indonesia</option>
              </select>
            </label>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Voice volume</span>
                <span className="font-mono font-semibold text-cyan-300 tabular-nums">
                  {Math.round(state.settings.voiceVolume * 100)}%
                </span>
              </div>
              <input
                type="range"
                aria-label="Voice volume"
                min={0}
                max={1}
                step={0.05}
                value={state.settings.voiceVolume}
                onChange={(e) => updateSettings({ voiceVolume: Number(e.target.value) })}
                className="mt-2 w-full accent-cyan-500"
              />
            </div>
          </div>

          {/* Granular Category Toggles */}
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            <label className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1E293B] px-3">
              <span className="text-slate-200">Timer announcements</span>
              <input
                type="checkbox"
                aria-label="Enable timer announcements"
                checked={state.settings.voiceTimersEnabled}
                onChange={(e) => updateSettings({ voiceTimersEnabled: e.target.checked })}
                className="h-5 w-5 accent-cyan-500"
              />
            </label>
            <label className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1E293B] px-3">
              <span className="text-slate-200">Rep counting</span>
              <input
                type="checkbox"
                aria-label="Enable rep counting voice"
                checked={state.settings.voiceRepCountingEnabled}
                onChange={(e) => updateSettings({ voiceRepCountingEnabled: e.target.checked })}
                className="h-5 w-5 accent-cyan-500"
              />
            </label>
            <label className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1E293B] px-3">
              <span className="text-slate-200">Form feedback</span>
              <input
                type="checkbox"
                aria-label="Enable form feedback voice"
                checked={state.settings.voiceFormFeedbackEnabled}
                onChange={(e) => updateSettings({ voiceFormFeedbackEnabled: e.target.checked })}
                className="h-5 w-5 accent-cyan-500"
              />
            </label>
            <label className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1E293B] px-3">
              <span className="text-slate-200">Motivational cues</span>
              <input
                type="checkbox"
                aria-label="Enable motivational voice cues"
                checked={state.settings.voiceMotivationEnabled}
                onChange={(e) => updateSettings({ voiceMotivationEnabled: e.target.checked })}
                className="h-5 w-5 accent-cyan-500"
              />
            </label>
            <label className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#1E293B] px-3 sm:col-span-2">
              <span className="text-slate-200">Exercise setup instructions</span>
              <input
                type="checkbox"
                aria-label="Enable exercise instructions voice"
                checked={state.settings.voiceInstructionsEnabled}
                onChange={(e) => updateSettings({ voiceInstructionsEnabled: e.target.checked })}
                className="h-5 w-5 accent-cyan-500"
              />
            </label>
          </div>

          {/* Coaching Tone: Upbeat vs Calm (Indonesian & dynamic fallback) */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            {(
              [
                { id: 'upbeat', label: 'Upbeat & Motivating' },
                { id: 'calm', label: 'Calm & Concise' },
              ] as Array<{ id: VoiceTone; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => updateSettings({ voiceTone: opt.id })}
                className={`min-h-[40px] rounded-xl border font-semibold ${
                  state.settings.voiceTone === opt.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-white/10 bg-[#111827] text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Device Voice Selection + Rate for Bahasa ID & dynamic fallback */}
          <label className="block space-y-1 text-xs">
            <span className="block text-slate-400">
              Fallback / Bahasa ID device voice (Brian Neural used for EN)
            </span>
            <select
              aria-label="Voice selection"
              value={state.settings.voiceUri ?? ''}
              onChange={(e) =>
                updateSettings({ voiceUri: e.target.value === '' ? null : e.target.value })
              }
              className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#1E293B] px-3 text-slate-100"
            >
              <option value="">Auto (Prefer Local Voice)</option>
              {sortedVoices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang}) [{v.localService ? 'Local' : 'Online'}
                  {scoreVoiceNaturalness(v) >= 25 ? ' · Natural' : ''}]
                </option>
              ))}
            </select>
          </label>

          {/* Speech Speed (for TTS fallback) + Test Voice */}
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Fallback speech speed</span>
              <span className="font-mono font-semibold text-cyan-300 tabular-nums">
                {state.settings.voiceRate.toFixed(2)}×
              </span>
            </div>
            <input
              type="range"
              aria-label="Speech speed"
              min={0.8}
              max={1.3}
              step={0.05}
              value={state.settings.voiceRate}
              onChange={(e) => updateSettings({ voiceRate: Number(e.target.value) })}
              className="w-full accent-cyan-500"
            />
          </div>

          <button
            type="button"
            onClick={handleTestVoice}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25"
          >
            <Volume2 className="h-4 w-4" />
            Test Voice
          </button>

          {voiceTestNote && (
            <p
              data-testid="voice-test-note"
              className="rounded-lg border border-white/10 bg-[#111827] px-2.5 py-1.5 text-[11px] text-slate-300"
            >
              {voiceTestNote}
            </p>
          )}
          <p className="text-[11px] text-slate-400">
            Voice preferences persist in IndexedDB/preferences and JSON backups. Offline audio caching across OPPO Find X8 &amp; iPad requires real-device checks.
          </p>
        </section>

        {/* Workout & Pose Preferences */}
        <section className="mb-4 space-y-3 rounded-xl border border-white/10 bg-[#090D16] p-3.5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Cpu className="h-4 w-4 text-amber-400" />
            Timer & Pose Preferences
          </h3>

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
                {state.settings.walkBackSeconds===8 && <option value={8}>8 seconds (legacy)</option>}
                <option value={10}>10 seconds</option>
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

        {/* M3.1 Optional Free-Tier Cloud Sync */}
        <section
          data-testid="cloud-sync-settings-section"
          className="mb-5 rounded-xl border border-white/10 bg-[#090D16] p-3.5"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Cloud className="h-4 w-4 text-teal-400" />
              Optional Cloud Sync (Spark Free Tier)
            </h3>
            <span className="rounded-md border border-white/15 bg-[#111827] px-2 py-0.5 text-[11px] font-semibold text-slate-200">
              {cloudSync.configured ? cloudSync.status.replace('_', ' ') : 'Local-Only Mode'}
            </span>
          </div>

          {!cloudCfgStatus.configured ? (
            <div className="space-y-1.5 text-xs text-slate-300">
              <p>
                Running in <strong className="text-teal-300">Local-Only Mode</strong>. All workouts, meals, plans, Zepp metrics, and progression remain stored locally in IndexedDB without requiring an account.
              </p>
              <p className="text-[11px] text-slate-400">
                To enable optional Google Sign-In + Firestore sync later, configure a Spark free-tier Firebase Web App in Firebase Console (`VITE_FIREBASE_*` env vars) and deploy `firestore.rules`. Video Vault recordings always remain device-local (no cloud media storage).
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 text-xs text-slate-300">
              {cloudSync.user ? (
                <>
                  <p>
                    Signed in as <strong className="text-slate-100">{cloudSync.user.email ?? cloudSync.user.displayName ?? cloudSync.user.uid}</strong>
                  </p>
                  <p className="tabular-nums text-[11px] text-slate-400">
                    Last sync: {cloudSync.lastSyncedAtIso ? new Date(cloudSync.lastSyncedAtIso).toLocaleString() : 'Not synced yet'} · Video Vault clips stay device-local
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={cloudSync.status === 'syncing'}
                      onClick={() => void syncNow()}
                      className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-500 px-3 font-semibold text-[#090D16] hover:bg-teal-400 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {cloudSync.status === 'syncing' ? 'Syncing...' : 'Sync Now'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void signOutCloudAccount()}
                      className="min-h-[40px] rounded-xl border border-white/15 bg-[#1E293B] px-3 font-semibold text-slate-200 hover:bg-slate-700"
                    >
                      Sign Out
                    </button>
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  <p>
                    Optional Google Sign-In syncs your IndexedDB workout, meal, Zepp, plan, and XP records across OPPO Android, iPad, and Windows while staying within Firebase Spark free limits.
                  </p>
                  <button
                    type="button"
                    onClick={() => void signInCloud()}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-teal-500 px-3 font-semibold text-[#090D16] hover:bg-teal-400"
                  >
                    <Shield className="h-4 w-4" />
                    Sign in with Google to Sync
                  </button>
                </div>
              )}
              {cloudSync.error && (
                <p className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-amber-200">
                  {cloudSync.error}
                </p>
              )}
            </div>
          )}
        </section>

        {/* M3.2 Device Compatibility Diagnostics */}
        <section
          data-testid="device-compatibility-section"
          className="mb-5 rounded-xl border border-white/10 bg-[#090D16] p-3.5"
        >
          <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-100">
            <Smartphone className="h-4 w-4 text-amber-400" />
            Device Compatibility (Feature Detection)
          </h3>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-slate-300">
            <div>
              <dt className="text-slate-400">Pose Worker + Bitmap</dt>
              <dd className="font-semibold text-slate-100">
                {platformCaps.supportsWorkerPose ? 'Supported' : 'Main-thread fallback'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Video Recorder Codec</dt>
              <dd className="font-semibold text-slate-100">
                {platformCaps.mediaRecorderMimeType ?? 'Unavailable'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Voice Coach / Commands</dt>
              <dd className="font-semibold text-slate-100">
                {platformCaps.supportsSpeechSynthesis ? 'TTS Ready' : 'Muted/Text'} ·{' '}
                {platformCaps.supportsSpeechRecognition ? 'Mic Cmds' : 'Touch Controls'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-400">Wake Lock / Storage</dt>
              <dd className="font-semibold text-slate-100">
                {platformCaps.supportsWakeLock ? 'WakeLock' : 'No WakeLock'} ·{' '}
                {platformCaps.supportsPersistentStorage ? 'Persist API' : 'Standard IDB'}
              </dd>
            </div>
          </dl>
          {platformCaps.requiresManualAddToHomeScreen && (
            <p className="mt-2 rounded-lg border border-teal-500/30 bg-teal-500/10 px-2.5 py-1.5 text-[11px] text-teal-200">
              Safari / iPadOS detected: open the Share menu and choose &ldquo;Add to Home Screen&rdquo; to install KineticForge.
            </p>
          )}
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
          <p className="mt-3 text-[11px] text-slate-400">
            KineticForge — Offline-first home strength training, Pose AI form coaching, muscle exposure analytics, and deterministic XP progression.
          </p>
        </section>
      </div>
    </div>
  );
}
