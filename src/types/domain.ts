export const SCHEMA_VERSION = 1;

export type LoadMode = 'db_per_hand' | 'bb_total' | 'bw_tiered';

export type BodyweightTier = 'assisted' | 'strict_bw' | 'weighted';

export type PerformanceMode = 'smooth_15' | 'battery_10' | 'mirror_only';

export type ArchetypeId = 'iron_vanguard' | 'all_rounder' | 'court_striker';

export type VoiceCoachMode = 'off' | 'essential' | 'full';

export type VoiceLanguage = 'en-US' | 'id-ID';

export type MovementPattern =
  | 'squat'
  | 'hinge'
  | 'press'
  | 'pushup'
  | 'pullup'
  | 'row'
  | 'lunge'
  | 'core';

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
}

export interface AppSettings {
  archetype: ArchetypeId;
  /** @deprecated Migrated into voiceCoachMode; kept synced for backwards readability */
  voiceCuesEnabled: boolean;
  voiceCoachMode: VoiceCoachMode;
  voiceLanguage: VoiceLanguage;
  voiceUri: string | null;
  voiceRate: number;
  voiceRepCountingEnabled: boolean;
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
  lastBackupAtIso: string | null;
  setsSinceBackup: number;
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
  savedWeightCount: number;
  excludesVideos: true;
}
