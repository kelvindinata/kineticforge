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
  commitWorkoutLog,
  deleteMealLogWithTombstone,
  deleteMealPresetWithTombstone,
  deleteWorkoutLogWithTombstone,
  loadActiveSessionDraft,
  loadAllUserData,
  putCustomExercise,
  putCustomFood,
  putMealLog,
  putMealPreset,
  putWorkoutLog,
  putWorkoutSession,
  saveActiveSessionDraft,
  saveDocuments,
  saveEquipmentInventory,
  saveFullSnapshotToDB,
  upsertBodyMetrics,
  type DBWriteResult,
} from '../adapters/dataDB';
import {
  createBackupJson,
  loadPreferences,
  loadState,
  parseAndValidateBackup,
  PREFS_STORAGE_KEY,
  savePreferences,
  saveState,
  shouldShowBackupReminder,
  type LoadStateResult,
} from '../adapters/storageAdapter';
import {
  appStateToUserDataSnapshot,
  buildEquipmentInventoryFromLegacyPlan,
  ensureMigratedToIndexedDB,
  userDataSnapshotToAppState,
  type MigrationOutcome,
} from '../adapters/storageMigration';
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
import {
  SCHEMA_VERSION,
  type AppSettings,
  type AppState,
  type BackupPreview,
  type BodyMetricEntry,
  type FoodEntry,
  type FormAssessmentResult,
  type MealLogEntry,
  type MealPreset,
  type MealsState,
  type PlanState,
  type WorkoutSetLog,
  type ZeppState,
} from '../types/domain';
import {
  bumpSyncMetadata,
  createSyncMetadata,
  DEFAULT_OWNER_ID,
  type ActiveSessionDraft,
  type SetType,
  type TrackingCapability,
  type WorkoutSessionRecord,
} from '../types/telemetry';

export interface DataDBAdapter {
  commitWorkoutLog: typeof commitWorkoutLog;
  loadAllUserData: typeof loadAllUserData;
  saveFullSnapshotToDB: typeof saveFullSnapshotToDB;
  putWorkoutLog: typeof putWorkoutLog;
  deleteWorkoutLogWithTombstone: typeof deleteWorkoutLogWithTombstone;
  putWorkoutSession: typeof putWorkoutSession;
  saveActiveSessionDraft: typeof saveActiveSessionDraft;
  loadActiveSessionDraft: typeof loadActiveSessionDraft;
  putMealLog: typeof putMealLog;
  deleteMealLogWithTombstone: typeof deleteMealLogWithTombstone;
  putMealPreset: typeof putMealPreset;
  deleteMealPresetWithTombstone: typeof deleteMealPresetWithTombstone;
  putCustomFood: typeof putCustomFood;
  upsertBodyMetrics: typeof upsertBodyMetrics;
  putCustomExercise: typeof putCustomExercise;
  saveDocuments: typeof saveDocuments;
  saveEquipmentInventory: typeof saveEquipmentInventory;
}

const DEFAULT_DB_ADAPTER: DataDBAdapter = {
  commitWorkoutLog,
  loadAllUserData,
  saveFullSnapshotToDB,
  putWorkoutLog,
  deleteWorkoutLogWithTombstone,
  putWorkoutSession,
  saveActiveSessionDraft,
  loadActiveSessionDraft,
  putMealLog,
  deleteMealLogWithTombstone,
  putMealPreset,
  deleteMealPresetWithTombstone,
  putCustomFood,
  upsertBodyMetrics,
  putCustomExercise,
  saveDocuments,
  saveEquipmentInventory,
};

export interface PendingSetConfirmation {
  clientToken: string;
  exerciseId: string;
  enteredWeightRaw: string;
  reps: number;
  formAssessment?: FormAssessmentResult;
  vaultClipId?: string;
  vaultError?: string | null;
  saveError?: string | null;
  sessionId?: string;
  setType?: SetType;
  trackingMode?: TrackingCapability;
  startedAtIso?: string;
  endedAtIso?: string;
  setupDurationSec?: number | null;
  activeDurationSec?: number | null;
  pausedDurationSec?: number | null;
  restDurationSec?: number | null;
  interruptedDurationSec?: number | null;
  unknownElapsedSec?: number | null;
  targetDurationSec?: number | null;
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

export interface ResumedDraftTarget {
  exerciseId: string;
  nonce: number;
}

interface AppStoreContextValue {
  state: AppState;
  storageMode: 'indexeddb' | 'fallback_localstorage' | 'migrating';
  prMap: Record<string, ExercisePRSummary>;
  corruptRecovery: { recovered: boolean; rawSnapshot: string | null; dismiss: () => void };
  interruptedDraft: ActiveSessionDraft | null;
  resumedDraftTarget: ResumedDraftTarget | null;
  confirmResumeInterruptedDraft: () => Promise<void>;
  dismissInterruptedDraft: () => Promise<void>;
  persistActiveDraft: (draft: ActiveSessionDraft | null) => Promise<DBWriteResult>;
  saveWorkoutSession: (session: WorkoutSessionRecord) => Promise<DBWriteResult>;
  backupReminder: { show: boolean; reason: string | null };
  updateGuard: UpdateGuardState;
  isUpdateBlocked: boolean;
  isSavingSet: boolean;
  setGuardFlag: (
    patch: Partial<Omit<UpdateGuardState, 'hasPendingSetConfirmation' | 'isSavingSet'>>,
  ) => void;
  pendingSet: PendingSetConfirmation | null;
  openPendingSet: (draft: Omit<PendingSetConfirmation, 'saveError'>) => void;
  updatePendingSet: (patch: Partial<PendingSetConfirmation>) => void;
  discardPendingSet: () => void;
  confirmSavePendingSet: (weightKg: number, reps: number) => Promise<SavePendingResult>;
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
  previewBackup: (
    rawJson: string,
  ) => { ok: true; state: AppState; preview: BackupPreview } | { ok: false; error: string };
  applyBackupReplace: (restoredState: AppState) => Promise<{ ok: boolean; error?: string }>;
  vaultClips: VaultClipSummary[];
  vaultStorage: {
    usedBytes: number;
    quotaBytes: number | null;
    persisted: boolean | null;
    clipCount: number;
  };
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
  dbOverride,
}: {
  children: ReactNode;
  storageOverride?: Storage;
  dbOverride?: Partial<DataDBAdapter>;
}) {
  const db = useMemo<DataDBAdapter>(
    () => ({ ...DEFAULT_DB_ADAPTER, ...(dbOverride ?? {}) }),
    [dbOverride],
  );

  const initialLoadRef = useRef<LoadStateResult | null>(null);
  if (initialLoadRef.current === null) {
    const legacy = loadState(storageOverride);
    const storeRef =
      storageOverride ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    let initialSettings = legacy.state.settings;
    if (storeRef) {
      try {
        if (storeRef.getItem(PREFS_STORAGE_KEY)) {
          initialSettings = loadPreferences(storeRef).settings;
        }
      } catch {
        // ignore
      }
    }
    initialLoadRef.current = {
      ...legacy,
      state: {
        ...legacy.state,
        settings: initialSettings,
      },
    };
  }

  const [state, setState] = useState<AppState>(() => initialLoadRef.current!.state);
  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const [storageMode, setStorageMode] = useState<'indexeddb' | 'fallback_localstorage' | 'migrating'>(
    'migrating',
  );
  const storageModeRef = useRef<'indexeddb' | 'fallback_localstorage' | 'migrating'>('migrating');
  const migrationPromiseRef = useRef<Promise<MigrationOutcome> | null>(null);
  const hasUserMutationBeforeHydrationRef = useRef(false);

  const [corruptFromMigration, setCorruptFromMigration] = useState<{
    recovered: boolean;
    rawSnapshot: string | null;
  }>({
    recovered: initialLoadRef.current.recoveredFromCorruptData,
    rawSnapshot: initialLoadRef.current.corruptRawSnapshot,
  });
  const [corruptDismissed, setCorruptDismissed] = useState(false);

  const [interruptedDraft, setInterruptedDraft] = useState<ActiveSessionDraft | null>(null);
  const [resumedDraftTarget, setResumedDraftTarget] = useState<ResumedDraftTarget | null>(null);

  const [pendingSet, setPendingSet] = useState<PendingSetConfirmation | null>(null);
  const [activeQueue, setActiveQueue] = useState<ActiveWorkoutQueue | null>(null);
  const [isSavingSet, setIsSavingSet] = useState(false);
  const savingLockRef = useRef(false);
  const committedTokensRef = useRef<Set<string>>(new Set());
  const [lastBanner, setBanner] = useState<{
    kind: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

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

  // Run crash-safe startup migration & authoritative IndexedDB hydration
  useEffect(() => {
    let active = true;
    const ac = new AbortController();
    const p = ensureMigratedToIndexedDB({ storage: storageOverride, signal: ac.signal });
    migrationPromiseRef.current = p;

    void p.then(async (outcome) => {
      if (!active) return;

      if (outcome.recoveredFromCorruptData) {
        setCorruptFromMigration({
          recovered: true,
          rawSnapshot: outcome.corruptRawSnapshot,
        });
      }

      if (outcome.authoritativeSource === 'indexeddb') {
        storageModeRef.current = 'indexeddb';
        setStorageMode('indexeddb');

        const [loaded, draft] = await Promise.all([
          db.loadAllUserData(),
          db.loadActiveSessionDraft(),
        ]);
        if (!active) return;

        if (draft) {
          setInterruptedDraft(draft);
        }

        if (loaded.ok && !hasUserMutationBeforeHydrationRef.current) {
          const storeRef =
            storageOverride ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
          let effectiveSettings = stateRef.current.settings;
          if (storeRef) {
            try {
              if (storeRef.getItem(PREFS_STORAGE_KEY)) {
                effectiveSettings = loadPreferences(storeRef).settings;
              }
            } catch {
              // ignore
            }
          }
          const hydrated = userDataSnapshotToAppState(loaded.snapshot, effectiveSettings);
          stateRef.current = hydrated;
          setState(hydrated);
        }
      } else {
        storageModeRef.current = 'fallback_localstorage';
        setStorageMode('fallback_localstorage');
        if (outcome.status === 'idb_unavailable') {
          setBanner({
            kind: 'warning',
            text: 'IndexedDB is unavailable in this browser — using temporary localStorage fallback.',
          });
        }
      }
    });

    return () => {
      active = false;
      ac.abort();
    };
  }, [storageOverride, db]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-archetype', state.settings.archetype);
    }
  }, [state.settings.archetype]);

  const corruptRecoveryActive = corruptFromMigration.recovered && !corruptDismissed;

  const ensureMigrationSettled = useCallback(async () => {
    if (migrationPromiseRef.current) {
      const outcome = await migrationPromiseRef.current;
      if (outcome.authoritativeSource === 'indexeddb') {
        storageModeRef.current = 'indexeddb';
      } else {
        storageModeRef.current = 'fallback_localstorage';
      }
      return outcome;
    }
    return null;
  }, []);

  /**
   * Used for non-critical preference / secondary state mutations while preserving legacy
   * `localStorage['kineticforge_state_v1']` read-only once IndexedDB is authoritative.
   */
  const persistNextState = useCallback(
    (
      next: AppState,
      options?: {
        allowDuringCorruptRecovery?: boolean;
        onAsyncIDBWrite?: () => Promise<DBWriteResult>;
      },
    ): { ok: true } | { ok: false; error: string } => {
      if (corruptRecoveryActive && !options?.allowDuringCorruptRecovery) {
        const msg =
          'Corrupt local data was detected on startup. Download the raw recovery snapshot or dismiss the warning before saving new changes.';
        setBanner({ kind: 'error', text: msg });
        return { ok: false, error: msg };
      }

      hasUserMutationBeforeHydrationRef.current = true;

      if (storageModeRef.current === 'indexeddb') {
        stateRef.current = next;
        setState(next);
        if (options?.onAsyncIDBWrite) {
          void ensureMigrationSettled().then(async () => {
            const res = await options.onAsyncIDBWrite!();
            if (!res.ok) {
              setBanner({ kind: 'error', text: `IndexedDB save error (${res.error}).` });
            }
          });
        }
        return { ok: true };
      }

      if (storageModeRef.current === 'migrating' && options?.onAsyncIDBWrite) {
        stateRef.current = next;
        setState(next);
        void ensureMigrationSettled().then(async (outcome) => {
          if (outcome?.authoritativeSource === 'indexeddb') {
            const res = await options.onAsyncIDBWrite!();
            if (!res.ok) {
              setBanner({ kind: 'error', text: `IndexedDB save error (${res.error}).` });
            }
          } else {
            saveState(next, storageOverride);
          }
        });
        return { ok: true };
      }

      const res = saveState(next, storageOverride);
      if (!res.ok) {
        setBanner({ kind: 'error', text: `Local storage save failed (${res.error}).` });
        return res;
      }
      stateRef.current = next;
      setState(next);
      return { ok: true };
    },
    [storageOverride, corruptRecoveryActive, ensureMigrationSettled],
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

  const persistActiveDraft = useCallback(
    async (draft: ActiveSessionDraft | null): Promise<DBWriteResult> => {
      await ensureMigrationSettled();
      if (storageModeRef.current !== 'indexeddb') {
        return { ok: true };
      }
      return db.saveActiveSessionDraft(draft);
    },
    [db, ensureMigrationSettled],
  );

  const saveWorkoutSession = useCallback(
    async (session: WorkoutSessionRecord): Promise<DBWriteResult> => {
      await ensureMigrationSettled();
      setState((prev) => ({
        ...prev,
        workoutSessions: [
          session,
          ...(prev.workoutSessions ?? []).filter((s) => s.id !== session.id),
        ],
      }));
      if (storageModeRef.current !== 'indexeddb') {
        return { ok: true };
      }
      return db.putWorkoutSession(session);
    },
    [db, ensureMigrationSettled],
  );

  const confirmResumeInterruptedDraft = useCallback(async () => {
    const draft = interruptedDraft;
    if (!draft) return;

    // Never auto-start camera, mic, video recording, or rep tracking
    if (draft.queueSnapshot && draft.queueSnapshot.itemExerciseIds.length > 0) {
      const available = getAllAvailableExercises(stateRef.current.plan);
      const resolvedItems: ResolvedPlanExercise[] = draft.queueSnapshot.itemExerciseIds
        .map((id) => available.find((ex) => ex.id === id))
        .filter((ex): ex is NonNullable<typeof ex> => Boolean(ex))
        .map((ex) => ({
          originalId: ex.id,
          exercise: ex,
          targetSets: ex.defaultSets,
          targetReps: ex.defaultReps,
          restSeconds: ex.defaultRestSec,
          swappedReason: null,
          progressionTip: null,
        }));

      if (resolvedItems.length > 0) {
        setActiveQueue({
          dateKey: draft.queueSnapshot.dateKey,
          focusLabel: draft.queueSnapshot.focusLabel,
          items: resolvedItems,
          warmUp: [],
          cooldown: [],
          stage: draft.queueSnapshot.stage,
          routineStepIndex: 0,
          currentIndex: Math.min(draft.queueSnapshot.currentIndex, resolvedItems.length - 1),
          completedSetsByIndex: draft.queueSnapshot.completedSetsByIndex,
        });
      }
    }

    setResumedDraftTarget({ exerciseId: draft.exerciseId, nonce: Date.now() });
    setInterruptedDraft(null);
    await db.saveActiveSessionDraft(null);
    setBanner({
      kind: 'success',
      text: `Restored ${draft.exerciseName} cleanly. Camera and rep tracking remain off until you start.`,
    });
  }, [interruptedDraft, db]);

  const dismissInterruptedDraft = useCallback(async () => {
    setInterruptedDraft(null);
    await db.saveActiveSessionDraft(null);
  }, [db]);

  const confirmSavePendingSet = useCallback(
    async (weightKg: number, reps: number): Promise<SavePendingResult> => {
      if (!pendingSet || isSavingSet || savingLockRef.current) {
        return { ok: false, error: 'No pending set to save.' };
      }
      if (committedTokensRef.current.has(pendingSet.clientToken)) {
        return { ok: true, duplicateIgnored: true };
      }
      const currentState = stateRef.current;
      const allExercises = getAllAvailableExercises(currentState.plan);
      const exercise = allExercises.find((e) => e.id === pendingSet.exerciseId);
      if (!exercise) {
        return { ok: false, error: 'Unknown exercise.' };
      }
      if (!Number.isFinite(reps) || reps < 1) {
        return { ok: false, error: 'Reps must be at least 1.' };
      }
      if (corruptRecoveryActive) {
        const msg =
          'Corrupt local data was detected on startup. Download the raw recovery snapshot or dismiss the warning before saving new changes.';
        setBanner({ kind: 'error', text: msg });
        return { ok: false, error: msg };
      }

      // Synchronous re-entrancy lock BEFORE awaiting anything so double-taps are blocked
      savingLockRef.current = true;
      setIsSavingSet(true);
      try {
        await ensureMigrationSettled();

        const now = new Date();
        const nowIso = now.toISOString();
        const id = `set_${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`;
        const metrics = computeSetMetrics(exercise, weightKg, reps);
        const sync = createSyncMetadata(id, nowIso, SCHEMA_VERSION, DEFAULT_OWNER_ID);

        const candidate: WorkoutSetLog = {
          id,
          clientToken: pendingSet.clientToken,
          timestampIso: nowIso,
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
          ownerId: sync.ownerId,
          createdAtIso: sync.createdAtIso,
          updatedAtIso: sync.updatedAtIso,
          revision: sync.revision,
          deletedAtIso: sync.deletedAtIso,
          schemaVersion: sync.schemaVersion,
          sessionId: pendingSet.sessionId,
          setType: pendingSet.setType ?? 'working',
          trackingMode:
            pendingSet.trackingMode ??
            (exercise.formScoringEnabled ? 'pose_ai' : 'manual_reps_weight'),
          startedAtIso: pendingSet.startedAtIso,
          endedAtIso: pendingSet.endedAtIso,
          setupDurationSec: pendingSet.setupDurationSec,
          activeDurationSec: pendingSet.activeDurationSec,
          pausedDurationSec: pendingSet.pausedDurationSec,
          restDurationSec: pendingSet.restDurationSec,
          interruptedDurationSec: pendingSet.interruptedDurationSec,
          unknownElapsedSec: pendingSet.unknownElapsedSec,
          targetDurationSec: pendingSet.targetDurationSec,
        };

        let committed = commitSetLog(currentState.workoutLogs, candidate);
        if (committed.duplicateIgnored) {
          committedTokensRef.current.add(pendingSet.clientToken);
          setPendingSet(null);
          return { ok: true, duplicateIgnored: true };
        }

        const nextLastUsed = {
          ...currentState.lastUsedWeightsKg,
          [exercise.id]: weightKg,
        };
        const nextSetsSinceBackup = currentState.setsSinceBackup + 1;

        let nextState: AppState = {
          ...currentState,
          workoutLogs: committed.nextLogs,
          lastUsedWeightsKg: nextLastUsed,
          setsSinceBackup: nextSetsSinceBackup,
        };

        hasUserMutationBeforeHydrationRef.current = true;

        // Durable persistence BEFORE UI confirmation (Safeguard #5)
        if (storageModeRef.current === 'indexeddb') {
          const result = await db.commitWorkoutLog(candidate, {
            savedWeights: {
              savedWeightsKg: currentState.savedWeightsKg,
              lastUsedWeightsKg: currentState.lastUsedWeightsKg,
            },
            backupStatus: {
              lastBackupAtIso: currentState.lastBackupAtIso,
              setsSinceBackup: currentState.setsSinceBackup,
            },
          });
          if (!result.ok) {
            const errMsg = `Could not save workout locally (${result.error}). Your set is still open — free storage or retry.`;
            setPendingSet((prev) => (prev ? { ...prev, saveError: errMsg } : prev));
            setBanner({ kind: 'error', text: errMsg });
            return { ok: false, error: errMsg };
          }
          // Reconcile with the canonical row returned by the atomic transaction.
          const latest = stateRef.current;
          committed = commitSetLog(latest.workoutLogs, result.record);
          nextState = {
            ...latest,
            workoutLogs: committed.nextLogs,
            ...result.savedWeights,
            ...result.backupStatus,
          };
          if (result.duplicateIgnored) {
            stateRef.current = nextState;
            setState(nextState);
            committedTokensRef.current.add(pendingSet.clientToken);
            setPendingSet(null);
            return { ok: true, duplicateIgnored: true };
          }
        } else {
          const legacySave = saveState(nextState, storageOverride);
          if (!legacySave.ok) {
            const errMsg = `Could not save workout locally (${legacySave.error}). Your set is still open — free storage or retry.`;
            setPendingSet((prev) => (prev ? { ...prev, saveError: errMsg } : prev));
            setBanner({ kind: 'error', text: errMsg });
            return { ok: false, error: errMsg };
          }
        }

        // Only update UI state & show success confirmation AFTER durable persistence succeeds
        stateRef.current = nextState;
        setState(nextState);
        committedTokensRef.current.add(pendingSet.clientToken);
        setPendingSet(null);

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
    [pendingSet, isSavingSet, corruptRecoveryActive, ensureMigrationSettled, db, storageOverride],
  );

  const editLoggedSet = useCallback(
    (setId: string, weightKg: number, reps: number) => {
      const current = stateRef.current;
      const existing = current.workoutLogs.find((l) => l.id === setId);
      if (!existing) return { ok: false, error: 'Set not found.' };
      const exercise = getAllAvailableExercises(current.plan).find(
        (e) => e.id === existing.exerciseId,
      );
      if (!exercise) return { ok: false, error: 'Exercise not found.' };
      const nowIso = new Date().toISOString();
      const updatedLogs = updateSetLog(
        current.workoutLogs,
        setId,
        { enteredWeightKg: weightKg, reps },
        exercise,
      ).map((l) => (l.id === setId ? bumpSyncMetadata(l, l.id, nowIso) : l));
      const updatedRecord = updatedLogs.find((l) => l.id === setId);

      const res = persistNextState(
        { ...current, workoutLogs: updatedLogs },
        {
          onAsyncIDBWrite: updatedRecord
            ? () => db.putWorkoutLog(updatedRecord)
            : undefined,
        },
      );
      if (!res.ok) return { ok: false, error: res.error };
      setBanner({ kind: 'success', text: 'Set updated and PRs recalculated.' });
      return { ok: true };
    },
    [persistNextState, db],
  );

  const removeLoggedSet = useCallback(
    (setId: string) => {
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const nextLogs = deleteSetLog(current.workoutLogs, setId);
      const res = persistNextState(
        { ...current, workoutLogs: nextLogs },
        {
          onAsyncIDBWrite: () => db.deleteWorkoutLogWithTombstone(setId, nowIso),
        },
      );
      if (!res.ok) return { ok: false, error: res.error };
      setBanner({ kind: 'warning', text: 'Set deleted and PRs recalculated.' });
      return { ok: true };
    },
    [persistNextState, db],
  );

  const saveQuickWeight = useCallback(
    (weightKg: number) => {
      const current = stateRef.current;
      const nextSaved = addSavedWeight(current.savedWeightsKg, weightKg);
      const res = persistNextState(
        { ...current, savedWeightsKg: nextSaved },
        {
          onAsyncIDBWrite: () =>
            db.saveDocuments({
              savedWeights: {
                savedWeightsKg: nextSaved,
                lastUsedWeightsKg: current.lastUsedWeightsKg,
              },
            }),
        },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const deleteQuickWeight = useCallback(
    (weightKg: number) => {
      const current = stateRef.current;
      const nextSaved = removeSavedWeight(current.savedWeightsKg, weightKg);
      const res = persistNextState(
        { ...current, savedWeightsKg: nextSaved },
        {
          onAsyncIDBWrite: () =>
            db.saveDocuments({
              savedWeights: {
                savedWeightsKg: nextSaved,
                lastUsedWeightsKg: current.lastUsedWeightsKg,
              },
            }),
        },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      const current = stateRef.current;
      const mergedSettings: AppSettings = { ...current.settings, ...patch };
      if (patch.voiceCoachMode !== undefined) {
        mergedSettings.voiceCuesEnabled = patch.voiceCoachMode !== 'off';
        if (patch.voiceCoachMode === 'off') {
          voiceCoach.cancelAll();
        }
      }
      const prefRes = savePreferences({ settings: mergedSettings }, storageOverride);
      if (!prefRes.ok) {
        setBanner({ kind: 'error', text: `Could not save preferences (${prefRes.error}).` });
        return { ok: false, error: prefRes.error };
      }
      const nextState: AppState = {
        ...current,
        settings: mergedSettings,
      };
      const res = persistNextState(nextState);
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, storageOverride],
  );

  const updatePlan = useCallback(
    (updater: (prev: PlanState) => PlanState) => {
      const current = stateRef.current;
      const nextPlan = updater(current.plan);
      const { customExercises, ...planConfig } = nextPlan;
      const nowIso = new Date().toISOString();
      const inv = buildEquipmentInventoryFromLegacyPlan(
        nextPlan,
        current.savedWeightsKg,
        nowIso,
      );
      const res = persistNextState(
        { ...current, plan: nextPlan, equipmentInventory: inv },
        {
          onAsyncIDBWrite: async () => {
            const r1 = await db.saveDocuments({ planConfig }, { customExercises });
            if (!r1.ok) return r1;
            return db.saveEquipmentInventory(inv);
          },
        },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const updateMeals = useCallback(
    (updater: (prev: MealsState) => MealsState) => {
      const current = stateRef.current;
      const nextMeals = updater(current.meals);
      const { customFoods, presets, logs, ...mealsConfig } = nextMeals;
      const res = persistNextState(
        { ...current, meals: nextMeals },
        {
          onAsyncIDBWrite: () =>
            db.saveDocuments({ mealsConfig }, { customFoods, mealPresets: presets, mealLogs: logs }),
        },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const addMealLog = useCallback(
    (entry: Omit<MealLogEntry, 'id' | 'timestampIso'>) => {
      const current = stateRef.current;
      const now = new Date();
      const nowIso = now.toISOString();
      const id = `meal_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`;
      const sync = createSyncMetadata(id, nowIso, SCHEMA_VERSION, DEFAULT_OWNER_ID);
      const full: MealLogEntry = {
        ...entry,
        ...sync,
        timestampIso: nowIso,
      };
      const nextMeals: MealsState = { ...current.meals, logs: [full, ...current.meals.logs] };
      const res = persistNextState(
        { ...current, meals: nextMeals },
        { onAsyncIDBWrite: () => db.putMealLog(full) },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const deleteMealLog = useCallback(
    (id: string) => {
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const nextMeals: MealsState = {
        ...current.meals,
        logs: current.meals.logs.filter((l) => l.id !== id),
      };
      const res = persistNextState(
        { ...current, meals: nextMeals },
        { onAsyncIDBWrite: () => db.deleteMealLogWithTombstone(id, nowIso) },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const addCustomFood = useCallback(
    (food: FoodEntry) => {
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const stamped: FoodEntry = {
        ...createSyncMetadata(food.id, nowIso, SCHEMA_VERSION, DEFAULT_OWNER_ID),
        ...food,
      };
      const nextMeals: MealsState = {
        ...current.meals,
        customFoods: [stamped, ...current.meals.customFoods.filter((f) => f.id !== food.id)],
      };
      const res = persistNextState(
        { ...current, meals: nextMeals },
        { onAsyncIDBWrite: () => db.putCustomFood(stamped) },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const addMealPreset = useCallback(
    (preset: MealPreset) => {
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const stamped: MealPreset = {
        ...createSyncMetadata(preset.id, nowIso, SCHEMA_VERSION, DEFAULT_OWNER_ID),
        ...preset,
      };
      const nextMeals: MealsState = {
        ...current.meals,
        presets: [stamped, ...current.meals.presets.filter((p) => p.id !== preset.id)],
      };
      const res = persistNextState(
        { ...current, meals: nextMeals },
        { onAsyncIDBWrite: () => db.putMealPreset(stamped) },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const deleteMealPreset = useCallback(
    (id: string) => {
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const nextMeals: MealsState = {
        ...current.meals,
        presets: current.meals.presets.filter((p) => p.id !== id),
      };
      const res = persistNextState(
        { ...current, meals: nextMeals },
        { onAsyncIDBWrite: () => db.deleteMealPresetWithTombstone(id, nowIso) },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const updateZepp = useCallback(
    (updater: (prev: ZeppState) => ZeppState) => {
      const current = stateRef.current;
      const nextZepp = updater(current.zepp);
      const { entries, ...zeppConfig } = nextZepp;
      const res = persistNextState(
        { ...current, zepp: nextZepp },
        { onAsyncIDBWrite: () => db.saveDocuments({ zeppConfig }, { zeppEntries: entries }) },
      );
      return res.ok ? { ok: true } : { ok: false, error: res.error };
    },
    [persistNextState, db],
  );

  const importBodyMetrics = useCallback(
    (entries: BodyMetricEntry[], detectedHeightCm?: number | null) => {
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const stampedEntries = entries.map((e) => ({
        ...createSyncMetadata(e.id, nowIso, SCHEMA_VERSION, DEFAULT_OWNER_ID),
        ...e,
      }));
      const merged = mergeBodyMetrics(current.zepp.entries, stampedEntries);
      const nextHeight = current.zepp.heightCm ?? detectedHeightCm ?? null;
      const nextZepp: ZeppState = {
        ...current.zepp,
        heightCm: nextHeight,
        entries: merged.entries,
      };
      const { entries: _entries, ...zeppConfig } = nextZepp;
      void _entries;
      const res = persistNextState(
        { ...current, zepp: nextZepp },
        {
          onAsyncIDBWrite: async () => {
            const r1 = await db.upsertBodyMetrics(stampedEntries);
            if (!r1.ok) return r1;
            return db.saveDocuments({ zeppConfig });
          },
        },
      );
      if (!res.ok) {
        return { ok: false, addedCount: 0, duplicateCount: 0, error: res.error };
      }
      return { ok: true, addedCount: merged.addedCount, duplicateCount: merged.duplicateCount };
    },
    [persistNextState, db],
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
      const steps =
        prev.stage === 'warmup' ? prev.warmUp : prev.stage === 'cooldown' ? prev.cooldown : [];
      if (steps.length === 0) return prev;
      const clamped = Math.max(0, Math.min(steps.length - 1, index));
      return { ...prev, routineStepIndex: clamped };
    });
  }, []);

  const clearWorkoutQueue = useCallback(() => {
    setActiveQueue(null);
  }, []);

  const exportBackup = useCallback(() => {
    const current = stateRef.current;
    const nowIso = new Date().toISOString();
    const updatedState: AppState = {
      ...current,
      lastBackupAtIso: nowIso,
      setsSinceBackup: 0,
    };
    const json = createBackupJson(updatedState, nowIso);
    const filename = `kineticforge-backup-${todayDateKey()}.json`;
    const res = persistNextState(updatedState, {
      onAsyncIDBWrite: () =>
        db.saveDocuments({
          backupStatus: { lastBackupAtIso: nowIso, setsSinceBackup: 0 },
        }),
    });
    return {
      json,
      filename,
      persistOk: res.ok,
      error: res.ok ? undefined : res.error,
    };
  }, [persistNextState, db]);

  const previewBackup = useCallback((rawJson: string) => parseAndValidateBackup(rawJson), []);

  const applyBackupReplace = useCallback(
    async (restoredState: AppState): Promise<{ ok: boolean; error?: string }> => {
      await ensureMigrationSettled();
      const nowIso = new Date().toISOString();
      const nextState: AppState = {
        ...restoredState,
        schemaVersion: SCHEMA_VERSION,
        setsSinceBackup: 0,
      };
      hasUserMutationBeforeHydrationRef.current = true;

      if (storageModeRef.current === 'indexeddb') {
        const snapshot = appStateToUserDataSnapshot(nextState, nowIso);
        const writeRes = await db.saveFullSnapshotToDB(snapshot, { clearExisting: true });
        if (!writeRes.ok) {
          setBanner({ kind: 'error', text: `Failed to restore backup (${writeRes.error}).` });
          return { ok: false, error: writeRes.error };
        }
        savePreferences({ settings: nextState.settings }, storageOverride);
      } else {
        const legacyRes = saveState(nextState, storageOverride);
        if (!legacyRes.ok) {
          return { ok: false, error: legacyRes.error };
        }
        savePreferences({ settings: nextState.settings }, storageOverride);
      }

      stateRef.current = nextState;
      setState(nextState);
      setCorruptDismissed(true);
      setPendingSet(null);
      setActiveQueue(null);
      setInterruptedDraft(null);
      committedTokensRef.current.clear();
      setBanner({
        kind: 'success',
        text: `Restored ${nextState.workoutLogs.length} sets, ${nextState.meals.logs.length} meals, and ${nextState.zepp.entries.length} weigh-ins.`,
      });
      return { ok: true };
    },
    [ensureMigrationSettled, db, storageOverride],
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
    storageMode,
    prMap,
    corruptRecovery: {
      recovered: corruptRecoveryActive,
      rawSnapshot: corruptFromMigration.rawSnapshot,
      dismiss: () => setCorruptDismissed(true),
    },
    interruptedDraft,
    resumedDraftTarget,
    confirmResumeInterruptedDraft,
    dismissInterruptedDraft,
    persistActiveDraft,
    saveWorkoutSession,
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
