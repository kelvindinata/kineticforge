import type { LoadMode, MovementPattern, VoiceLanguage } from '../types/domain';

export interface ExerciseDefinition {
  id: string;
  name: string;
  nameId: string;
  category: 'strength' | 'calisthenics' | 'conditioning';
  loadMode: LoadMode;
  bilateralDumbbell?: boolean;
  movementPattern: MovementPattern;
  difficulty: 'beginner' | 'intermediate' | 'expert';
  cameraAngleHint: 'Side View 90°' | 'Front View' | 'Front / 45° View';
  formScoringEnabled: boolean;
  cues: string[];
  spokenInstructions: Record<VoiceLanguage, string>;
  defaultWorkSec?: number;
  defaultRestSec: number;
}

export const EXERCISES: ExerciseDefinition[] = [
  {
    id: 'barbell_squat',
    name: 'Barbell Squat',
    nameId: 'Barbell Squat',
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
    spokenInstructions: {
      'en-US':
        'Barbell Squat. Stand sideways to the camera so your full body is visible. Brace your core, lower for two seconds until hips reach parallel, then drive up strong.',
      'id-ID':
        'Barbell Squat. Posisikan tubuh menyamping 90 derajat dari kamera agar seluruh badan terlihat. Kencangkan perut, turun dua detik sampai pinggul sejajar lutut, lalu dorong naik dengan kuat.',
    },
    defaultRestSec: 120,
  },
  {
    id: 'goblet_squat',
    name: 'Dumbbell Goblet Squat',
    nameId: 'Dumbbell Goblet Squat',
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
    spokenInstructions: {
      'en-US':
        'Dumbbell Goblet Squat. Stand sideways to the camera. Hold the dumbbell tight against your chest, sit down between your knees with chest tall, and lock out at the top.',
      'id-ID':
        'Dumbbell Goblet Squat. Berdiri menyamping dari kamera. Pegang dumbbell rapat di depan dada, turunkan pinggul di antara lutut dengan dada tegap, lalu berdiri penuh.',
    },
    defaultRestSec: 90,
  },
  {
    id: 'bodyweight_squat',
    name: 'Bodyweight / Calisthenics Squat',
    nameId: 'Squat Berat Badan',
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
    spokenInstructions: {
      'en-US':
        'Bodyweight Squat. Turn sideways to the camera. Control a two-second descent below parallel, keep knees tracking over toes, and stand tall.',
      'id-ID':
        'Squat Berat Badan. Posisikan tubuh menyamping dari kamera. Turun terkontrol selama dua detik hingga di bawah paralel, jaga lutut searah jari kaki, lalu berdiri tegak.',
    },
    defaultRestSec: 60,
  },
  {
    id: 'pushup',
    name: 'Push-up',
    nameId: 'Push-up',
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
    spokenInstructions: {
      'en-US':
        'Push-up. Keep a straight line from shoulders to ankles, lower your chest with elbows at forty-five degrees, and press to full lockout.',
      'id-ID':
        'Push-up. Jaga garis lurus dari bahu sampai pergelangan kaki, turunkan dada dengan siku sekitar 45 derajat, lalu dorong hingga lengan lurus penuh.',
    },
    defaultRestSec: 75,
  },
  {
    id: 'pullup',
    name: 'Pull-up',
    nameId: 'Pull-up',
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
    spokenInstructions: {
      'en-US':
        'Pull-up. Start from a dead hang, drive your elbows down toward your ribs until your chin clears the bar, and lower under control.',
      'id-ID':
        'Pull-up. Mulai dari posisi menggantung penuh, tarik siku ke arah rusuk hingga dagu melewati palang, lalu turun perlahan dengan kontrol.',
    },
    defaultRestSec: 120,
  },
  {
    id: 'db_overhead_press',
    name: 'Dumbbell Overhead Press',
    nameId: 'Dumbbell Overhead Press',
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
    spokenInstructions: {
      'en-US':
        'Dumbbell Overhead Press. Brace your core so your lower back stays neutral, press straight overhead to full lockout, and lower under control.',
      'id-ID':
        'Dumbbell Overhead Press. Kencangkan perut agar punggung bawah tidak melengkung, dorong dumbbell lurus ke atas sampai siku terkunci, lalu turunkan perlahan.',
    },
    defaultRestSec: 90,
  },
  {
    id: 'db_row',
    name: 'Dumbbell Bent-Over Row',
    nameId: 'Dumbbell Bent-Over Row',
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
    spokenInstructions: {
      'en-US':
        'Dumbbell Bent-Over Row. Hinge your hips back with a flat back, pull the dumbbells toward your lower ribs, pause briefly, and lower for two seconds.',
      'id-ID':
        'Dumbbell Bent-Over Row. Condongkan pinggul ke belakang dengan punggung rata, tarik dumbbell ke arah rusuk bawah, tahan sebentar, lalu turunkan dua detik.',
    },
    defaultRestSec: 90,
  },
  {
    id: 'rdl',
    name: 'Romanian Deadlift (RDL)',
    nameId: 'Romanian Deadlift (RDL)',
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
    spokenInstructions: {
      'en-US':
        'Romanian Deadlift. Keep a soft knee bend, push your hips straight back with weight close to your legs, feel the hamstring stretch, and drive hips forward.',
      'id-ID':
        'Romanian Deadlift. Tekuk lutut sedikit saja, dorong pinggul lurus ke belakang dengan beban dekat paha, rasakan tarikan hamstring, lalu dorong pinggul maju.',
    },
    defaultRestSec: 120,
  },
  {
    id: 'db_lunge',
    name: 'Dumbbell Split Squat / Lunge',
    nameId: 'Dumbbell Split Squat / Lunge',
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
    spokenInstructions: {
      'en-US':
        'Dumbbell Split Squat. Keep your torso tall, drop your back knee straight down under your hip, and drive up through your front mid-foot.',
      'id-ID':
        'Dumbbell Split Squat. Jaga tubuh tetap tegak, turunkan lutut belakang lurus ke bawah pinggul, lalu dorong naik lewat telapak kaki depan.',
    },
    defaultRestSec: 90,
  },
  {
    id: 'plank_interval',
    name: 'Hollow / Plank Core Hold',
    nameId: 'Plank / Hollow Core Hold',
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
    spokenInstructions: {
      'en-US':
        'Hollow and Plank Core Hold. Tuck your pelvis slightly, brace your abs tight, keep your hips steady, and breathe evenly.',
      'id-ID':
        'Plank dan Hollow Core Hold. Tarik panggul sedikit ke dalam, kencangkan perut dengan kuat, jaga pinggul tetap stabil, dan bernapas teratur.',
    },
    defaultWorkSec: 40,
    defaultRestSec: 20,
  },
];

export function getExerciseById(id: string): ExerciseDefinition | undefined {
  return EXERCISES.find((ex) => ex.id === id);
}
