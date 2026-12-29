import type { ProgressionState } from './progression';
import type {
  EquipmentInventory,
  SetType,
  SyncTombstone,
  TrackingCapability,
  WorkoutSessionRecord,
} from './telemetry';

export const SCHEMA_VERSION = 3;

export type LoadMode = 'db_per_hand' | 'bb_total' | 'bw_tiered';

export type BodyweightTier = 'assisted' | 'strict_bw' | 'weighted';

export type PerformanceMode = 'smooth_15' | 'battery_10' | 'mirror_only';

export type ArchetypeId = 'iron_vanguard' | 'all_rounder' | 'court_striker';

export type VoiceCoachMode = 'off' | 'essential' | 'full';

export type VoiceLanguage = 'en-US' | 'id-ID';

export type VoiceTone = 'upbeat' | 'calm';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'expert';

export type NutritionGoal = 'cut' | 'recomp' | 'bulk';

export type MovementPattern =
  | 'squat'
  | 'hinge'
  | 'press'
  | 'pushup'
  | 'pullup'
  | 'row'
  | 'lunge'
  | 'dip'
  | 'core'
  | 'cardio'
  | 'hiit';

export type FormAssessmentResult =
  | {
      status: 'assessed';
      score: number;
      repsCounted: number;
      assessedReps: number;
      unreliableReps: number;
      praise: string;
      correction: string;
      metricsSummary: {
        avgDepthAngleDeg: number;
        avgTorsoLeanDeg: number;
      };
    }
  | {
      status: 'unable_to_assess';
      repsCounted: number;
      reason: string;
      positioningTip: string;
    };

export type RepConfidence = 'confirmed' | 'camera_auto' | 'unconfirmed';

export interface WorkoutSetLog {
  id: string;
  clientToken: string;
  timestampIso: string;
  dateKey: string;
  exerciseId: string;
  loadMode: LoadMode;
  enteredWeightKg: number;
  reps: number;
  volumeKg: number;
  estimated1RM: number | null;
  bwTier?: BodyweightTier;
  formAssessment?: FormAssessmentResult;
  vaultClipId?: string;
  // v3 Sync metadata (optional for backward compatibility with v1/v2 records)
  ownerId?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  revision?: number;
  deletedAtIso?: string | null;
  schemaVersion?: number;
  // v3 Session & set telemetry (undefined for historical pre-v3 sets; never fabricated)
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
  repConfidence?: RepConfidence;
}

export interface CustomTool {
  id: string;
  name: string;
  category: 'weighted' | 'pull' | 'push' | 'calisthenics' | 'conditioning';
}

export interface CustomExercise {
  id: string;
  name: string;
  category: 'strength' | 'calisthenics' | 'conditioning';
  loadMode: LoadMode;
  movementPattern: MovementPattern;
  requiredToolIds: string[];
  difficulty: DifficultyLevel;
  cues: string[];
  ownerId?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  revision?: number;
  deletedAtIso?: string | null;
  schemaVersion?: number;
}

export interface DayPlanOverride {
  focusLabel?: string;
  workoutFocusId?: string; // one date only, independent of weekly split
  replacedExercises?: Record<string, string>; // originalExerciseId -> replacementExerciseId
  addedExerciseIds?: string[]; // extra exercises (e.g. Cardio/HIIT finishers) added for this date only
  isRestDay?: boolean;
}

export interface SavedCircuitPreset {
  id: string;
  title: string;
  focus: 'full_body' | 'hiit' | 'upper' | 'lower' | 'core';
  equipment: 'none' | 'dumbbells' | 'all_owned';
  durationMin: number;
  workSec: number;
  restSec: number;
  blocks: Array<{
    id: string;
    label: string;
    role: string;
    cameraZone: 'standing' | 'floor' | 'either';
    rounds: number;
    exerciseIds: string[];
  }>;
  createdAtIso: string;
}

export interface PlanState {
  inventoryConfigured?: boolean;
  gearDetails?: Record<string,{quantity?:number;options?:string}>;
  selectedSplitId: string;
  difficultyLevel: DifficultyLevel;
  ownedToolIds: string[];
  customTools: CustomTool[];
  customExercises: CustomExercise[];
  sessionMinutesCap: 20 | 35 | 45 | 60;
  maxHomeWeightKg: number | null;
  excludedExerciseIds: string[];
  dateOverrides: Record<string, DayPlanOverride>; // keyed strictly by YYYY-MM-DD
  savedCircuits?: SavedCircuitPreset[];
}

export interface MacroTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface FoodEntry {
  id: string;
  name: string;
  aliases: string[];
  source: string;
  state: 'cooked' | 'raw' | 'ready';
  defaultUnit: string;
  defaultServingGrams: number;
  per100g: MacroTotals;
  ownerId?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  revision?: number;
  deletedAtIso?: string | null;
  schemaVersion?: number;
}

export interface MealPreset {
  id: string;
  name: string;
  rawText: string;
  macros: MacroTotals;
  ownerId?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  revision?: number;
  deletedAtIso?: string | null;
  schemaVersion?: number;
}

export interface MealLogEntry {
  id: string;
  dateKey: string;
  timestampIso: string;
  label: string;
  source: 'offline_parser' | 'gemini_paste' | 'preset' | 'manual';
  macros: MacroTotals;
  ownerId?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  revision?: number;
  deletedAtIso?: string | null;
  schemaVersion?: number;
}

export interface MealsState {
  goal: NutritionGoal;
  activityMultiplier: number;
  physioAge: number | null;
  physioSex: 'male' | 'female' | null;
  manualTargets: MacroTotals | null;
  customFoods: FoodEntry[];
  presets: MealPreset[];
  logs: MealLogEntry[];
}

export interface BodyMetricEntry {
  id: string;
  recordKey: string; // stable duplicate-prevention identity: source + normalizedTimestampIso + weightKg
  source: 'zepp_csv' | 'manual';
  timestampIso: string;
  dateKey: string;
  weightKg: number;
  bodyFatPct: number | null;
  fatMassKg: number | null;
  ffmKg: number | null;
  muscleKg: number | null;
  boneMassKg: number | null;
  bmi: number | null;
  bmrKcal: number | null;
  waterPct: number | null;
  proteinPct: number | null;
  visceralFat: number | null;
  bodyScore: number | null;
  bodyType: string | null;
  ownerId?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  revision?: number;
  deletedAtIso?: string | null;
  schemaVersion?: number;
}

export interface ZeppState {
  heightCm: number | null;
  baselineEntryId: string | null;
  entries: BodyMetricEntry[];
}

export interface AppSettings {
  archetype: ArchetypeId;
  /** @deprecated Migrated into voiceCoachMode; kept synced for backwards readability */
  voiceCuesEnabled: boolean;
  voiceCoachMode: VoiceCoachMode;
  voiceLanguage: VoiceLanguage;
  voiceTone: VoiceTone;
  voiceUri: string | null;
  voiceRate: number;
  voiceVolume: number;
  voiceRepCountingEnabled: boolean;
  voiceTimersEnabled: boolean;
  voiceFormFeedbackEnabled: boolean;
  voiceMotivationEnabled: boolean;
  voiceInstructionsEnabled: boolean;
  cooldownRotation?: number;
  autoCompleteAtTargetReps?: boolean;
  walkBackSeconds: number;
  defaultRestSeconds: number;
  performanceMode: PerformanceMode;
}

export interface AppState {
  schemaVersion: number;
  settings: AppSettings;
  savedWeightsKg: number[];
  lastUsedWeightsKg: Record<string, number>;
  workoutLogs: WorkoutSetLog[];
  plan: PlanState;
  meals: MealsState;
  zepp: ZeppState;
  lastBackupAtIso: string | null;
  setsSinceBackup: number;
  // v3 Optional collections (populated from IndexedDB & v3 backups)
  workoutSessions?: WorkoutSessionRecord[];
  equipmentInventory?: EquipmentInventory | null;
  tombstones?: SyncTombstone[];
  progression?: ProgressionState;
}

export interface BackupEnvelope {
  app: 'KineticForge';
  schemaVersion: number;
  exportedAtIso: string;
  excludesVideos: true;
  state: AppState;
}

export interface BackupPreview {
  exportedAtIso: string;
  schemaVersion: number;
  workoutLogCount: number;
  workoutSessionCount?: number;
  savedWeightCount: number;
  mealLogCount: number;
  bodyMetricCount: number;
  excludesVideos: true;
}
