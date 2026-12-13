import type { ProgressionState } from './progression';
import type {
  AppSettings,
  BodyMetricEntry,
  CustomExercise,
  FoodEntry,
  MealLogEntry,
  MealPreset,
  MealsState,
  PlanState,
  WorkoutSetLog,
  ZeppState,
} from './domain';

export const DEFAULT_OWNER_ID = 'local';

export interface SyncMetadata {
  id: string;
  ownerId: string;
  createdAtIso: string;
  updatedAtIso: string;
  revision: number;
  deletedAtIso: string | null;
  schemaVersion: number;
}

export interface SyncTombstone {
  compositeKey: string; // `${storeName}:${id}`
  id: string;
  storeName: string;
  ownerId: string;
  revision: number;
  deletedAtIso: string;
}

export type SetType = 'working' | 'warmup';

export type TrackingCapability = 'pose_ai' | 'manual_reps_weight' | 'duration';

export type EquipmentKey =
  | 'bodyweight'
  | 'dumbbells'
  | 'resistance_bands'
  | 'pullup_bar'
  | 'exercise_mat'
  | 'chair_or_bench'
  | 'stairs'
  | 'kettlebells'
  | 'barbells'
  | 'stability_ball'
  | 'gym_machines';

export interface EquipmentInventoryItem {
  key: EquipmentKey;
  owned: boolean;
  quantity?: number;
  availableWeightsKg?: number[];
  resistanceLevels?: string[];
  notes?: string;
}

export interface EquipmentInventory {
  id: 'default';
  ownerId: string;
  items: EquipmentInventoryItem[];
  createdAtIso: string;
  updatedAtIso: string;
  revision: number;
  deletedAtIso: null;
  schemaVersion: number;
}

export interface AppPreferences {
  settings: AppSettings;
  lastSelectedExerciseId?: string;
  uiFlags?: Record<string, boolean>;
}

export type WorkoutLifecyclePhase =
  | 'setup'
  | 'active'
  | 'paused'
  | 'rest'
  | 'interrupted'
  | 'completed';

export interface TelemetryStateTransition {
  atMs: number;
  from: WorkoutLifecyclePhase | 'idle';
  to: WorkoutLifecyclePhase;
  reason:
    | 'user'
    | 'visibility_hidden'
    | 'visibility_visible'
    | 'pagehide'
    | 'recovery'
    | 'auto';
}

export interface ElapsedInterval {
  startedAtMs: number;
  endedAtMs: number;
  kind: 'setup' | 'active' | 'paused' | 'rest' | 'interrupted' | 'unknown';
  durationSec: number;
  reason?: string;
}

export interface PauseInterval {
  startedAtMs: number;
  endedAtMs: number;
  durationSec: number;
}

export interface InterruptionInterval {
  startedAtMs: number;
  endedAtMs: number;
  durationSec: number;
  reason: string;
}

export interface WorkoutSessionRecord {
  id: string;
  ownerId: string;
  dateKey: string;
  focusLabel: string;
  startedAtIso: string;
  endedAtIso: string | null;
  status: 'completed' | 'abandoned' | 'recovered';
  source?: 'planned' | 'manual';
  plannedDateKey?: string;
  totalDurationSec?: number | null;
  workingSetIds: string[];
  warmupSetIds: string[];
  setupDurationSec: number | null;
  activeDurationSec: number | null;
  restDurationSec: number | null;
  pausedDurationSec: number | null;
  interruptedDurationSec: number | null;
  unknownElapsedSec: number | null;
  createdAtIso: string;
  updatedAtIso: string;
  revision: number;
  deletedAtIso: string | null;
  schemaVersion: number;
}

export interface PendingSetSnapshot {
  clientToken: string;
  exerciseId: string;
  enteredWeightRaw: string;
  reps: number;
  vaultClipId?: string;
  formAssessment?: WorkoutSetLog['formAssessment'];
  vaultError?: string | null;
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

export interface QueueDraftSnapshot {
  dateKey: string;
  focusLabel: string;
  currentIndex: number;
  stage: 'warmup' | 'main' | 'cooldown' | 'done';
  completedSetsByIndex: Record<number, number>;
  itemExerciseIds: string[];
  targets?: Array<{ targetSets: number; targetReps: number; restSeconds: number }>;
  warmUp?: import('../data/routines').RoutineStep[];
  cooldown?: import('../data/routines').RoutineStep[];
  routineStepIndex?: number;
}

export interface ActiveSessionDraft {
  id: 'current';
  ownerId: string;
  sessionId: string;
  dateKey: string;
  focusLabel: string;
  exerciseId: string;
  exerciseName: string;
  phase: WorkoutLifecyclePhase;
  setType: SetType;
  startedAtIso: string;
  lastHeartbeatAtIso: string;
  completedSetsCount: number;
  transitions: TelemetryStateTransition[];
  enteredWeightRaw?: string;
  manualReps?: number;
  pendingSetSnapshot?: PendingSetSnapshot | null;
  queueSnapshot?: QueueDraftSnapshot | null;
  createdAtIso: string;
  updatedAtIso: string;
  revision: number;
  schemaVersion: number;
}

export interface BackupStatusDoc {
  lastBackupAtIso: string | null;
  setsSinceBackup: number;
}

export interface SavedWeightsDoc {
  savedWeightsKg: number[];
  lastUsedWeightsKg: Record<string, number>;
}

export type PlanConfigDoc = Omit<PlanState, 'customExercises'>;
export type MealsConfigDoc = Omit<MealsState, 'customFoods' | 'presets' | 'logs'>;
export type ZeppConfigDoc = Omit<ZeppState, 'entries'>;

export interface UserDataSnapshot {
  workoutLogs: WorkoutSetLog[];
  workoutSessions: WorkoutSessionRecord[];
  activeDraft: ActiveSessionDraft | null;
  mealLogs: MealLogEntry[];
  mealPresets: MealPreset[];
  customFoods: FoodEntry[];
  zeppEntries: BodyMetricEntry[];
  customExercises: CustomExercise[];
  equipmentInventory: EquipmentInventory | null;
  planConfig: PlanConfigDoc;
  mealsConfig: MealsConfigDoc;
  zeppConfig: ZeppConfigDoc;
  backupStatus: BackupStatusDoc;
  savedWeights: SavedWeightsDoc;
  tombstones: SyncTombstone[];
  progressionConfig?: ProgressionState;
}

export function createSyncMetadata(
  id: string,
  nowIso: string,
  schemaVersion = 3,
  ownerId = DEFAULT_OWNER_ID,
): SyncMetadata {
  return {
    id,
    ownerId,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    revision: 1,
    deletedAtIso: null,
    schemaVersion,
  };
}

export function bumpSyncMetadata<T extends Partial<SyncMetadata>>(
  prev: T,
  id: string,
  nowIso: string,
  schemaVersion = 3,
): T & SyncMetadata {
  const prevRev = typeof prev.revision === 'number' && prev.revision >= 1 ? prev.revision : 0;
  return {
    ...prev,
    id: prev.id ?? id,
    ownerId: prev.ownerId ?? DEFAULT_OWNER_ID,
    createdAtIso: prev.createdAtIso ?? nowIso,
    updatedAtIso: nowIso,
    revision: prevRev + 1,
    deletedAtIso: prev.deletedAtIso ?? null,
    schemaVersion: prev.schemaVersion ?? schemaVersion,
  };
}

/**
 * Safely rebinds local offline records ('local') to an authenticated user ID in future sync milestones.
 * Rejects any record whose ownerId already belongs to a different account to prevent cross-account mixing.
 */
export function rebindOwnerId<
  T extends { ownerId?: string; updatedAtIso?: string; revision?: number },
>(
  record: T,
  nextOwnerId: string,
  nowIso: string,
  expectedCurrentOwnerId = DEFAULT_OWNER_ID,
): { ok: true; record: T } | { ok: false; error: string } {
  const cleanNext = nextOwnerId.trim();
  if (!cleanNext) {
    return { ok: false, error: 'Target ownerId must be a non-empty identifier.' };
  }
  const currentOwner = record.ownerId ?? DEFAULT_OWNER_ID;
  if (currentOwner !== expectedCurrentOwnerId && currentOwner !== cleanNext) {
    return {
      ok: false,
      error: `Refusing to rebind record owned by "${currentOwner}" (expected "${expectedCurrentOwnerId}").`,
    };
  }
  const prevRev = typeof record.revision === 'number' && record.revision >= 1 ? record.revision : 0;
  return {
    ok: true,
    record: {
      ...record,
      ownerId: cleanNext,
      updatedAtIso: nowIso,
      revision: currentOwner === cleanNext ? prevRev : prevRev + 1,
    },
  };
}
