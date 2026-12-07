import type { LoadMode, MovementPattern } from '../types/domain';

export interface ExerciseDefinition {
  id: string;
  name: string;
  category: 'strength' | 'calisthenics' | 'conditioning';
  loadMode: LoadMode;
  bilateralDumbbell?: boolean;
  movementPattern: MovementPattern;
  difficulty: 'beginner' | 'intermediate' | 'expert';
  cameraAngleHint: 'Side View 90°' | 'Front View' | 'Front / 45° View';
  formScoringEnabled: boolean;
  cues: string[];
  defaultWorkSec?: number;
  defaultRestSec: number;
}

export const EXERCISES: ExerciseDefinition[] = [
  {
    id: 'barbell_squat',
    name: 'Barbell Squat',
    category: 'strength',
    loadMode: 'bb_total',
    movementPattern: 'squat',
    difficulty: 'intermediate',
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    cues: [
      'Brace core, descend 2s until hips reach parallel (knee ≤ 95°)',
      'Keep full foot planted; drive evenly out of the hole (1s)',
      'Position phone 2–3m to your side so shoulder, hip, knee & ankle stay visible',
    ],
    defaultRestSec: 120,
  },
  {
    id: 'goblet_squat',
    name: 'Dumbbell Goblet Squat',
    category: 'strength',
    loadMode: 'bb_total',
    movementPattern: 'squat',
    difficulty: 'beginner',
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    cues: [
      'Hold single dumbbell close to sternum; elbows tucked down',
      'Sit hips between knees with upright chest',
      'Stand tall to full hip and knee lockout',
    ],
    defaultRestSec: 90,
  },
  {
    id: 'bodyweight_squat',
    name: 'Bodyweight / Calisthenics Squat',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'squat',
    difficulty: 'beginner',
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    cues: [
      'Controlled 2s descent below parallel, 1s controlled ascent',
      'Keep knees tracking over toes without collapsing inward',
      'Use +kg for weighted vest/pack or 0.00 kg for strict BW',
    ],
    defaultRestSec: 60,
  },
  {
    id: 'pushup',
    name: 'Push-up',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'pushup',
    difficulty: 'beginner',
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    cues: [
      'Keep straight shoulder–hip–ankle line; avoid sagging hips',
      'Lower chest with elbows ~45° from ribs, press to full lockout',
    ],
    defaultRestSec: 75,
  },
  {
    id: 'pullup',
    name: 'Pull-up',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'pullup',
    difficulty: 'intermediate',
    cameraAngleHint: 'Front View',
    formScoringEnabled: false,
    cues: [
      'Start from dead hang, drive elbows toward ribs until chin clears bar',
      'Use negative weight (-kg) for band assistance or +kg for weighted pull-ups',
    ],
    defaultRestSec: 120,
  },
  {
    id: 'db_overhead_press',
    name: 'Dumbbell Overhead Press',
    category: 'strength',
    loadMode: 'db_per_hand',
    bilateralDumbbell: true,
    movementPattern: 'press',
    difficulty: 'intermediate',
    cameraAngleHint: 'Front / 45° View',
    formScoringEnabled: false,
    cues: [
      'Log weight per hand; press vertically without arching lower back',
      'Lock out elbows overhead with biceps near ears',
    ],
    defaultRestSec: 90,
  },
  {
    id: 'db_row',
    name: 'Dumbbell Bent-Over Row',
    category: 'strength',
    loadMode: 'db_per_hand',
    bilateralDumbbell: true,
    movementPattern: 'row',
    difficulty: 'beginner',
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    cues: [
      'Hinge hips back ~45°, pull dumbbells toward lower ribs',
      'Pause briefly at top squeeze; lower with 2s control',
    ],
    defaultRestSec: 90,
  },
  {
    id: 'rdl',
    name: 'Romanian Deadlift (RDL)',
    category: 'strength',
    loadMode: 'bb_total',
    movementPattern: 'hinge',
    difficulty: 'intermediate',
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    cues: [
      'Soft fixed knee bend; push hips straight back keeping bar close to thighs',
      'Stop at hamstring stretch without rounding lower back',
    ],
    defaultRestSec: 120,
  },
  {
    id: 'db_lunge',
    name: 'Dumbbell Split Squat / Lunge',
    category: 'strength',
    loadMode: 'db_per_hand',
    bilateralDumbbell: true,
    movementPattern: 'lunge',
    difficulty: 'intermediate',
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    cues: [
      'Drop back knee straight down under hip; drive through front mid-foot',
      'Keep torso tall and pelvis square',
    ],
    defaultRestSec: 90,
  },
  {
    id: 'plank_interval',
    name: 'Hollow / Plank Core Hold',
    category: 'conditioning',
    loadMode: 'bw_tiered',
    movementPattern: 'core',
    difficulty: 'beginner',
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    cues: [
      'Posterior pelvic tilt, brace abs tightly, breathe steadily',
      'Use Interval Mode for timed work/rest rounds',
    ],
    defaultWorkSec: 40,
    defaultRestSec: 20,
  },
];

export function getExerciseById(id: string): ExerciseDefinition | undefined {
  return EXERCISES.find((ex) => ex.id === id);
}
