import { ALL_CURATED_EXERCISES } from './circuitMoves';
import type { ExerciseDefinition } from './exercises';

export type CircuitRole =
  | 'warmup'
  | 'lower'
  | 'upper'
  | 'functional'
  | 'cardio'
  | 'core'
  | 'finisher'
  | 'cooldown';

export type CameraZone = 'standing' | 'floor' | 'either';

export type CircuitTrackingMode = 'auto_rep' | 'manual_rep' | 'hold';

export interface CircuitMoveMeta {
  exerciseId: string;
  sourceVideoIds: string[];
  verifiedInVideo: boolean;
  circuitRole: CircuitRole;
  cameraZone: CameraZone;
  trackingMode: CircuitTrackingMode;
  defaultWorkSec: number;
  defaultRestSec: number;
}

export interface CircuitSourceBlock {
  label: string;
  role: CircuitRole;
  cameraZone: CameraZone;
  rounds: number;
  exerciseIds: string[];
}

export interface CircuitSourceTemplate {
  id: string;
  title: string;
  creator: string;
  videoId: string;
  equipment: 'none' | 'dumbbells';
  durationMin: 30 | 60;
  workSec: number;
  restSec: number;
  waterBreakAfterBlockIndex: number;
  blocks: CircuitSourceBlock[];
}

export const CIRCUIT_POOL: CircuitMoveMeta[] = [
  // Standing Bodyweight / Lower / Cardio / HIIT
  { exerciseId: 'bodyweight_squat', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'bodyweight_hinge', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'jumping_jacks', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'shadow_boxing', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'high_knees', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'lateral_skaters', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: false, circuitRole: 'functional', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'burpees', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'finisher', cameraZone: 'either', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'surfer_jumps', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'side_shuffles', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },

  // Standing Dumbbell
  { exerciseId: 'goblet_squat', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_rdl', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_lunge', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_calf_raise', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_overhead_press', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_row', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_bicep_curl', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_lateral_raise', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_thruster', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'functional', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },

  // Floor Upper / Glutes / Core / Finisher
  { exerciseId: 'pushup', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'auto_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'incline_pushup', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'finisher', cameraZone: 'floor', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'pike_pushup', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'db_floor_press', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'glute_bridge', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'lower', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'plank_shoulder_tap', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'plank_up_down', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'mountain_climbers', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: false, circuitRole: 'finisher', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'plank_interval', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'hold', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'dead_bug', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'bicycle_crunch', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'flutter_kicks', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'heel_taps', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'reverse_crunch', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
];

export const CIRCUIT_SOURCE_TEMPLATES: CircuitSourceTemplate[] = [
  {
    id: 'oliver_30m_hiit',
    title: 'Oliver 30m Extreme HIIT',
    creator: 'Oliver Sjöström',
    videoId: 'jW03IPooIlY',
    equipment: 'none',
    durationMin: 30,
    workSec: 45,
    restSec: 15,
    waterBreakAfterBlockIndex: 1,
    blocks: [
      {
        label: 'Circuit 1 · Lower Body',
        role: 'lower',
        cameraZone: 'standing',
        rounds: 2,
        exerciseIds: ['bodyweight_squat', 'bodyweight_hinge', 'side_shuffles'],
      },
      {
        label: 'Circuit 2 · Cardio',
        role: 'cardio',
        cameraZone: 'standing',
        rounds: 2,
        exerciseIds: ['jumping_jacks', 'surfer_jumps', 'shadow_boxing', 'high_knees', 'burpees'],
      },
      {
        label: 'Circuit 3 · Upper Body',
        role: 'upper',
        cameraZone: 'floor',
        rounds: 2,
        exerciseIds: ['pushup', 'plank_shoulder_tap', 'plank_up_down'],
      },
      {
        label: 'Circuit 4 · Core',
        role: 'core',
        cameraZone: 'floor',
        rounds: 1,
        exerciseIds: ['dead_bug', 'bicycle_crunch', 'flutter_kicks', 'heel_taps', 'reverse_crunch'],
      },
      {
        label: 'Finisher',
        role: 'finisher',
        cameraZone: 'floor',
        rounds: 1,
        exerciseIds: ['mountain_climbers', 'burpees'],
      },
    ],
  },
  {
    id: 'oliver_60m_db',
    title: 'Oliver 60m Full Body DB',
    creator: 'Oliver Sjöström',
    videoId: 'gZ5Mc0UqQN4',
    equipment: 'dumbbells',
    durationMin: 60,
    workSec: 40,
    restSec: 20,
    waterBreakAfterBlockIndex: 3,
    blocks: [
      {
        label: 'Circuit 1 · Quads & Hamstrings',
        role: 'lower',
        cameraZone: 'standing',
        rounds: 2,
        exerciseIds: ['goblet_squat', 'db_rdl', 'db_calf_raise'],
      },
      {
        label: 'Circuit 2 · Glutes & Hamstrings',
        role: 'lower',
        cameraZone: 'standing',
        rounds: 2,
        exerciseIds: ['db_lunge', 'db_rdl', 'bodyweight_hinge'],
      },
      {
        label: 'Circuit 3 · Delts & Biceps',
        role: 'upper',
        cameraZone: 'standing',
        rounds: 2,
        exerciseIds: ['db_overhead_press', 'db_lateral_raise', 'db_bicep_curl'],
      },
      {
        label: 'Circuit 4 · Functional Strength & Power',
        role: 'functional',
        cameraZone: 'standing',
        rounds: 2,
        exerciseIds: ['db_row', 'db_thruster', 'lateral_skaters'],
      },
      {
        label: 'Circuit 5 · Chest & Glutes',
        role: 'upper',
        cameraZone: 'floor',
        rounds: 2,
        exerciseIds: ['db_floor_press', 'glute_bridge', 'pushup'],
      },
      {
        label: 'Circuit 6 · Core',
        role: 'core',
        cameraZone: 'floor',
        rounds: 2,
        exerciseIds: ['plank_interval', 'dead_bug', 'bicycle_crunch', 'reverse_crunch'],
      },
      {
        label: 'Finisher',
        role: 'finisher',
        cameraZone: 'floor',
        rounds: 1,
        exerciseIds: ['pushup', 'incline_pushup'],
      },
    ],
  },
];

const metaMap = new Map<string, CircuitMoveMeta>(
  CIRCUIT_POOL.map((item) => [item.exerciseId, item]),
);

const exerciseMap = new Map<string, ExerciseDefinition>(
  ALL_CURATED_EXERCISES.map((ex) => [ex.id, ex]),
);

export function getCircuitMoveMeta(exerciseId: string): CircuitMoveMeta | undefined {
  return metaMap.get(exerciseId);
}

export function getCircuitExerciseById(exerciseId: string): ExerciseDefinition | undefined {
  return exerciseMap.get(exerciseId);
}
