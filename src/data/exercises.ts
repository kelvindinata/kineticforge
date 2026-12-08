import type { DifficultyLevel, LoadMode, MovementPattern, VoiceLanguage } from '../types/domain';

export interface ExerciseDefinition {
  id: string;
  name: string;
  nameId: string;
  category: 'strength' | 'calisthenics' | 'conditioning';
  loadMode: LoadMode;
  bilateralDumbbell?: boolean;
  movementPattern: MovementPattern;
  difficulty: DifficultyLevel;
  requiredToolIds: string[];
  progressionFamily: string;
  swapFallbackIds: string[];
  cameraAngleHint: 'Side View 90°' | 'Front View' | 'Front / 45° View';
  formScoringEnabled: boolean;
  formTrackKind?: 'squat' | 'pushup' | 'hinge' | 'press';
  startPhotoPath: string;
  startPhotoCaption: string;
  cues: string[];
  spokenInstructions: Record<VoiceLanguage, string>;
  defaultSets: number;
  defaultReps: number;
  defaultWorkSec?: number;
  defaultRestSec: number;
}

export const EXERCISES: ExerciseDefinition[] = [
  {
    id: 'bodyweight_squat',
    name: 'Bodyweight / Calisthenics Squat',
    nameId: 'Squat Berat Badan',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'squat',
    difficulty: 'beginner',
    requiredToolIds: [],
    progressionFamily: 'squat',
    swapFallbackIds: ['goblet_squat', 'db_lunge'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'squat',
    startPhotoPath: 'exercise-guides/bodyweight_squat.jpg',
    startPhotoCaption: 'Feet shoulder-width, chest tall, hands clasped or forward for balance.',
    cues: [
      'Controlled 2s descent below parallel, 1s controlled ascent',
      'Keep knees tracking over toes without collapsing inward',
      'Use +kg for weighted vest/pack or 0.00 kg for strict BW',
    ],
    spokenInstructions: {
      'en-US':
        'Bodyweight Squat. Stand sideways to the camera. Control a two-second descent below parallel, keep knees tracking over toes, and drive up tall.',
      'id-ID':
        'Squat Berat Badan. Berdiri menyamping dari kamera. Turun terkontrol dua detik hingga di bawah paralel, jaga lutut searah jari kaki, lalu dorong naik dengan mantap.',
    },
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 60,
  },
  {
    id: 'goblet_squat',
    name: 'Dumbbell Goblet Squat',
    nameId: 'Dumbbell Goblet Squat',
    category: 'strength',
    loadMode: 'bb_total',
    movementPattern: 'squat',
    difficulty: 'beginner',
    requiredToolIds: ['adjustable_dumbbells'],
    progressionFamily: 'squat',
    swapFallbackIds: ['bodyweight_squat', 'barbell_squat'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'squat',
    startPhotoPath: 'exercise-guides/goblet_squat.jpg',
    startPhotoCaption: 'Hold dumbbell vertically tight against sternum with elbows tucked straight down.',
    cues: [
      'Hold single dumbbell close to sternum; elbows tucked down',
      'Sit hips between knees with upright chest',
      'Stand tall to full hip and knee lockout',
    ],
    spokenInstructions: {
      'en-US':
        'Dumbbell Goblet Squat. Stand sideways to the camera. Cup the dumbbell tight against your chest, elbows tucked down, drop hips between knees, and drive up strong.',
      'id-ID':
        'Dumbbell Goblet Squat. Berdiri menyamping dari kamera. Pegang dumbbell rapat di depan dada dengan siku mengarah ke bawah, turunkan pinggul di antara lutut, lalu dorong naik kuat.',
    },
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSec: 90,
  },
  {
    id: 'barbell_squat',
    name: 'Barbell Squat',
    nameId: 'Barbell Squat',
    category: 'strength',
    loadMode: 'bb_total',
    movementPattern: 'squat',
    difficulty: 'intermediate',
    requiredToolIds: ['barbell'],
    progressionFamily: 'squat',
    swapFallbackIds: ['goblet_squat', 'db_lunge', 'bodyweight_squat'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'squat',
    startPhotoPath: 'exercise-guides/barbell_squat.jpg',
    startPhotoCaption: 'Bar resting evenly across upper traps, hands outside shoulders, chest proud.',
    cues: [
      'Brace core, descend 2s until hips reach parallel (knee ≤ 95°)',
      'Keep full foot planted; drive evenly out of the hole (1s)',
      'Position phone 2–3m to your side so shoulder, hip, knee & ankle stay visible',
    ],
    spokenInstructions: {
      'en-US':
        'Barbell Squat. Stand sideways to the camera so your full body stays visible. Brace your core, lower for two seconds to parallel, and drive up strong!',
      'id-ID':
        'Barbell Squat. Posisikan tubuh menyamping 90 derajat dari kamera agar seluruh badan terlihat. Kencangkan perut, turun dua detik sampai sejajar, lalu dorong naik kuat!',
    },
    defaultSets: 4,
    defaultReps: 8,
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
    difficulty: 'expert',
    requiredToolIds: ['adjustable_dumbbells'],
    progressionFamily: 'squat',
    swapFallbackIds: ['goblet_squat', 'bodyweight_squat'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    startPhotoPath: 'exercise-guides/db_lunge.jpg',
    startPhotoCaption: 'Staggered split stance, back heel elevated, dumbbells hanging straight at sides.',
    cues: [
      'Drop back knee straight down under hip; drive through front mid-foot',
      'Keep torso tall and pelvis square',
    ],
    spokenInstructions: {
      'en-US':
        'Dumbbell Split Squat. Keep your chest tall, drop your back knee straight down under your hip, and drive cleanly through your front foot.',
      'id-ID':
        'Dumbbell Split Squat. Jaga dada tetap tegak, turunkan lutut belakang lurus ke bawah pinggul, lalu dorong naik lewat telapak kaki depan.',
    },
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSec: 90,
  },
  {
    id: 'incline_pushup',
    name: 'Incline Push-up',
    nameId: 'Incline Push-up',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'pushup',
    difficulty: 'beginner',
    requiredToolIds: [],
    progressionFamily: 'pushup',
    swapFallbackIds: ['pushup'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'pushup',
    startPhotoPath: 'exercise-guides/pushup.jpg',
    startPhotoCaption: 'Hands elevated on sturdy bench/edge under shoulders, rigid straight body line.',
    cues: [
      'Place hands on a stable bench or sturdy edge, body straight from head to heels',
      'Lower chest with elbows ~45°, press to full lockout',
    ],
    spokenInstructions: {
      'en-US':
        'Incline Push-up. Hands on a sturdy elevated surface, keep a straight plank line, lower chest under control, and press all the way up.',
      'id-ID':
        'Incline Push-up. Letakkan tangan di permukaan kokoh, jaga garis tubuh lurus, turunkan dada terkontrol, lalu dorong penuh ke atas.',
    },
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 60,
  },
  {
    id: 'pushup',
    name: 'Push-up',
    nameId: 'Push-up',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'pushup',
    difficulty: 'intermediate',
    requiredToolIds: [],
    progressionFamily: 'pushup',
    swapFallbackIds: ['incline_pushup'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'pushup',
    startPhotoPath: 'exercise-guides/pushup.jpg',
    startPhotoCaption: 'High plank with hands directly under shoulders and straight shoulder-hip-ankle line.',
    cues: [
      'Keep straight shoulder–hip–ankle line; avoid sagging hips',
      'Lower chest until elbows reach ≤ 95°, press to full lockout',
    ],
    spokenInstructions: {
      'en-US':
        'Push-up. Side view to the camera. Hold a crisp high plank, lower your chest with elbows tucked at forty-five degrees, and press to full lockout!',
      'id-ID':
        'Push-up. Posisikan tubuh menyamping dari kamera. Jaga garis tubuh lurus seperti plank, turunkan dada dengan siku 45 derajat, lalu dorong penuh ke atas!',
    },
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 75,
  },
  {
    id: 'archer_pushup',
    name: 'Archer / Decline Push-up',
    nameId: 'Archer / Decline Push-up',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'pushup',
    difficulty: 'expert',
    requiredToolIds: [],
    progressionFamily: 'pushup',
    swapFallbackIds: ['pushup'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'pushup',
    startPhotoPath: 'exercise-guides/pushup.jpg',
    startPhotoCaption: 'Feet elevated or wide archer hand stance with tight hollow core brace.',
    cues: [
      'Elevate feet on bench or shift load to one arm per rep',
      'Keep hips square and brace abs tightly through full range',
    ],
    spokenInstructions: {
      'en-US':
        'Archer or Decline Push-up. Lock your core tight, lower under slow control, and drive powerfully through your working arm.',
      'id-ID':
        'Archer atau Decline Push-up. Kencangkan perut, turunkan tubuh dengan kontrol penuh, lalu dorong kuat ke posisi awal.',
    },
    defaultSets: 4,
    defaultReps: 8,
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
    requiredToolIds: ['barbell'],
    progressionFamily: 'hinge',
    swapFallbackIds: ['db_rdl', 'bodyweight_hinge'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'hinge',
    startPhotoPath: 'exercise-guides/rdl.svg',
    startPhotoCaption: 'Barbell at mid-thigh, shoulders packed back, soft fixed knee bend.',
    cues: [
      'Soft fixed knee bend; push hips straight back keeping bar close to thighs',
      'Stop at hamstring stretch without rounding lower back; snap hips forward',
    ],
    spokenInstructions: {
      'en-US':
        'Romanian Deadlift. Side view to the camera. Soft knee bend, push your hips straight back keeping weight close to your thighs, then drive hips forward!',
      'id-ID':
        'Romanian Deadlift. Berdiri menyamping dari kamera. Tekuk lutut sedikit, dorong pinggul lurus ke belakang dengan beban dekat paha, lalu dorong pinggul maju!',
    },
    defaultSets: 3,
    defaultReps: 8,
    defaultRestSec: 120,
  },
  {
    id: 'db_rdl',
    name: 'Dumbbell RDL',
    nameId: 'Dumbbell RDL',
    category: 'strength',
    loadMode: 'db_per_hand',
    bilateralDumbbell: true,
    movementPattern: 'hinge',
    difficulty: 'beginner',
    requiredToolIds: ['adjustable_dumbbells'],
    progressionFamily: 'hinge',
    swapFallbackIds: ['rdl', 'bodyweight_hinge'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'hinge',
    startPhotoPath: 'exercise-guides/rdl.svg',
    startPhotoCaption: 'Dumbbells resting in front of thighs, proud chest, soft knee bend.',
    cues: [
      'Keep dumbbells grazing thighs as you hinge hips straight back',
      'Keep knee angle steady so it stays a hip hinge, not a squat',
    ],
    spokenInstructions: {
      'en-US':
        'Dumbbell RDL. Stand sideways. Keep a soft steady knee bend, slide dumbbells down your thighs by pushing hips back, and squeeze glutes at the top.',
      'id-ID':
        'Dumbbell RDL. Berdiri menyamping. Jaga tekukan lutut tetap stabil, dorong pinggul ke belakang sambil dumbbell menyusuri paha, lalu kencangkan glutes di atas.',
    },
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSec: 90,
  },
  {
    id: 'bodyweight_hinge',
    name: 'Single-Leg Bodyweight Hinge',
    nameId: 'Hip Hinge Satu Kaki',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'hinge',
    difficulty: 'beginner',
    requiredToolIds: [],
    progressionFamily: 'hinge',
    swapFallbackIds: ['db_rdl', 'rdl'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: true,
    formTrackKind: 'hinge',
    startPhotoPath: 'exercise-guides/rdl.svg',
    startPhotoCaption: 'Soft knee bend, hips square, hinge torso forward while reaching back heel long.',
    cues: [
      'Hinge cleanly at the hip with flat back and soft standing knee',
      'Drive through mid-foot to return tall',
    ],
    spokenInstructions: {
      'en-US':
        'Bodyweight Hip Hinge. Keep your back flat and knee soft, hinge smoothly at the hips, and stand tall.',
      'id-ID':
        'Hip Hinge Berat Badan. Jaga punggung rata dan lutut sedikit tekuk, condongkan pinggul terkontrol, lalu berdiri tegak.',
    },
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 60,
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
    requiredToolIds: ['adjustable_dumbbells'],
    progressionFamily: 'press',
    swapFallbackIds: ['pike_pushup'],
    cameraAngleHint: 'Front / 45° View',
    formScoringEnabled: true,
    formTrackKind: 'press',
    startPhotoPath: 'exercise-guides/db_overhead_press.jpg',
    startPhotoCaption: 'Dumbbells racked at shoulder height, forearms vertical, elbows slightly forward.',
    cues: [
      'Log weight per hand; face front/45° to camera for lockout & symmetry tracking',
      'Press evenly overhead to full elbow lockout without arching lower back',
    ],
    spokenInstructions: {
      'en-US':
        'Dumbbell Overhead Press. Face the camera at a slight angle. Rack dumbbells at shoulders, brace your core, and press both arms smoothly to full overhead lockout!',
      'id-ID':
        'Dumbbell Overhead Press. Menghadap ke kamera. Posisikan dumbbell di bahu, kencangkan perut, lalu dorong kedua lengan lurus penuh ke atas secara seimbang!',
    },
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSec: 90,
  },
  {
    id: 'pike_pushup',
    name: 'Pike Push-up (Shoulder Calisthenics)',
    nameId: 'Pike Push-up (Bahu Kalistenik)',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'press',
    difficulty: 'beginner',
    requiredToolIds: [],
    progressionFamily: 'press',
    swapFallbackIds: ['db_overhead_press'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    startPhotoPath: 'exercise-guides/pushup.jpg',
    startPhotoCaption: 'Inverted V pike stance, hips high, hands shoulder-width apart.',
    cues: [
      'Hips high in an inverted V, lower top of head ahead of hands',
      'Press straight back up through shoulders',
    ],
    spokenInstructions: {
      'en-US':
        'Pike Push-up. Raise hips high into an inverted V, lower head gently forward of your hands, and press strongly back up.',
      'id-ID':
        'Pike Push-up. Angkat pinggul tinggi membentuk huruf V terbalik, turunkan kepala sedikit di depan tangan, lalu dorong kuat kembali ke atas.',
    },
    defaultSets: 3,
    defaultReps: 10,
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
    requiredToolIds: ['pullup_bar'],
    progressionFamily: 'pull',
    swapFallbackIds: ['db_row', 'towel_row'],
    cameraAngleHint: 'Front View',
    formScoringEnabled: false,
    startPhotoPath: 'exercise-guides/pullup.jpg',
    startPhotoCaption: 'Full dead-hang grip slightly wider than shoulders with lats actively engaged.',
    cues: [
      'Start from dead hang, drive elbows toward ribs until chin clears bar',
      'Use negative weight (-kg) for band assistance or +kg for weighted pull-ups',
    ],
    spokenInstructions: {
      'en-US':
        'Pull-up. Start from a solid dead hang, pull your elbows down toward your ribs until your chin clears the bar, and lower under control!',
      'id-ID':
        'Pull-up. Mulai dari posisi gantung penuh, tarik siku ke arah rusuk hingga dagu melewati palang, lalu turun perlahan dengan kontrol!',
    },
    defaultSets: 4,
    defaultReps: 6,
    defaultRestSec: 120,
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
    requiredToolIds: ['adjustable_dumbbells'],
    progressionFamily: 'pull',
    swapFallbackIds: ['pullup', 'towel_row'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    startPhotoPath: 'exercise-guides/db_row.jpg',
    startPhotoCaption: '45° hip hinge, flat neutral back, dumbbells hanging straight below shoulders.',
    cues: [
      'Hinge hips back ~45°, pull dumbbells toward lower ribs',
      'Pause briefly at top squeeze; lower with 2s control',
    ],
    spokenInstructions: {
      'en-US':
        'Dumbbell Bent-Over Row. Hinge hips back with a flat spine, pull dumbbells toward your lower ribs, squeeze at the top, and lower for two seconds.',
      'id-ID':
        'Dumbbell Bent-Over Row. Condongkan pinggul dengan punggung rata, tarik dumbbell ke arah rusuk bawah, tahan sebentar, lalu turun dua detik.',
    },
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSec: 90,
  },
  {
    id: 'towel_row',
    name: 'Bodyweight Door/Table Row',
    nameId: 'Row Berat Badan',
    category: 'calisthenics',
    loadMode: 'bw_tiered',
    movementPattern: 'row',
    difficulty: 'beginner',
    requiredToolIds: [],
    progressionFamily: 'pull',
    swapFallbackIds: ['db_row', 'pullup'],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    startPhotoPath: 'exercise-guides/db_row.jpg',
    startPhotoCaption: 'Lean back with straight torso gripping sturdy anchor/bar, squeeze shoulder blades.',
    cues: [
      'Keep body rigid, pull chest toward hands by squeezing shoulder blades together',
      'Lower slowly to full arm extension',
    ],
    spokenInstructions: {
      'en-US':
        'Bodyweight Row. Keep your torso rigid, pull your chest cleanly toward your hands, and squeeze your back muscles.',
      'id-ID':
        'Row Berat Badan. Jaga tubuh tetap lurus, tarik dada ke arah tangan sambil kencangkan punggung atas.',
    },
    defaultSets: 3,
    defaultReps: 12,
    defaultRestSec: 60,
  },
  {
    id: 'plank_interval',
    name: 'Hollow / Plank Core Hold',
    nameId: 'Plank / Hollow Core Hold',
    category: 'conditioning',
    loadMode: 'bw_tiered',
    movementPattern: 'core',
    difficulty: 'beginner',
    requiredToolIds: [],
    progressionFamily: 'core',
    swapFallbackIds: [],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    startPhotoPath: 'exercise-guides/plank_interval.svg',
    startPhotoCaption: 'Elbows stacked directly beneath shoulders, flat rigid line from head to heels.',
    cues: [
      'Posterior pelvic tilt, brace abs tightly, breathe steadily',
      'Use Interval Mode for timed work/rest rounds',
    ],
    spokenInstructions: {
      'en-US':
        'Plank Core Hold. Stack elbows under shoulders, tuck your pelvis slightly, brace your abs hard, and breathe steadily!',
      'id-ID':
        'Plank Core Hold. Posisikan siku tepat di bawah bahu, tarik panggul sedikit, kencangkan perut kuat, dan bernapas teratur!',
    },
    defaultSets: 3,
    defaultReps: 1,
    defaultWorkSec: 40,
    defaultRestSec: 20,
  },
];

export function getExerciseById(id: string): ExerciseDefinition | undefined {
  return EXERCISES.find((ex) => ex.id === id);
}
