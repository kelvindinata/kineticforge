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

export type JointStressTag = 'knee' | 'shoulder' | 'low_back' | 'wrist';

export interface CircuitMoveMeta {
  exerciseId: string;
  sourceVideoIds: string[];
  verifiedInVideo: boolean;
  circuitRole: CircuitRole;
  cameraZone: CameraZone;
  trackingMode: CircuitTrackingMode;
  defaultWorkSec: number;
  defaultRestSec: number;
  jointStress?: JointStressTag[];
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
  durationMin: 10 | 20 | 25 | 30 | 40 | 60;
  workSec: number;
  restSec: number;
  waterBreakAfterBlockIndex: number;
  blocks: CircuitSourceBlock[];
}

export const CIRCUIT_POOL: CircuitMoveMeta[] = [
  // Standing Bodyweight / Lower / Cardio / HIIT
  { exerciseId: 'bodyweight_squat', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['knee'] },
  { exerciseId: 'bodyweight_hinge', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'jumping_jacks', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'shadow_boxing', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'high_knees', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['knee'] },
  { exerciseId: 'lateral_skaters', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: false, circuitRole: 'functional', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
  { exerciseId: 'burpees', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'finisher', cameraZone: 'either', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['knee', 'wrist'] },
  { exerciseId: 'surfer_jumps', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['knee'] },
  { exerciseId: 'side_shuffles', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },

  // Standing Dumbbell
  { exerciseId: 'goblet_squat', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
  { exerciseId: 'db_rdl', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'db_lunge', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
  { exerciseId: 'db_calf_raise', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_overhead_press', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'db_row', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'db_bicep_curl', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_lateral_raise', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_thruster', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'functional', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee', 'shoulder'] },

  // Floor Upper / Glutes / Core / Finisher
  { exerciseId: 'pushup', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'auto_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['shoulder', 'wrist'] },
  { exerciseId: 'incline_pushup', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'finisher', cameraZone: 'floor', trackingMode: 'auto_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder', 'wrist'] },
  { exerciseId: 'pike_pushup', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['shoulder', 'wrist'] },
  { exerciseId: 'db_floor_press', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'glute_bridge', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'lower', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'plank_shoulder_tap', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['shoulder', 'wrist'] },
  { exerciseId: 'plank_up_down', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['shoulder', 'wrist'] },
  { exerciseId: 'mountain_climbers', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: false, circuitRole: 'finisher', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['wrist'] },
  { exerciseId: 'plank_interval', sourceVideoIds: ['oliver_60m_db'], verifiedInVideo: false, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'hold', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'dead_bug', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'bicycle_crunch', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['low_back'] },
  { exerciseId: 'flutter_kicks', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['low_back'] },
  { exerciseId: 'heel_taps', sourceVideoIds: ['oliver_30m_hiit'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },
  { exerciseId: 'reverse_crunch', sourceVideoIds: ['oliver_30m_hiit', 'oliver_60m_db'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15 },

  // CC0-1.0 Home / Dumbbell Additions (namnq/workout-free-videos@v2.2.0)
  { exerciseId: 'db_front_raise', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'db_reverse_fly', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'db_hammer_curl', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_farmers_walk', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'functional', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_shrug', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_side_bend', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'db_stiff_leg_deadlift', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'bw_calf_raise', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'bw_jump_squat', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'cardio', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['knee'] },
  { exerciseId: 'curtsy_lunge', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
  { exerciseId: 'lateral_lunge_reach', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'functional', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
  { exerciseId: 'glute_kickback', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'nordic_hamstring_curl', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
  { exerciseId: 'superman', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'sit_up', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['low_back'] },
  { exerciseId: 'lying_leg_raise', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 45, defaultRestSec: 15, jointStress: ['low_back'] },
  { exerciseId: 'side_plank_hip_dip', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'rollover_v_sit', sourceVideoIds: ['cc0_workout_free_videos'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },

  // TIFFxDAN Deduplicated Additions (6 reference workouts)
  { exerciseId: 'db_tricep_extension', sourceVideoIds: ['tiffxdan_25m_upper_db'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'close_grip_pushup', sourceVideoIds: ['tiffxdan_25m_upper_db'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder', 'wrist'] },
  { exerciseId: 'renegade_row', sourceVideoIds: ['tiffxdan_30m_supersets', 'tiffxdan_30m_compound'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['wrist', 'shoulder'] },
  { exerciseId: 'db_single_arm_row', sourceVideoIds: ['tiffxdan_25m_upper_db'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'db_floor_chest_fly', sourceVideoIds: ['tiffxdan_25m_upper_db', 'tiffxdan_30m_compound'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'glute_bridge_chest_press', sourceVideoIds: ['tiffxdan_30m_supersets', 'tiffxdan_30m_compound'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'db_arnold_press', sourceVideoIds: ['tiffxdan_25m_upper_db', 'tiffxdan_30m_compound'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'blast_off_pushup', sourceVideoIds: ['tiffxdan_20m_hiit'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 35, defaultRestSec: 15, jointStress: ['shoulder', 'wrist', 'knee'] },
  { exerciseId: 'db_cross_body_curl', sourceVideoIds: ['tiffxdan_25m_upper_db'], verifiedInVideo: true, circuitRole: 'upper', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_curl_to_press', sourceVideoIds: ['tiffxdan_30m_compound'], verifiedInVideo: true, circuitRole: 'functional', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['shoulder'] },
  { exerciseId: 'db_swing', sourceVideoIds: ['tiffxdan_30m_supersets', 'tiffxdan_30m_compound'], verifiedInVideo: true, circuitRole: 'functional', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'db_sumo_squat', sourceVideoIds: ['tiffxdan_40m_lower_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
  { exerciseId: 'db_hip_thrust', sourceVideoIds: ['tiffxdan_40m_lower_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'single_leg_glute_bridge', sourceVideoIds: ['tiffxdan_40m_lower_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20 },
  { exerciseId: 'db_russian_twist', sourceVideoIds: ['tiffxdan_30m_supersets'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['low_back'] },
  { exerciseId: 'starfish_crunch', sourceVideoIds: ['tiffxdan_10m_abs', 'tiffxdan_30m_supersets'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 50, defaultRestSec: 10 },
  { exerciseId: 'plank_knee_tuck', sourceVideoIds: ['tiffxdan_10m_abs'], verifiedInVideo: true, circuitRole: 'core', cameraZone: 'floor', trackingMode: 'manual_rep', defaultWorkSec: 50, defaultRestSec: 10, jointStress: ['wrist', 'shoulder'] },
  { exerciseId: 'bulgarian_split_squat', sourceVideoIds: ['tiffxdan_40m_lower_db'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
  { exerciseId: 'step_up_knee_drive', sourceVideoIds: ['tiffxdan_40m_lower_db', 'tiffxdan_30m_compound'], verifiedInVideo: true, circuitRole: 'lower', cameraZone: 'standing', trackingMode: 'manual_rep', defaultWorkSec: 40, defaultRestSec: 20, jointStress: ['knee'] },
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
  {
    id: 'tiffxdan_25m_upper_db',
    title: 'TIFFxDAN 25m Upper DB',
    creator: 'TIFFxDAN',
    videoId: 'N3zJWu8XNYE',
    equipment: 'dumbbells',
    durationMin: 25,
    workSec: 40,
    restSec: 20,
    waterBreakAfterBlockIndex: 0,
    blocks: [
      {
        label: 'Block 1 · Standing Upper',
        role: 'upper',
        cameraZone: 'standing',
        rounds: 2,
        exerciseIds: ['db_single_arm_row', 'db_arnold_press', 'db_cross_body_curl', 'db_row', 'db_reverse_fly', 'db_lateral_raise'],
      },
      {
        label: 'Block 2 · Floor Push & Press',
        role: 'upper',
        cameraZone: 'floor',
        rounds: 2,
        exerciseIds: ['db_floor_press', 'db_floor_chest_fly', 'close_grip_pushup'],
      },
      {
        label: 'Finisher · Arms',
        role: 'finisher',
        cameraZone: 'standing',
        rounds: 1,
        exerciseIds: ['db_bicep_curl', 'db_tricep_extension', 'db_overhead_press'],
      },
    ],
  },
  {
    id: 'tiffxdan_10m_abs',
    title: 'TIFFxDAN 10m Abs',
    creator: 'TIFFxDAN',
    videoId: '1lwdHYBTNHQ',
    equipment: 'none',
    durationMin: 10,
    workSec: 50,
    restSec: 10,
    waterBreakAfterBlockIndex: -1,
    blocks: [
      {
        label: 'No-Repeat Core Circuit',
        role: 'core',
        cameraZone: 'floor',
        rounds: 1,
        exerciseIds: ['bicycle_crunch', 'reverse_crunch', 'flutter_kicks', 'sit_up', 'heel_taps', 'plank_knee_tuck', 'starfish_crunch', 'dead_bug'],
      },
    ],
  },
  {
    id: 'tiffxdan_20m_hiit',
    title: 'TIFFxDAN 20m Cardio HIIT',
    creator: 'TIFFxDAN',
    videoId: 'aB85Y6GA5NA',
    equipment: 'none',
    durationMin: 20,
    workSec: 35,
    restSec: 15,
    waterBreakAfterBlockIndex: 0,
    blocks: [
      {
        label: 'Circuit A · Standing HIIT',
        role: 'cardio',
        cameraZone: 'standing',
        rounds: 2,
        exerciseIds: ['bodyweight_squat', 'lateral_skaters', 'curtsy_lunge', 'jumping_jacks', 'high_knees', 'burpees'],
      },
      {
        label: 'Circuit B · Floor Push & Core',
        role: 'core',
        cameraZone: 'floor',
        rounds: 1,
        exerciseIds: ['blast_off_pushup', 'bicycle_crunch', 'plank_up_down', 'reverse_crunch', 'flutter_kicks', 'mountain_climbers', 'pushup'],
      },
    ],
  },
  {
    id: 'tiffxdan_40m_lower_db',
    title: 'TIFFxDAN 40m Lower DB',
    creator: 'TIFFxDAN',
    videoId: 'lXyecHbGYiA',
    equipment: 'dumbbells',
    durationMin: 40,
    workSec: 40,
    restSec: 20,
    waterBreakAfterBlockIndex: 1,
    blocks: [
      {
        label: 'Circuit 1 · Quads & Posterior',
        role: 'lower',
        cameraZone: 'standing',
        rounds: 1,
        exerciseIds: ['goblet_squat', 'db_rdl', 'db_lunge', 'db_sumo_squat', 'db_calf_raise'],
      },
      {
        label: 'Circuit 2 · Single-Leg & Power',
        role: 'lower',
        cameraZone: 'standing',
        rounds: 1,
        exerciseIds: ['curtsy_lunge', 'db_stiff_leg_deadlift', 'db_swing', 'db_calf_raise'],
      },
      {
        label: 'Circuit 3 · Floor Glutes & Core',
        role: 'lower',
        cameraZone: 'floor',
        rounds: 1,
        exerciseIds: ['db_hip_thrust', 'single_leg_glute_bridge', 'glute_bridge', 'bicycle_crunch', 'flutter_kicks', 'reverse_crunch'],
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
