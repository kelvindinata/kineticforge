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
import type { CameraZone } from '../data/circuitPool';
import type { ExerciseDefinition } from '../data/exercises';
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
  createDefaultState,
  parseAndValidateBackup,
  PREFS_STORAGE_KEY,
  savePreferences,

  shouldShowBackupReminder,

} from '../adapters/storageAdapter';
import {
  appStateToUserDataSnapshot,
  buildEquipmentInventoryFromLegacyPlan,
  ensureMigratedToIndexedDB,
  userDataSnapshotToAppState,
  computeSnapshotChecksums,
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
import { reconcileSession } from '../engines/sessionTelemetry';
import { mergeBodyMetrics } from '../engines/zeppImporter';
import {
  computeProgressionSummary,
  createDefaultProgressionState,
  upsertGoalSnapshot,
} from '../engines/progressionEngine';
import type { ProgressionState, ProgressionSummary, RecoverySessionLog } from '../types/progression';
import {
  isCloudSyncConfigured,
  signInWithGoogle,
  signOutCloud,
  subscribeCloudAuth,
  syncSnapshotWithCloud,
  type CloudSyncStatus,
  type CloudUserSummary,
} from '../adapters/cloudSync';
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
  type RepConfidence,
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
  followAlong?: boolean;
  timedPilot?: boolean;
  circuitMode?: boolean;
  cameraEnabled?: boolean;
  waterBreakAfterIndex?: number | null;
  blockLabelsByIndex?: string[];
  cameraZonesByIndex?: CameraZone[];
  sessionSetIds?: string[];
  sessionId: string;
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

export interface CircuitIntervalCommitInput {
  exercise: ExerciseDefinition;
  sessionId: string;
  dateKey: string;
  enteredWeightKg: number;
  reps: number;
  repConfidence: RepConfidence;
  workSec: number;
  activeDurationSec: number;
  restDurationSec?: number | null;
  pausedDurationSec?: number | null;
  formAssessment?: FormAssessmentResult;
  advanceQueue?: boolean;
}

export interface StartWorkoutQueueInput {
  followAlong?: boolean;
  timedPilot?: boolean;
  circuitMode?: boolean;
  cameraEnabled?: boolean;
  waterBreakAfterIndex?: number | null;
  blockLabelsByIndex?: string[];
  cameraZonesByIndex?: CameraZone[];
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
  draft: ActiveSessionDraft;
}

interface AppStoreContextValue {
  state: AppState;
  storageMode: 'indexeddb' | 'recovery' | 'migrating';
  prMap: Record<string, ExercisePRSummary>;
  corruptRecovery: { recovered: boolean; rawSnapshot: string | null; dismiss: () => void };
  interruptedDraft: ActiveSessionDraft | null;
  resumedDraftTarget: ResumedDraftTarget | null;
  requestedExerciseTarget: { exerciseId: string; nonce: number } | null;
  selectTrainExercise: (exerciseId: string) => void;
  confirmResumeInterruptedDraft: () => Promise<void>;
  dismissInterruptedDraft: () => Promise<void>;
  persistActiveDraft: (draft: ActiveSessionDraft | null) => Promise<DBWriteResult>;

  backupReminder: { show: boolean; reason: string | null };
  updateGuard: UpdateGuardState;
  isUpdateBlocked: boolean;
  isSavingSet: boolean;
  setGuardFlag: (
    patch: Partial<Omit<UpdateGuardState, 'hasPendingSetConfirmation' | 'isSavingSet'>>,
  ) => void;
  pendingSet: PendingSetConfirmation | null;
  openPendingSet: (draft: Omit<PendingSetConfirmation, 'saveError'>, source?: ActiveSessionDraft) => void;
  updatePendingSet: (patch: Partial<PendingSetConfirmation>) => void;
  discardPendingSet: () => void;
  confirmSavePendingSet: (weightKg: number, reps: number) => Promise<SavePendingResult>;
  commitCircuitIntervalLog: (
    input: CircuitIntervalCommitInput,
  ) => Promise<{ ok: boolean; record?: WorkoutSetLog; error?: string }>;
  recordRest: (token: string, seconds: number) => void;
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
  setQueueCameraEnabled: (enabled: boolean) => void;
  setRoutineStepIndex: (index: number) => void;
  clearWorkoutQueue: () => void;
  exportBackup: () => Promise<{ json: string; filename: string; persistOk: boolean; error?: string }>;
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
  progressionSummary: ProgressionSummary;
  updateGoalTargets: (dailyWorkingSetsTarget: number, weeklyWorkoutDaysTarget: number) => { ok: boolean; error?: string };
  logRecoverySession: (kind: RecoverySessionLog['kind'], durationSec?: number) => { ok: boolean; error?: string };
  cloudSync: {
    configured: boolean;
    status: CloudSyncStatus;
    user: CloudUserSummary | null;
    lastSyncedAtIso: string | null;
    error: string | null;
  };
  signInCloud: () => Promise<{ ok: boolean; error?: string }>;
  signOutCloudAccount: () => Promise<void>;
  syncNow: () => Promise<{ ok: boolean; error?: string }>;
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

  const [state, setState] = useState<AppState>(createDefaultState);
  const [bootError, setBootError] = useState('');
  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const [storageMode, setStorageMode] = useState<'indexeddb' | 'recovery' | 'migrating'>(
    'migrating',
  );
  const writes = useRef(Promise.resolve());
  const enqueue = useCallback(<T,>(work: () => Promise<T>) => {
    const next = writes.current.then(work);
    writes.current = next.then(() => undefined, () => undefined);
    return next;
  }, []);

  const [corruptFromMigration, setCorruptFromMigration] = useState<{
    recovered: boolean;
    rawSnapshot: string | null;
  }>({
    recovered: false,
    rawSnapshot: null,
  });
  const [corruptDismissed, setCorruptDismissed] = useState(false);

  const [interruptedDraft, setInterruptedDraft] = useState<ActiveSessionDraft | null>(null);
  const [resumedDraftTarget, setResumedDraftTarget] = useState<ResumedDraftTarget | null>(null);
  const [requestedExerciseTarget, setRequestedExerciseTarget] = useState<{
    exerciseId: string;
    nonce: number;
  } | null>(null);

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
    void (async () => {
      const outcome = await ensureMigratedToIndexedDB({ storage: storageOverride, signal: ac.signal });
      if (!active) return;
      if (outcome.recoveredFromCorruptData) {
        setCorruptFromMigration({ recovered: true, rawSnapshot: outcome.corruptRawSnapshot });
        setStorageMode('recovery');
        return;
      }
      if (outcome.authoritativeSource !== 'indexeddb') throw new Error(outcome.error ?? 'Storage unavailable');
      const loaded = await db.loadAllUserData();
      if (!active) return;
      if (!loaded.ok) throw new Error(loaded.error);
      const storage = storageOverride ?? window.localStorage;
      const settings = storage.getItem(PREFS_STORAGE_KEY)
        ? loadPreferences(storage).settings : createDefaultState().settings;
      const hydrated = userDataSnapshotToAppState(loaded.snapshot, settings);
      stateRef.current = hydrated;
      setState(hydrated);
      setInterruptedDraft(loaded.snapshot.activeDraft);
      setStorageMode('indexeddb');
    })().catch(error => { if (active) setBootError(String(error)); });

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

  const writeGeneration = useRef(0);
  const persistNextState = useCallback((next: AppState, options?: {
    onAsyncIDBWrite?: () => Promise<DBWriteResult>;
  }): { ok: true } | { ok: false; error: string } => {
    if (storageMode !== 'indexeddb') return { ok: false, error: 'Restore local data first.' };
    stateRef.current = next;
    setState(next);
    const write = options?.onAsyncIDBWrite;
    const generation = writeGeneration.current;
    if (write) void enqueue(async () => {
      if (generation !== writeGeneration.current) return;
      const result = await write();
      if (!result.ok) {
        writeGeneration.current++;
        const loaded = await db.loadAllUserData();
        if (!loaded.ok) return setBootError(loaded.error);
        const restored = userDataSnapshotToAppState(loaded.snapshot, stateRef.current.settings);
        stateRef.current = restored;
        setState(restored);
        setBanner({ kind: 'error', text: 'Change could not be saved. ' + result.error });
      }
    }).catch(err => setBootError(String(err)));
    return { ok: true };
  }, [storageMode, db, enqueue]);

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
  const progressionSummary = useMemo(
    () =>
      computeProgressionSummary({
        logs: state.workoutLogs,
        sessions: state.workoutSessions ?? [],
        recoverySessions: state.progression?.recoverySessions,
        progression: state.progression,
        exercises: getAllAvailableExercises(state.plan),
        plan: state.plan,
        nowDateKey: todayDateKey(),
      }),
    [state.workoutLogs, state.workoutSessions, state.progression, state.plan],
  );

  const cloudConfigured = useMemo(() => isCloudSyncConfigured(), []);
  const [cloudUser, setCloudUser] = useState<CloudUserSummary | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>(() =>
    isCloudSyncConfigured() ? 'signed_out' : 'unconfigured',
  );
  const [cloudLastSyncedAtIso, setCloudLastSyncedAtIso] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);

  useEffect(() => {
    if (!cloudConfigured) {
      setCloudStatus('unconfigured');
      return;
    }
    return subscribeCloudAuth((user) => {
      setCloudUser(user);
      setCloudError(null);
      setCloudStatus(
        user
          ? typeof navigator !== 'undefined' && navigator.onLine === false
            ? 'offline'
            : 'idle'
          : 'signed_out',
      );
    });
  }, [cloudConfigured]);

  const persistActiveDraft = useCallback(async (draft: ActiveSessionDraft | null): Promise<DBWriteResult> => {
    if (storageMode !== 'indexeddb' || interruptedDraft) return { ok: false, error: 'Resolve recovery first.' };
    const result = await enqueue(() => db.saveActiveSessionDraft(draft));
    if (!result.ok) setBanner({ kind: 'error', text: 'Draft was not saved. ' + result.error });
    return result;
  }, [db, enqueue, storageMode, interruptedDraft]);

  const pendingDraft = useRef<ActiveSessionDraft | null>(null);
  const openPendingSet = useCallback((input: PendingSetConfirmation, source?: ActiveSessionDraft) => {
    if (interruptedDraft || storageMode !== 'indexeddb') return;
    const now = new Date().toISOString();
    const sessionId = input.sessionId ?? source?.sessionId ?? crypto.randomUUID();
    const pending = { ...input, sessionId, saveError: null };
    const exercise = getAllAvailableExercises(stateRef.current.plan).find(e => e.id === input.exerciseId);
    const draft: ActiveSessionDraft = {
      ...createSyncMetadata('current', now), id: 'current', sessionId,
      dateKey: todayDateKey(), focusLabel: 'Quick Workout', exerciseId: input.exerciseId,
      exerciseName: exercise?.name ?? input.exerciseId, setType: input.setType ?? 'working',
      startedAtIso: input.startedAtIso ?? now, completedSetsCount: 0, transitions: [],
      ...source, phase: 'completed', lastHeartbeatAtIso: now, pendingSetSnapshot: pending,
    };
    pendingDraft.current = draft;
    void persistActiveDraft(draft);
    setPendingSet(pending);
  }, [interruptedDraft, persistActiveDraft, storageMode]);

  const updatePendingSet = useCallback((patch: Partial<PendingSetConfirmation>) => {
    const draft = pendingDraft.current;
    if (!draft?.pendingSetSnapshot || savingLockRef.current) return;
    const pending = { ...draft.pendingSetSnapshot, ...patch };
    pendingDraft.current = { ...draft, pendingSetSnapshot: pending, updatedAtIso: new Date().toISOString() };
    void persistActiveDraft(pendingDraft.current);
    setPendingSet(pending);
  }, [persistActiveDraft]);

  const discardPendingSet = useCallback(async () => {
    if (savingLockRef.current) return;
    if ((await persistActiveDraft(null)).ok) {
      pendingDraft.current = null;
      setPendingSet(null);
    }
  }, [persistActiveDraft]);

  const confirmResumeInterruptedDraft = useCallback(async () => {
    const draft = interruptedDraft;
    if (!draft) return;

    // Never auto-start camera, mic, video recording, or rep tracking
    if (draft.queueSnapshot && draft.queueSnapshot.itemExerciseIds.length > 0) {
      const available = getAllAvailableExercises(stateRef.current.plan);
      const resolvedItems: ResolvedPlanExercise[] = draft.queueSnapshot.itemExerciseIds
        .map((id) => available.find((ex) => ex.id === id))
        .filter((ex): ex is NonNullable<typeof ex> => Boolean(ex))
        .map((ex, index) => ({
          originalId: ex.id,
          exercise: ex,
          targetSets: ex.defaultSets,
          targetReps: ex.defaultReps,
          restSeconds: ex.defaultRestSec,
          swappedReason: null,
          progressionTip: null,
          ...draft.queueSnapshot?.targets?.[index],
        }));

      if (resolvedItems.length > 0) {
        setActiveQueue({
          sessionId: draft.sessionId,
          dateKey: draft.queueSnapshot.dateKey,
          focusLabel: draft.queueSnapshot.focusLabel,
          items: resolvedItems,
          warmUp: draft.queueSnapshot.warmUp ?? [],
          cooldown: draft.queueSnapshot.cooldown ?? [],
          stage: draft.queueSnapshot.stage,
          routineStepIndex: draft.queueSnapshot.routineStepIndex ?? 0,
          currentIndex: Math.min(draft.queueSnapshot.currentIndex, resolvedItems.length - 1),
          completedSetsByIndex: draft.queueSnapshot.completedSetsByIndex,
        });
      }
    }

    setResumedDraftTarget({ exerciseId: draft.exerciseId, nonce: Date.now(), draft });
    if (draft.pendingSetSnapshot) {
      pendingDraft.current = draft;
      setPendingSet({ ...draft.pendingSetSnapshot, sessionId: draft.sessionId });
    }
    setInterruptedDraft(null);
    setBanner({
      kind: 'success',
      text: `Restored ${draft.exerciseName} cleanly. Camera and rep tracking remain off until you start.`,
    });
  }, [interruptedDraft]);

  const dismissInterruptedDraft = useCallback(async () => {
    const result = await enqueue(() => db.saveActiveSessionDraft(null));
    if (result.ok) setInterruptedDraft(null);
    else setBanner({ kind: 'error', text: result.error });
  }, [db, enqueue]);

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
      const durationOnly = pendingSet.trackingMode === 'duration';
      if (!Number.isSafeInteger(reps) || reps < (durationOnly ? 0 : 1)) {
        return { ok: false, error: durationOnly ? 'Reps must be nonnegative.' : 'Reps must be at least 1.' };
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
        await writes.current;

        const now = new Date();
        const nowIso = now.toISOString();
        const id = crypto.randomUUID();
        const metrics = durationOnly ? { volumeKg: 0, estimated1RM: null, bwTier: undefined } : computeSetMetrics(exercise, weightKg, reps);
        const sync = createSyncMetadata(id, nowIso, SCHEMA_VERSION, DEFAULT_OWNER_ID);

        const candidate: WorkoutSetLog = {
          id,
          clientToken: pendingSet.clientToken,
          timestampIso: nowIso,
          dateKey: pendingDraft.current?.dateKey ?? todayDateKey(now),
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
          trackingMode: pendingSet.trackingMode ?? 'manual_reps_weight',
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

        // Only publish a set after its canonical ID, session, draft and counters commit.
        const result = await enqueue(() => db.commitWorkoutLog(candidate, {
          focusLabel: pendingDraft.current?.focusLabel,
          plannedDateKey: pendingDraft.current?.queueSnapshot?.dateKey,
          savedWeights: { savedWeightsKg: currentState.savedWeightsKg, lastUsedWeightsKg: currentState.lastUsedWeightsKg },
          backupStatus: { lastBackupAtIso: currentState.lastBackupAtIso, setsSinceBackup: currentState.setsSinceBackup },
        }));
        if (!result.ok) {
          const error = 'Could not save workout locally (' + result.error + '). Your set is still open. Free storage or retry.';
          setPendingSet(prev => prev ? { ...prev, saveError: error } : prev);
          setBanner({ kind: 'error', text: error });
          return { ok: false, error };
        }
        const latest = stateRef.current;
        const committed = commitSetLog(latest.workoutLogs, result.record);
        const nextState: AppState = {
          ...latest, workoutLogs: committed.nextLogs, ...result.savedWeights, ...result.backupStatus,
          workoutSessions: result.session
            ? [result.session, ...(latest.workoutSessions ?? []).filter(s => s.id !== result.session?.id)]
            : latest.workoutSessions,
        };
        pendingDraft.current = null;

        // Only update UI state & show success confirmation AFTER durable persistence succeeds
        stateRef.current = nextState;
        setState(nextState);
        committedTokensRef.current.add(pendingSet.clientToken);
        setPendingSet(null);
        if (result.duplicateIgnored) return { ok: true, duplicateIgnored: true };

        setActiveQueue((prev) => {
          if (!prev || pendingSet.setType === 'warmup') return prev;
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
            : { kind: 'success', text: durationOnly ? `Saved timed interval on ${exercise.name}${reps > 0 ? ` · ${reps} recorded reps` : ''}.` : `Saved ${Math.round(reps)} reps on ${exercise.name}.` },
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
    [pendingSet, isSavingSet, corruptRecoveryActive, enqueue, db],
  );

  const commitCircuitIntervalLog = useCallback(
    async (
      input: CircuitIntervalCommitInput,
    ): Promise<{ ok: boolean; record?: WorkoutSetLog; error?: string }> => {
      if (corruptRecoveryActive) {
        const error = 'Restore or dismiss corrupt data recovery before saving sets.';
        setBanner({ kind: 'error', text: error });
        return { ok: false, error };
      }
      const nowIso = new Date().toISOString();
      const id = `set_${crypto.randomUUID()}`;
      const clientToken = `circuit_${input.sessionId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const safeReps = Math.max(0, Math.round(input.reps));
      const isUnconfirmed = input.repConfidence === 'unconfirmed' || safeReps <= 0;
      const trackingMode: TrackingCapability =
        input.repConfidence === 'camera_auto' && safeReps > 0
          ? 'pose_ai'
          : !isUnconfirmed
            ? 'manual_reps_weight'
            : 'duration';
      const metrics = isUnconfirmed
        ? { volumeKg: 0, estimated1RM: null, bwTier: input.exercise.loadMode === 'bw_tiered' ? ('strict_bw' as const) : undefined }
        : computeSetMetrics(input.exercise, input.enteredWeightKg, safeReps);
      const sync = createSyncMetadata(id, nowIso, SCHEMA_VERSION, DEFAULT_OWNER_ID);
      const candidate: WorkoutSetLog = {
        id,
        clientToken,
        timestampIso: nowIso,
        dateKey: input.dateKey,
        exerciseId: input.exercise.id,
        loadMode: input.exercise.loadMode,
        enteredWeightKg: input.enteredWeightKg,
        reps: safeReps,
        volumeKg: metrics.volumeKg,
        estimated1RM: metrics.estimated1RM,
        bwTier: metrics.bwTier,
        formAssessment: input.formAssessment,
        ownerId: sync.ownerId,
        createdAtIso: sync.createdAtIso,
        updatedAtIso: sync.updatedAtIso,
        revision: sync.revision,
        deletedAtIso: sync.deletedAtIso,
        schemaVersion: sync.schemaVersion,
        sessionId: input.sessionId,
        setType: 'working',
        trackingMode,
        activeDurationSec: input.activeDurationSec,
        pausedDurationSec: input.pausedDurationSec ?? 0,
        restDurationSec: input.restDurationSec ?? null,
        targetDurationSec: input.workSec,
        repConfidence: safeReps > 0 ? input.repConfidence : 'unconfirmed',
      };

      const currentState = stateRef.current;
      const result = await enqueue(() =>
        db.commitWorkoutLog(candidate, {
          focusLabel: activeQueue?.focusLabel ?? 'Circuit Workout',
          plannedDateKey: input.dateKey,
          savedWeights: {
            savedWeightsKg: currentState.savedWeightsKg,
            lastUsedWeightsKg: currentState.lastUsedWeightsKg,
          },
          backupStatus: {
            lastBackupAtIso: currentState.lastBackupAtIso,
            setsSinceBackup: currentState.setsSinceBackup,
          },
        }),
      );
      if (!result.ok) {
        const error = `Could not save circuit interval (${result.error}).`;
        setBanner({ kind: 'error', text: error });
        return { ok: false, error };
      }

      const latest = stateRef.current;
      const committed = commitSetLog(latest.workoutLogs, result.record);
      const nextState: AppState = {
        ...latest,
        workoutLogs: committed.nextLogs,
        ...result.savedWeights,
        ...result.backupStatus,
        workoutSessions: result.session
          ? [result.session, ...(latest.workoutSessions ?? []).filter((s) => s.id !== result.session?.id)]
          : latest.workoutSessions,
      };
      stateRef.current = nextState;
      setState(nextState);

      setActiveQueue((prev) => {
        if (!prev || prev.sessionId !== input.sessionId) return prev;
        const sessionSetIds = prev.sessionSetIds?.includes(result.record.id)
          ? prev.sessionSetIds
          : [...(prev.sessionSetIds ?? []), result.record.id];
        if (input.advanceQueue === false) {
          return { ...prev, sessionSetIds };
        }
        const nextDone = (prev.completedSetsByIndex[prev.currentIndex] ?? 0) + 1;
        const completedSetsByIndex = { ...prev.completedSetsByIndex, [prev.currentIndex]: nextDone };
        const hasNext = prev.currentIndex < prev.items.length - 1;
        if (hasNext) {
          return {
            ...prev,
            sessionSetIds,
            completedSetsByIndex,
            currentIndex: prev.currentIndex + 1,
          };
        }
        return {
          ...prev,
          sessionSetIds,
          completedSetsByIndex,
          stage: prev.cooldown.length > 0 ? 'cooldown' : 'done',
          routineStepIndex: 0,
        };
      });

      return { ok: true, record: result.record };
    },
    [corruptRecoveryActive, enqueue, db, activeQueue?.focusLabel],
  );

  const deferredRest = useRef<{token:string;seconds:number}|null>(null);
  const recordRest = useCallback((token: string, seconds: number) => {
    const current = stateRef.current;
    const set = current.workoutLogs.find(log => log.clientToken === token);
    if (!set?.sessionId) {
      if(savingLockRef.current) deferredRest.current={token,seconds};
      else if(pendingDraft.current?.pendingSetSnapshot?.clientToken===token) updatePendingSet({restDurationSec:seconds});
      return;
    }
    const now = new Date().toISOString();
    const updated = { ...bumpSyncMetadata(set, set.id, now), restDurationSec: seconds };
    const workoutLogs = current.workoutLogs.map(row => row.id === set.id ? updated : row);
    const workoutSessions = current.workoutSessions?.map(s =>
      s.id === set.sessionId ? reconcileSession(s, workoutLogs, now) : s);
    persistNextState({ ...current, workoutLogs, workoutSessions }, {
      onAsyncIDBWrite: () => db.putWorkoutLog(updated),
    });
  }, [db, persistNextState, updatePendingSet]);

  useEffect(()=>{
    if(!isSavingSet && deferredRest.current){
      const {token,seconds}=deferredRest.current;
      deferredRest.current=null;
      recordRest(token,seconds);
    }
  },[isSavingSet,recordRest]);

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
      ).map((l) => {
        if (l.id !== setId) return l;
        const promoted =
          reps > 0 && (l.repConfidence === 'unconfirmed' || l.trackingMode === 'duration')
            ? {
                ...l,
                repConfidence: 'confirmed' as const,
                trackingMode: 'manual_reps_weight' as const,
              }
            : l;
        return bumpSyncMetadata(promoted, promoted.id, nowIso);
      });
      const updatedRecord = updatedLogs.find((l) => l.id === setId);
      const nextSessions = updatedRecord?.sessionId
        ? current.workoutSessions?.map((s) =>
            s.id === updatedRecord.sessionId ? reconcileSession(s, updatedLogs, nowIso) : s,
          )
        : current.workoutSessions;
      const updatedSession = updatedRecord?.sessionId
        ? nextSessions?.find((s) => s.id === updatedRecord.sessionId)
        : undefined;

      const res = persistNextState(
        { ...current, workoutLogs: updatedLogs, workoutSessions: nextSessions },
        {
          onAsyncIDBWrite: updatedRecord
            ? async () => {
                const logRes = await db.putWorkoutLog(updatedRecord);
                if (!logRes.ok || !updatedSession) return logRes;
                return db.putWorkoutSession(updatedSession);
              }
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
        { ...current, workoutLogs: nextLogs, workoutSessions: current.workoutSessions?.flatMap(s => {
          if (!s.workingSetIds.includes(setId) && !s.warmupSetIds.includes(setId)) return [s];
          return nextLogs.some(log => log.sessionId === s.id) ? [reconcileSession(s, nextLogs, nowIso)] : [];
        }) },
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
      if (storageMode !== 'indexeddb') return { ok: false, error: 'Restore local data first.' };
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
    [persistNextState, storageOverride, storageMode],
  );

  const updatePlan = useCallback(
    (updater: (prev: PlanState) => PlanState) => {
      const current = stateRef.current;
      const nextPlan = updater(current.plan);
      const { customExercises, ...planConfig } = nextPlan;
      const nowIso = new Date().toISOString();
      const built = buildEquipmentInventoryFromLegacyPlan(
        nextPlan,
        current.savedWeightsKg,
        nowIso,
      );
      const inv = current.equipmentInventory ? {
        ...current.equipmentInventory, updatedAtIso: nowIso, revision: current.equipmentInventory.revision + 1,
        items: built.items.map(item => ({
          ...current.equipmentInventory?.items.find(old => old.key === item.key), ...item,
        })),
      } : built;
      const res = persistNextState(
        { ...current, plan: nextPlan, equipmentInventory: inv },
        {
          onAsyncIDBWrite: () => db.saveDocuments({ planConfig }, { customExercises, equipmentInventory: inv }),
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
          onAsyncIDBWrite: () => db.saveDocuments({ zeppConfig }, { zeppEntries: merged.entries }),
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
      sessionId: crypto.randomUUID(),
      dateKey: queue.dateKey,
      focusLabel: queue.focusLabel,
      followAlong: queue.followAlong,
      timedPilot: queue.timedPilot,
      circuitMode: queue.circuitMode,
      cameraEnabled: queue.cameraEnabled,
      waterBreakAfterIndex: queue.waterBreakAfterIndex ?? null,
      blockLabelsByIndex: queue.blockLabelsByIndex,
      cameraZonesByIndex: queue.cameraZonesByIndex,
      sessionSetIds: [],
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

  const setQueueCameraEnabled = useCallback((enabled: boolean) => {
    setActiveQueue((prev) => (prev ? { ...prev, cameraEnabled: enabled } : prev));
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

  const exportBackup = useCallback(() => enqueue(async () => {
    if (storageMode !== 'indexeddb') throw new Error('Restore local data first.');
    const loaded = await db.loadAllUserData();
    if (!loaded.ok) throw new Error(loaded.error);
    const nowIso = new Date().toISOString();
    const backupStatus = { lastBackupAtIso: nowIso, setsSinceBackup: 0 };
    const snapshot = userDataSnapshotToAppState(loaded.snapshot, stateRef.current.settings);
    const json = createBackupJson({ ...snapshot, ...backupStatus }, nowIso);
    const res = await db.saveDocuments({ backupStatus });
    if (res.ok) {
      stateRef.current = { ...stateRef.current, ...backupStatus, tombstones: snapshot.tombstones };
      setState(stateRef.current);
    }
    return { json, filename: 'kineticforge-backup-' + todayDateKey() + '.json',
      persistOk: res.ok, error: res.ok ? undefined : res.error };
  }), [enqueue, db, storageMode]);

  const previewBackup = useCallback((rawJson: string) => parseAndValidateBackup(rawJson), []);

  const applyBackupReplace = useCallback((restoredState: AppState) => enqueue(async () => {
    if (isUpdateBlocked || interruptedDraft) return { ok: false, error: 'Finish or discard the workout before restoring.' };
    const nowIso = new Date().toISOString();
    const snapshot = appStateToUserDataSnapshot({ ...restoredState, setsSinceBackup: 0 }, nowIso);
    const checksums = computeSnapshotChecksums(snapshot);
    const meta = { status: 'verified' as const, sourceVersion: SCHEMA_VERSION, verifiedAtIso: nowIso, checksums };
    const result = await db.saveFullSnapshotToDB(snapshot, {
      ...(storageMode === 'recovery' ? { initialize: meta } : { clearExisting: true, restore: meta }),
      verify: read => !read.activeDraft &&
        JSON.stringify(computeSnapshotChecksums(read)) === JSON.stringify(checksums),
    });
    if (!result.ok) return { ok: false, error: result.error };
    writeGeneration.current++;
    const prefs = savePreferences({ settings: restoredState.settings }, storageOverride);
    const next = userDataSnapshotToAppState(snapshot, restoredState.settings);
    stateRef.current = next;
    setState(next);
    setStorageMode('indexeddb');
    setCorruptDismissed(true);
    setActiveQueue(null);
    setResumedDraftTarget(null);
    committedTokensRef.current.clear();
    if (!prefs.ok) {
      const error = 'Records restored, but preferences could not be saved. ' + prefs.error;
      setBanner({ kind: 'warning', text: error });
      return { ok: false, error };
    }
    setBanner({ kind: 'success', text: 'Restored and verified ' + next.workoutLogs.length + ' sets, ' +
      next.meals.logs.length + ' meals and ' + next.zepp.entries.length + ' weigh-ins.' });
    return { ok: true };
  }), [db, enqueue, isUpdateBlocked, interruptedDraft, storageMode, storageOverride]);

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

  const selectTrainExercise = useCallback((exerciseId: string) => {
    setRequestedExerciseTarget({ exerciseId, nonce: Date.now() });
  }, []);

  const updateGoalTargets = useCallback(
    (dailyWorkingSetsTarget: number, weeklyWorkoutDaysTarget: number) => {
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const baseProg: ProgressionState =
        current.progression ?? createDefaultProgressionState('1970-01-01');
      const nextSnapshots = upsertGoalSnapshot(
        baseProg.goalSnapshots,
        todayDateKey(),
        { dailyWorkingSetsTarget, weeklyWorkoutDaysTarget },
        nowIso,
      );
      const nextProg: ProgressionState = {
        ...baseProg,
        goalSnapshots: nextSnapshots,
        updatedAtIso: nowIso,
      };
      const res = persistNextState(
        { ...current, progression: nextProg },
        {
          onAsyncIDBWrite: () => db.saveDocuments({ progressionConfig: nextProg }),
        },
      );
      if (res.ok) {
        setBanner({
          kind: 'success',
          text: 'Goals updated from today forward. Historical daily/weekly goal XP stays preserved.',
        });
      }
      return res;
    },
    [persistNextState, db],
  );

  const logRecoverySession = useCallback(
    (kind: RecoverySessionLog['kind'], durationSec?: number) => {
      const current = stateRef.current;
      const nowIso = new Date().toISOString();
      const dateKey = todayDateKey();
      const baseProg: ProgressionState =
        current.progression ?? createDefaultProgressionState('1970-01-01');
      const entry: RecoverySessionLog = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        dateKey,
        timestampIso: nowIso,
        kind,
        durationSec,
      };
      const nextProg: ProgressionState = {
        ...baseProg,
        recoverySessions: [...baseProg.recoverySessions, entry],
        updatedAtIso: nowIso,
      };
      return persistNextState(
        { ...current, progression: nextProg },
        {
          onAsyncIDBWrite: () => db.saveDocuments({ progressionConfig: nextProg }),
        },
      );
    },
    [persistNextState, db],
  );

  const syncNow = useCallback(
    () =>
      enqueue(async (): Promise<{ ok: boolean; error?: string }> => {
        if (!cloudConfigured) {
          return { ok: false, error: 'Cloud sync is not configured (running Local-Only Mode).' };
        }
        if (storageMode !== 'indexeddb') {
          return { ok: false, error: 'Restore local IndexedDB data before syncing.' };
        }
        setCloudStatus('syncing');
        setCloudError(null);
        const loaded = await db.loadAllUserData();
        if (!loaded.ok) {
          setCloudStatus('error');
          setCloudError(loaded.error);
          return { ok: false, error: loaded.error };
        }
        const syncRes = await syncSnapshotWithCloud(loaded.snapshot, cloudLastSyncedAtIso);
        if (!syncRes.ok) {
          setCloudStatus(syncRes.status);
          setCloudError(syncRes.error);
          return { ok: false, error: syncRes.error };
        }
        const mergedSnapshot = syncRes.reconciled.snapshot;
        const checksums = computeSnapshotChecksums(mergedSnapshot);
        const saveRes = await db.saveFullSnapshotToDB(mergedSnapshot, {
          clearExisting: true,
          restore: {
            status: 'verified',
            sourceVersion: SCHEMA_VERSION,
            verifiedAtIso: syncRes.syncedAtIso,
            checksums,
          },
        });
        if (!saveRes.ok) {
          setCloudStatus('error');
          setCloudError(saveRes.error);
          return { ok: false, error: saveRes.error };
        }
        const hydrated = userDataSnapshotToAppState(mergedSnapshot, stateRef.current.settings);
        stateRef.current = hydrated;
        setState(hydrated);
        setCloudStatus('synced');
        setCloudLastSyncedAtIso(syncRes.syncedAtIso);
        setCloudError(null);
        return { ok: true };
      }),
    [cloudConfigured, cloudLastSyncedAtIso, db, enqueue, storageMode],
  );

  const signInCloud = useCallback(async () => {
    const res = await signInWithGoogle();
    if (!res.ok) {
      setCloudStatus(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error');
      setCloudError(res.error);
      return res;
    }
    setCloudUser(res.user);
    setCloudError(null);
    return syncNow();
  }, [syncNow]);

  const signOutCloudAccount = useCallback(async () => {
    await signOutCloud();
    setCloudUser(null);
    setCloudStatus(cloudConfigured ? 'signed_out' : 'unconfigured');
    setCloudError(null);
  }, [cloudConfigured]);

  const value: AppStoreContextValue = {
    state,
    storageMode,
    prMap,
    corruptRecovery: {
      recovered: corruptRecoveryActive,
      rawSnapshot: corruptFromMigration.rawSnapshot,
      dismiss: () => { void applyBackupReplace(createDefaultState()).then(result => {
        if (!result.ok) setBanner({ kind: 'error', text: result.error ?? 'Could not initialize storage.' });
      }); },
    },
    interruptedDraft,
    resumedDraftTarget,
    requestedExerciseTarget,
    selectTrainExercise,
    confirmResumeInterruptedDraft,
    dismissInterruptedDraft,
    persistActiveDraft,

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
    commitCircuitIntervalLog,
    recordRest,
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
    setQueueCameraEnabled,
    setRoutineStepIndex,
    clearWorkoutQueue,
    exportBackup,
    previewBackup,
    applyBackupReplace,
    vaultClips,
    vaultStorage,
    progressionSummary,
    updateGoalTargets,
    logRecoverySession,
    cloudSync: {
      configured: cloudConfigured,
      status: cloudStatus,
      user: cloudUser,
      lastSyncedAtIso: cloudLastSyncedAtIso,
      error: cloudError,
    },
    signInCloud,
    signOutCloudAccount,
    syncNow,
    refreshVault,
    pinVaultClip,
    removeVaultClip,
    lastBanner,
    setBanner,
  };

  if (bootError) return <main className="p-6 text-slate-100" role="alert">
    <h1>Local data could not be opened</h1><p>{bootError}</p>
    <button className="mt-4 rounded bg-amber-400 p-3 text-black" onClick={() => location.reload()}>Retry</button>
  </main>;
  if (storageMode === 'migrating') return <p role="status" className="p-6 text-slate-100">Opening local data...</p>;
  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
}

export function useAppStore(): AppStoreContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppStoreProvider');
  return ctx;
}
