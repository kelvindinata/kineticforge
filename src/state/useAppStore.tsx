import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { voiceCoach } from '../adapters/audioCoach';
import {
  createBackupJson,
  loadState,
  parseAndValidateBackup,
  saveState,
  shouldShowBackupReminder,
  type LoadStateResult,
} from '../adapters/storageAdapter';
import {
  cleanupExpiredClips,
  deleteVaultClip,
  getVaultStorageInfo,
  listVaultClips,
  togglePinVaultClip,
  type VaultClipSummary,
} from '../adapters/vaultDB';
import { getExerciseById } from '../data/exercises';
import {
  addSavedWeight,
  commitSetLog,
  computeSetMetrics,
  deleteSetLog,
  recomputeExercisePRMap,
  removeSavedWeight,
  updateSetLog,
  type ExercisePRSummary,
} from '../engines/workoutPlanner';
import type {
  AppSettings,
  AppState,
  BackupPreview,
  FormAssessmentResult,
  WorkoutSetLog,
} from '../types/domain';

export interface PendingSetConfirmation {
  clientToken: string;
  exerciseId: string;
  enteredWeightRaw: string;
  reps: number;
  formAssessment?: FormAssessmentResult;
  vaultClipId?: string;
  vaultError?: string | null;
  saveError?: string | null;
}

export interface UpdateGuardState {
  isCountingDown: boolean;
  isSetActive: boolean;
  isFinalizingRecording: boolean;
  hasPendingSetConfirmation: boolean;
  isSavingSet: boolean;
  isTimerRunning: boolean;
}

export function isAppUpdateBlocked(guard: UpdateGuardState): boolean {
  return (
    guard.isCountingDown ||
    guard.isSetActive ||
    guard.isFinalizingRecording ||
    guard.hasPendingSetConfirmation ||
    guard.isSavingSet ||
    guard.isTimerRunning
  );
}

export interface SavePendingResult {
  ok: boolean;
  duplicateIgnored?: boolean;
  isNewPR?: boolean;
  prReason?: string | null;
  error?: string;
}

interface AppStoreContextValue {
  state: AppState;
  prMap: Record<string, ExercisePRSummary>;
  corruptRecovery: { recovered: boolean; rawSnapshot: string | null; dismiss: () => void };
  backupReminder: { show: boolean; reason: string | null };
  updateGuard: UpdateGuardState;
  isUpdateBlocked: boolean;
  isSavingSet: boolean;
  setGuardFlag: (patch: Partial<Omit<UpdateGuardState, 'hasPendingSetConfirmation' | 'isSavingSet'>>) => void;
  pendingSet: PendingSetConfirmation | null;
  openPendingSet: (draft: Omit<PendingSetConfirmation, 'saveError'>) => void;
  updatePendingSet: (patch: Partial<PendingSetConfirmation>) => void;
  discardPendingSet: () => void;
  confirmSavePendingSet: (weightKg: number, reps: number) => SavePendingResult;
  editLoggedSet: (setId: string, weightKg: number, reps: number) => { ok: boolean; error?: string };
  removeLoggedSet: (setId: string) => { ok: boolean; error?: string };
  saveQuickWeight: (weightKg: number) => { ok: boolean; error?: string };
  deleteQuickWeight: (weightKg: number) => { ok: boolean; error?: string };
  updateSettings: (patch: Partial<AppSettings>) => { ok: boolean; error?: string };
  exportBackup: () => { json: string; filename: string; persistOk: boolean; error?: string };
  previewBackup: (rawJson: string) => { ok: true; state: AppState; preview: BackupPreview } | { ok: false; error: string };
  applyBackupReplace: (restoredState: AppState) => { ok: boolean; error?: string };
  vaultClips: VaultClipSummary[];
  vaultStorage: { usedBytes: number; quotaBytes: number | null; persisted: boolean | null; clipCount: number };
  refreshVault: () => Promise<void>;
  pinVaultClip: (id: string) => Promise<void>;
  removeVaultClip: (id: string) => Promise<void>;
  lastBanner: { kind: 'success' | 'warning' | 'error'; text: string } | null;
  setBanner: (banner: { kind: 'success' | 'warning' | 'error'; text: string } | null) => void;
}

const AppStoreContext = createContext<AppStoreContextValue | null>(null);

function todayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function AppStoreProvider({
  children,
  storageOverride,
}: {
  children: ReactNode;
  storageOverride?: Storage;
}) {
  const initialLoadRef = useRef<LoadStateResult | null>(null);
  if (initialLoadRef.current === null) {
    initialLoadRef.current = loadState(storageOverride);
  }

  const [state, setState] = useState<AppState>(() => initialLoadRef.current!.state);
  const [corruptDismissed, setCorruptDismissed] = useState(false);
  const [pendingSet, setPendingSet] = useState<PendingSetConfirmation | null>(null);
  const [isSavingSet, setIsSavingSet] = useState(false);
  const savingLockRef = useRef(false);
  const committedTokensRef = useRef<Set<string>>(new Set());
  const [lastBanner, setBanner] = useState<{ kind: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const [activityFlags, setActivityFlags] = useState({
    isCountingDown: false,
    isSetActive: false,
    isFinalizingRecording: false,
    isTimerRunning: false,
  });

  const [vaultClips, setVaultClips] = useState<VaultClipSummary[]>([]);
  const [vaultStorage, setVaultStorage] = useState<{
    usedBytes: number;
    quotaBytes: number | null;
    persisted: boolean | null;
    clipCount: number;
  }>({ usedBytes: 0, quotaBytes: null, persisted: null, clipCount: 0 });

  const refreshVault = useCallback(async () => {
    try {
      const [clips, info] = await Promise.all([listVaultClips(), getVaultStorageInfo()]);
      setVaultClips(clips);
      setVaultStorage(info);
    } catch {
      // IndexedDB unavailable in restricted mode
    }
  }, []);

  useEffect(() => {
    // Cleanup expired unpinned clips on launch, then load list
    void cleanupExpiredClips()
      .catch(() => 0)
      .then(() => refreshVault());
  }, [refreshVault]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-archetype', state.settings.archetype);
    }
  }, [state.settings.archetype]);

  const corruptRecoveryActive = initialLoadRef.current.recoveredFromCorruptData && !corruptDismissed;

  const persistNextState = useCallback(
    (next: AppState, options?: { allowDuringCorruptRecovery?: boolean }): { ok: true } | { ok: false; error: string } => {
      if (corruptRecoveryActive && !options?.allowDuringCorruptRecovery) {
        const msg =
          'Corrupt local data was detected on startup. Download the raw recovery snapshot or dismiss the warning before saving new changes.';
        setBanner({ kind: 'error', text: msg });
        return { ok: false, error: msg };
      }
      const res = saveState(next, storageOverride);
      if (!res.ok) {
        setBanner({ kind: 'error', text: `Local storage save failed (${res.error}).` });
        return res;
      }
      setState(next);
      return { ok: true };
    },
    [storageOverride, corruptRecoveryActive],
  );

  const setGuardFlag = useCallback(
    (patch: Partial<Omit<UpdateGuardState, 'hasPendingSetConfirmation' | 'isSavingSet'>>) => {
      setActivityFlags((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const updateGuard: UpdateGuardState = useMemo(
    () => ({
      ...activityFlags,
      hasPendingSetConfirmation: pendingSet !== null,
      isSavingSet,
    }),
    [activityFlags, pendingSet, isSavingSet],
  );

  const isUpdateBlocked = useMemo(() => isAppUpdateBlocked(updateGuard), [updateGuard]);
  const prMap = useMemo(() => recomputeExercisePRMap(state.workoutLogs), [state.workoutLogs]);
  const backupReminder = useMemo(() => shouldShowBackupReminder(state), [state]);

  const openPendingSet = useCallback((draft: Omit<PendingSetConfirmation, 'saveError'>) => {
    setPendingSet({ ...draft, saveError: null });
  }, []);

  const updatePendingSet = useCallback((patch: Partial<PendingSetConfirmation>) => {
    setPendingSet((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const discardPendingSet = useCallback(() => {
    setPendingSet(null);
  }, []);

  const confirmSavePendingSet = useCallback(
    (weightKg: number, reps: number): SavePendingResult => {
      if (!pendingSet || isSavingSet || savingLockRef.current) {
        return { ok: false, error: 'No pending set to save.' };
      }
      if (committedTokensRef.current.has(pendingSet.clientToken)) {
        return { ok: true, duplicateIgnored: true };
      }
      const exercise = getExerciseById(pendingSet.exerciseId);
      if (!exercise) {
        return { ok: false, error: 'Unknown exercise.' };
      }
      if (!Number.isFinite(reps) || reps < 1) {
        return { ok: false, error: 'Reps must be at least 1.' };
      }

      savingLockRef.current = true;
      setIsSavingSet(true);
      try {
        const metrics = computeSetMetrics(exercise, weightKg, reps);
        const now = new Date();
        const candidate: WorkoutSetLog = {
          id: `set_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
          clientToken: pendingSet.clientToken,
          timestampIso: now.toISOString(),
          dateKey: todayDateKey(now),
          exerciseId: exercise.id,
          loadMode: exercise.loadMode,
          enteredWeightKg: weightKg,
          reps: Math.round(reps),
          volumeKg: metrics.volumeKg,
          estimated1RM: metrics.estimated1RM,
          bwTier: metrics.bwTier,
          formAssessment: pendingSet.formAssessment,
          vaultClipId: pendingSet.vaultClipId,
        };

        const committed = commitSetLog(state.workoutLogs, candidate);
        if (committed.duplicateIgnored) {
          committedTokensRef.current.add(pendingSet.clientToken);
          setPendingSet(null);
          return { ok: true, duplicateIgnored: true };
        }

        const nextState: AppState = {
          ...state,
          workoutLogs: committed.nextLogs,
          lastUsedWeightsKg: {
            ...state.lastUsedWeightsKg,
            [exercise.id]: weightKg,
          },
          setsSinceBackup: state.setsSinceBackup + 1,
        };

        const persisted = persistNextState(nextState);
        if (!persisted.ok) {
          // Retain pending set & show unsaved/retry error instead of reporting success
          const errMsg = `Could not save workout locally (${persisted.error}). Your set is still open — free storage or retry.`;
          setPendingSet((prev) => (prev ? { ...prev, saveError: errMsg } : prev));
          setBanner({ kind: 'error', text: errMsg });
          return { ok: false, error: errMsg };
        }

        committedTokensRef.current.add(pendingSet.clientToken);
        setPendingSet(null);
        setBanner(
          committed.isNewPR
            ? { kind: 'success', text: `${committed.prReason ?? 'New PR'} on ${exercise.name}!` }
            : { kind: 'success', text: `Saved ${Math.round(reps)} reps on ${exercise.name}.` },
        );
        return {
          ok: true,
          duplicateIgnored: false,
          isNewPR: committed.isNewPR,
          prReason: committed.prReason,
        };
      } finally {
        savingLockRef.current = false;
        setIsSavingSet(false);
      }
    },
    [pendingSet, isSavingSet, state, persistNextState],
  );

  const editLoggedSet = useCallback(
    (setId: string, weightKg: number, reps: number) => {
      const existing = state.workoutLogs.find((l) => l.id === setId);
      if (!existing) return { ok: false, error: 'Set not found.' };
      const exercise = getExerciseById(existing.exerciseId);
      if (!exercise) return { ok: false, error: 'Exercise not found.' };
      const nextLogs = updateSetLog(state.workoutLogs, setId, { enteredWeightKg: weightKg, reps }, exercise);
      const res = persistNextState({ ...state, workoutLogs: nextLogs });
      if (!res.ok) return { ok: false, error: res.error };
      setBanner({ kind: 'success', text: 'Set updated and PRs recalculated.' });
      return { ok: true };
    },
    [state, persistNextState],
  );

  const removeLoggedSet = useCallback(
    (setId: string) => {
      const nextLogs = deleteSetLog(state.workoutLogs, setId);
      const res = persistNextState({ ...state, workoutLogs: nextLogs });
      if (!res.ok) return { ok: false, error: res.error };
      setBanner({ kind: 'warning', text: 'Set deleted and PRs recalculated.' });
      return { ok: true };
    },
    [state, persistNextState],
  );

  const saveQuickWeight = useCallback(
    (weightKg: number) => {
      const nextSaved = addSavedWeight(state.savedWeightsKg, weightKg);
      const res = persistNextState({ ...state, savedWeightsKg: nextSaved });
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [state, persistNextState],
  );

  const deleteQuickWeight = useCallback(
    (weightKg: number) => {
      const nextSaved = removeSavedWeight(state.savedWeightsKg, weightKg);
      const res = persistNextState({ ...state, savedWeightsKg: nextSaved });
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [state, persistNextState],
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      const mergedSettings: AppSettings = { ...state.settings, ...patch };
      if (patch.voiceCoachMode !== undefined) {
        mergedSettings.voiceCuesEnabled = patch.voiceCoachMode !== 'off';
        if (patch.voiceCoachMode === 'off') {
          voiceCoach.cancelAll();
        }
      }
      const nextState: AppState = {
        ...state,
        settings: mergedSettings,
      };
      const res = persistNextState(nextState);
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [state, persistNextState],
  );

  const exportBackup = useCallback(() => {
    const nowIso = new Date().toISOString();
    const updatedState: AppState = {
      ...state,
      lastBackupAtIso: nowIso,
      setsSinceBackup: 0,
    };
    const json = createBackupJson(updatedState, nowIso);
    const filename = `kineticforge-backup-${todayDateKey()}.json`;
    const res = persistNextState(updatedState);
    return {
      json,
      filename,
      persistOk: res.ok,
      error: res.ok ? undefined : res.error,
    };
  }, [state, persistNextState]);

  const previewBackup = useCallback((rawJson: string) => {
    return parseAndValidateBackup(rawJson);
  }, []);

  const applyBackupReplace = useCallback(
    (restoredState: AppState) => {
      const res = persistNextState(
        {
          ...restoredState,
          setsSinceBackup: 0,
        },
        { allowDuringCorruptRecovery: true },
      );
      if (!res.ok) return { ok: false, error: res.error };
      setCorruptDismissed(true);
      setPendingSet(null);
      setBanner({
        kind: 'success',
        text: `Restored ${restoredState.workoutLogs.length} workout sets from JSON backup.`,
      });
      return { ok: true };
    },
    [persistNextState],
  );

  const pinVaultClip = useCallback(
    async (id: string) => {
      await togglePinVaultClip(id);
      await refreshVault();
    },
    [refreshVault],
  );

  const removeVaultClip = useCallback(
    async (id: string) => {
      await deleteVaultClip(id);
      await refreshVault();
    },
    [refreshVault],
  );

  const value: AppStoreContextValue = {
    state,
    prMap,
    corruptRecovery: {
      recovered: corruptRecoveryActive,
      rawSnapshot: initialLoadRef.current.corruptRawSnapshot,
      dismiss: () => setCorruptDismissed(true),
    },
    backupReminder,
    updateGuard,
    isUpdateBlocked,
    isSavingSet,
    setGuardFlag,
    pendingSet,
    openPendingSet,
    updatePendingSet,
    discardPendingSet,
    confirmSavePendingSet,
    editLoggedSet,
    removeLoggedSet,
    saveQuickWeight,
    deleteQuickWeight,
    updateSettings,
    exportBackup,
    previewBackup,
    applyBackupReplace,
    vaultClips,
    vaultStorage,
    refreshVault,
    pinVaultClip,
    removeVaultClip,
    lastBanner,
    setBanner,
  };

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppStoreProvider');
  return ctx;
}
