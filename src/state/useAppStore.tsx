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
import type { RoutineStep } from '../data/routines';
import { getAllAvailableExercises, type ResolvedPlanExercise } from '../engines/planEngine';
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
import { mergeBodyMetrics } from '../engines/zeppImporter';
import type {
  AppSettings,
  AppState,
  BackupPreview,
  BodyMetricEntry,
  FoodEntry,
  FormAssessmentResult,
  MealLogEntry,
  MealPreset,
  MealsState,
  PlanState,
  WorkoutSetLog,
  ZeppState,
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

export type WorkoutQueueStage = 'warmup' | 'main' | 'cooldown' | 'done';

export interface ActiveWorkoutQueue {
  dateKey: string;
  focusLabel: string;
  items: ResolvedPlanExercise[];
  warmUp: RoutineStep[];
  cooldown: RoutineStep[];
  stage: WorkoutQueueStage;
  routineStepIndex: number;
  currentIndex: number;
  completedSetsByIndex: Record<number, number>;
}

export interface StartWorkoutQueueInput {
  dateKey: string;
  focusLabel: string;
  items: ResolvedPlanExercise[];
  warmUp?: RoutineStep[];
  cooldown?: RoutineStep[];
  initialStage?: WorkoutQueueStage;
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
  updatePlan: (updater: (prev: PlanState) => PlanState) => { ok: boolean; error?: string };
  updateMeals: (updater: (prev: MealsState) => MealsState) => { ok: boolean; error?: string };
  addMealLog: (entry: Omit<MealLogEntry, 'id' | 'timestampIso'>) => { ok: boolean; error?: string };
  deleteMealLog: (id: string) => { ok: boolean; error?: string };
  addCustomFood: (food: FoodEntry) => { ok: boolean; error?: string };
  addMealPreset: (preset: MealPreset) => { ok: boolean; error?: string };
  deleteMealPreset: (id: string) => { ok: boolean; error?: string };
  updateZepp: (updater: (prev: ZeppState) => ZeppState) => { ok: boolean; error?: string };
  importBodyMetrics: (
    entries: BodyMetricEntry[],
    detectedHeightCm?: number | null,
  ) => { ok: boolean; addedCount: number; duplicateCount: number; error?: string };
  activeQueue: ActiveWorkoutQueue | null;
  startWorkoutQueue: (queue: StartWorkoutQueueInput) => void;
  setQueueIndex: (index: number) => void;
  setQueueStage: (stage: WorkoutQueueStage) => void;
  setRoutineStepIndex: (index: number) => void;
  clearWorkoutQueue: () => void;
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

export function todayDateKey(date = new Date()): string {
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
  const [activeQueue, setActiveQueue] = useState<ActiveWorkoutQueue | null>(null);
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
      const allExercises = getAllAvailableExercises(state.plan);
      const exercise = allExercises.find((e) => e.id === pendingSet.exerciseId);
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
          const errMsg = `Could not save workout locally (${persisted.error}). Your set is still open — free storage or retry.`;
          setPendingSet((prev) => (prev ? { ...prev, saveError: errMsg } : prev));
          setBanner({ kind: 'error', text: errMsg });
          return { ok: false, error: errMsg };
        }

        committedTokensRef.current.add(pendingSet.clientToken);
        setPendingSet(null);

        // Advance active daily workout queue automatically if this set matches the active queue exercise
        setActiveQueue((prev) => {
          if (!prev) return prev;
          const activeItem = prev.items[prev.currentIndex];
          if (!activeItem || activeItem.exercise.id !== exercise.id) return prev;
          const nextDone = (prev.completedSetsByIndex[prev.currentIndex] ?? 0) + 1;
          const nextCompleted = { ...prev.completedSetsByIndex, [prev.currentIndex]: nextDone };
          const finishedExercise = nextDone >= activeItem.targetSets;
          const hasNextExercise = prev.currentIndex < prev.items.length - 1;
          if (finishedExercise && hasNextExercise) {
            return {
              ...prev,
              completedSetsByIndex: nextCompleted,
              currentIndex: prev.currentIndex + 1,
            };
          }
          if (finishedExercise && !hasNextExercise) {
            return {
              ...prev,
              completedSetsByIndex: nextCompleted,
              stage: prev.cooldown.length > 0 ? 'cooldown' : 'done',
              routineStepIndex: 0,
            };
          }
          return {
            ...prev,
            completedSetsByIndex: nextCompleted,
          };
        });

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
      const exercise = getAllAvailableExercises(state.plan).find((e) => e.id === existing.exerciseId);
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

  const updatePlan = useCallback(
    (updater: (prev: PlanState) => PlanState) => {
      const nextPlan = updater(state.plan);
      const res = persistNextState({ ...state, plan: nextPlan });
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [state, persistNextState],
  );

  const updateMeals = useCallback(
    (updater: (prev: MealsState) => MealsState) => {
      const nextMeals = updater(state.meals);
      const res = persistNextState({ ...state, meals: nextMeals });
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [state, persistNextState],
  );

  const addMealLog = useCallback(
    (entry: Omit<MealLogEntry, 'id' | 'timestampIso'>) => {
      const now = new Date();
      const full: MealLogEntry = {
        ...entry,
        id: `meal_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
        timestampIso: now.toISOString(),
      };
      return updateMeals((prev) => ({ ...prev, logs: [full, ...prev.logs] }));
    },
    [updateMeals],
  );

  const deleteMealLog = useCallback(
    (id: string) => updateMeals((prev) => ({ ...prev, logs: prev.logs.filter((l) => l.id !== id) })),
    [updateMeals],
  );

  const addCustomFood = useCallback(
    (food: FoodEntry) =>
      updateMeals((prev) => ({
        ...prev,
        customFoods: [food, ...prev.customFoods.filter((f) => f.id !== food.id)],
      })),
    [updateMeals],
  );

  const addMealPreset = useCallback(
    (preset: MealPreset) =>
      updateMeals((prev) => ({
        ...prev,
        presets: [preset, ...prev.presets.filter((p) => p.id !== preset.id)],
      })),
    [updateMeals],
  );

  const deleteMealPreset = useCallback(
    (id: string) => updateMeals((prev) => ({ ...prev, presets: prev.presets.filter((p) => p.id !== id) })),
    [updateMeals],
  );

  const updateZepp = useCallback(
    (updater: (prev: ZeppState) => ZeppState) => {
      const nextZepp = updater(state.zepp);
      const res = persistNextState({ ...state, zepp: nextZepp });
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [state, persistNextState],
  );

  const importBodyMetrics = useCallback(
    (entries: BodyMetricEntry[], detectedHeightCm?: number | null) => {
      const merged = mergeBodyMetrics(state.zepp.entries, entries);
      const nextHeight = state.zepp.heightCm ?? detectedHeightCm ?? null;
      const nextZepp: ZeppState = {
        ...state.zepp,
        heightCm: nextHeight,
        entries: merged.entries,
      };
      const res = persistNextState({ ...state, zepp: nextZepp });
      if (!res.ok) {
        return { ok: false, addedCount: 0, duplicateCount: 0, error: res.error };
      }
      return { ok: true, addedCount: merged.addedCount, duplicateCount: merged.duplicateCount };
    },
    [state, persistNextState],
  );

  const startWorkoutQueue = useCallback((queue: StartWorkoutQueueInput) => {
    const warmUp = queue.warmUp ?? [];
    const cooldown = queue.cooldown ?? [];
    const stage: WorkoutQueueStage =
      queue.initialStage ?? (warmUp.length > 0 ? 'warmup' : 'main');
    setActiveQueue({
      dateKey: queue.dateKey,
      focusLabel: queue.focusLabel,
      items: queue.items,
      warmUp,
      cooldown,
      stage,
      routineStepIndex: 0,
      currentIndex: 0,
      completedSetsByIndex: {},
    });
  }, []);

  const setQueueIndex = useCallback((index: number) => {
    setActiveQueue((prev) => {
      if (!prev) return prev;
      const clamped = Math.max(0, Math.min(prev.items.length - 1, index));
      return { ...prev, stage: 'main', currentIndex: clamped };
    });
  }, []);

  const setQueueStage = useCallback((stage: WorkoutQueueStage) => {
    setActiveQueue((prev) => {
      if (!prev) return prev;
      return { ...prev, stage, routineStepIndex: 0 };
    });
  }, []);

  const setRoutineStepIndex = useCallback((index: number) => {
    setActiveQueue((prev) => {
      if (!prev) return prev;
      const steps = prev.stage === 'warmup' ? prev.warmUp : prev.stage === 'cooldown' ? prev.cooldown : [];
      if (steps.length === 0) return prev;
      const clamped = Math.max(0, Math.min(steps.length - 1, index));
      return { ...prev, routineStepIndex: clamped };
    });
  }, []);

  const clearWorkoutQueue = useCallback(() => {
    setActiveQueue(null);
  }, []);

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

  const previewBackup = useCallback((rawJson: string) => parseAndValidateBackup(rawJson), []);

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
      setActiveQueue(null);
      setBanner({
        kind: 'success',
        text: `Restored ${restoredState.workoutLogs.length} sets, ${restoredState.meals.logs.length} meals, and ${restoredState.zepp.entries.length} weigh-ins.`,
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
    updatePlan,
    updateMeals,
    addMealLog,
    deleteMealLog,
    addCustomFood,
    addMealPreset,
    deleteMealPreset,
    updateZepp,
    importBodyMetrics,
    activeQueue,
    startWorkoutQueue,
    setQueueIndex,
    setQueueStage,
    setRoutineStepIndex,
    clearWorkoutQueue,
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
