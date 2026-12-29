import type { VoiceLanguage } from '../types/domain';

export interface RoutineStep {
  id: string;
  name: string;
  nameId: string;
  durationSec: number;
  cue: Record<VoiceLanguage, string>;
}

export type RoutineFocus = 'lower' | 'upper' | 'full_body' | 'cardio_hiit';

const WARMUP_ROUTINES: Record<RoutineFocus, RoutineStep[]> = {
  lower: [
    {
      id: 'wu_march_jacks',
      name: 'Light Ghost Jump Rope / March',
      nameId: 'Lompat Tali Bayangan / Jalan di Tempat',
      durationSec: 45,
      cue: {
        'en-US': 'Warm up your ankles and raise heart rate with light rhythmic hops or brisk marching.',
        'id-ID': 'Panaskan pergelangan kaki dan naikkan detak jantung dengan lompatan ringan atau jalan cepat di tempat.',
      },
    },
    {
      id: 'wu_leg_swings',
      name: 'Front & Side Leg Swings',
      nameId: 'Ayunan Kaki Depan & Samping',
      durationSec: 45,
      cue: {
        'en-US': 'Hold a wall for balance; swing each leg smoothly front-to-back and side-to-side to open the hips.',
        'id-ID': 'Pegang dinding untuk keseimbangan; ayunkan kaki perlahan ke depan-belakang dan samping untuk membuka pinggul.',
      },
    },
    {
      id: 'wu_worlds_greatest',
      name: "World's Greatest Stretch (Lunge + Twist)",
      nameId: 'Lunge + Putaran Dada',
      durationSec: 60,
      cue: {
        'en-US': 'Step into a deep lunge, drop inside elbow toward your ankle, then reach high toward the ceiling. Switch sides.',
        'id-ID': 'Langkah lunge dalam, turunkan siku ke arah mata kaki lalu putar lengan ke atas langit-langit. Ganti sisi.',
      },
    },
    {
      id: 'wu_bw_squat_prep',
      name: 'Slow Bodyweight Squat Prep + Pause',
      nameId: 'Persiapan Squat Pelan + Tahan',
      durationSec: 45,
      cue: {
        'en-US': 'Perform slow bodyweight squats with a 2-second pause at the bottom, pushing knees gently out.',
        'id-ID': 'Lakukan squat berat badan perlahan dengan jeda dua detik di bawah sambil mendorong lutut keluar.',
      },
    },
    {
      id: 'cradle_walk',
      name: 'Cradle Walk',
      nameId: 'Cradle Walk',
      durationSec: 40,
      cue: {
        'en-US': 'Lift one shin and hug it toward the chest, rise tall onto your standing toes, then switch sides.',
        'id-ID': 'Peluk satu tulang kering ke arah dada, naik tinggi, lalu melangkah ganti sisi.',
      },
    },
    {
      id: 'fire_hydrant_circles',
      name: 'Fire Hydrant Circles',
      nameId: 'Fire Hydrant Circles',
      durationSec: 40,
      cue: {
        'en-US': 'On hands and knees, keep torso still and draw big controlled circles with each knee.',
        'id-ID': 'Posisi merangkak, jaga tubuh stabil dan putar lutut membentuk lingkaran besar.',
      },
    },
  ],
  upper: [
    {
      id: 'wu_arm_circles',
      name: 'Arm Circles & Shoulder Rolls',
      nameId: 'Putaran Lengan & Bahu',
      durationSec: 45,
      cue: {
        'en-US': 'Start with small controlled circles forward and backward, gradually expanding to warm up shoulder joints.',
        'id-ID': 'Mulai dengan putaran kecil ke depan dan belakang, lalu perbesar perlahan untuk memanaskan sendi bahu.',
      },
    },
    {
      id: 'wu_band_pullapart',
      name: 'Chest Opener & Scapular Squeezes',
      nameId: 'Buka Dada & Kencangkan Belikat',
      durationSec: 45,
      cue: {
        'en-US': 'Sweep arms wide with thumbs pointing back, squeezing your shoulder blades together cleanly.',
        'id-ID': 'Rentangkan lengan lebar dengan ibu jari ke belakang, kencangkan tulang belikat secara terkontrol.',
      },
    },
    {
      id: 'wu_cat_cow',
      name: 'Cat-Cow Thoracic Mobility',
      nameId: 'Mobilitas Punggung Cat-Cow',
      durationSec: 45,
      cue: {
        'en-US': 'On hands and knees, alternate arching and rounding your upper back smoothly with deep breaths.',
        'id-ID': 'Posisi merangkak, bergantian lengkungkan dan bulatkan punggung atas perlahan seirama napas.',
      },
    },
    {
      id: 'wu_scap_pushup',
      name: 'Scapular Push-ups & Wrist Rocks',
      nameId: 'Scapular Push-up & Pemanasan Pergelangan',
      durationSec: 45,
      cue: {
        'en-US': 'Rock gently over wrists, then keep elbows straight while protracting and retracting your shoulder blades.',
        'id-ID': 'Ayunkan beban pelan ke pergelangan tangan, lalu gerakkan belikat maju-mundur dengan siku tetap lurus.',
      },
    },
    {
      id: 'quadruped_thoracic_rot',
      name: 'Quadruped Thoracic Rotation',
      nameId: 'Rotasi Dada Merangkak',
      durationSec: 45,
      cue: {
        'en-US': 'Keep hips steady on all fours, open one elbow toward the ceiling following with your eyes, then switch sides.',
        'id-ID': 'Jaga pinggul stabil pada posisi merangkak, putar siku ke atas langit-langit, lalu kembali perlahan.',
      },
    },
  ],
  full_body: [
    {
      id: 'wu_fb_jump',
      name: 'Easy Ghost Jump Rope / Jumping Jacks',
      nameId: 'Lompat Tali Bayangan / Jumping Jacks Ringan',
      durationSec: 45,
      cue: {
        'en-US': 'Light continuous movement for 45 seconds to warm joints and elevate blood flow.',
        'id-ID': 'Gerakan ringan terus-menerus 45 detik untuk menghangatkan sendi dan melancarkan aliran darah.',
      },
    },
    {
      id: 'wu_fb_arm_hip',
      name: 'Arm Circles + Hip Openers',
      nameId: 'Putaran Lengan + Buka Pinggul',
      durationSec: 45,
      cue: {
        'en-US': 'Alternate big shoulder circles and knee-up hip rotations to lubricate upper and lower joints.',
        'id-ID': 'Bergantian putaran bahu lebar dan rotasi pinggul untuk melumasi sendi atas dan bawah.',
      },
    },
    {
      id: 'wu_fb_inchworm',
      name: 'Inchworm Walkouts',
      nameId: 'Inchworm Walkout',
      durationSec: 60,
      cue: {
        'en-US': 'Hinge at the hips, walk hands out to a crisp high plank, brace core for 1 second, and walk back up.',
        'id-ID': 'Condongkan pinggul, jalankan tangan ke posisi plank, tahan perut satu detik, lalu kembali berdiri.',
      },
    },
    {
      id: 'wu_fb_squat_twist',
      name: 'Bodyweight Squat + Reach',
      nameId: 'Squat Berat Badan + Raih Atas',
      durationSec: 45,
      cue: {
        'en-US': 'Easy depth squats reaching arms overhead at the top to groove both squat and overhead posture.',
        'id-ID': 'Squat nyaman lalu raih kedua tangan ke atas untuk melatih postur squat dan bahu.',
      },
    },
    {
      id: 'cradle_walk_lunge',
      name: 'Cradle Walk to Forward Lunge',
      nameId: 'Cradle Walk ke Lunge Depan',
      durationSec: 45,
      cue: {
        'en-US': 'Pull one shin toward chest to open the hip, then step into a controlled forward lunge. Alternate sides.',
        'id-ID': 'Peluk satu tulang kering ke dada untuk membuka pinggul, lalu melangkah lunge dengan dada tegak.',
      },
    },
  ],
  cardio_hiit: [
    {
      id: 'wu_hiit_bounce',
      name: 'Ankle Bounces & Calf Pumps',
      nameId: 'Pemanasan Pergelangan & Betis',
      durationSec: 45,
      cue: {
        'en-US': 'Light rhythmic bounces on the balls of your feet to prepare calves and Achilles tendons.',
        'id-ID': 'Pantulan ringan di ujung telapak kaki untuk menyiapkan betis dan pergelangan kaki.',
      },
    },
    {
      id: 'wu_hiit_butt_kicks',
      name: 'Easy Butt Kicks & High March',
      nameId: 'Butt Kicks & Jalan Lutut Tinggi',
      durationSec: 45,
      cue: {
        'en-US': 'Gradually build cadence while swinging arms naturally — stay at 50% effort.',
        'id-ID': 'Naikkan ritme perlahan sambil ayunkan lengan alami — jaga di 50 persen tenaga dulu.',
      },
    },
    {
      id: 'wu_hiit_lateral',
      name: 'Side-to-Side Lateral Lunges',
      nameId: 'Lunge Samping Kiri-Kanan',
      durationSec: 45,
      cue: {
        'en-US': 'Shift weight smoothly side-to-side to open adductors, groin, and ankles before fast intervals.',
        'id-ID': 'Pindahkan beban perlahan ke kiri dan kanan untuk membuka paha dalam dan pergelangan sebelum HIIT.',
      },
    },
    {
      id: 'wu_hiit_arm_swing',
      name: 'Dynamic Arm Swings & Torso Twists',
      nameId: 'Ayunan Lengan & Putaran Pinggang',
      durationSec: 45,
      cue: {
        'en-US': 'Loose rhythmic torso rotations and shoulder swings — shake out tension before Round 1.',
        'id-ID': 'Putaran pinggang santai dan ayunan bahu — lepaskan ketegangan sebelum Ronde 1.',
      },
    },
    {
      id: 'lateral_lunge_reach',
      name: 'Lateral Lunge with Reach',
      nameId: 'Lunge Samping + Raih Atas',
      durationSec: 45,
      cue: {
        'en-US': 'Step wide and sit into one hip while reaching both arms overhead. Alternate sides with control.',
        'id-ID': 'Langkah lebar ke samping, raih kedua tangan ke atas, dan ganti sisi dengan terkontrol.',
      },
    },
  ],
};

const COOLDOWN_ROUTINES: Record<RoutineFocus, RoutineStep[]> = {
  lower: [
    {
      id: 'cd_quad',
      name: 'Standing Quad Stretch (Left & Right)',
      nameId: 'Peregangan Paha Depan (Kiri & Kanan)',
      durationSec: 60,
      cue: {
        'en-US': 'Pull heel gently toward glute, knees together, tuck pelvis slightly. Hold 30 seconds each side.',
        'id-ID': 'Tarik tumit pelan ke arah bokong, rapatkan lutut. Tahan 30 detik setiap sisi.',
      },
    },
    {
      id: 'cd_hamstring',
      name: 'Seated / Standing Hamstring Fold',
      nameId: 'Peregangan Hamstring',
      durationSec: 45,
      cue: {
        'en-US': 'Hinge softly forward with a relaxed neck until you feel a comfortable stretch along the back of your thighs.',
        'id-ID': 'Condongkan tubuh pelan ke depan dengan leher rileks hingga terasa tarikan nyaman di paha belakang.',
      },
    },
    {
      id: 'cd_figure4',
      name: 'Figure-4 Glute & Hip Stretch',
      nameId: 'Peregangan Glutes & Pinggul (Figure-4)',
      durationSec: 60,
      cue: {
        'en-US': 'Lie on your back, cross ankle over opposite knee, and hug thigh gently toward your chest. 30s per side.',
        'id-ID': 'Berbaring terlentang, silangkan mata kaki di atas lutut lawan, tarik paha pelan ke dada. 30 detik per sisi.',
      },
    },
    {
      id: 'cd_calf_breath',
      name: 'Calf Stretch & Slow Box Breathing',
      nameId: 'Peregangan Betis & Napas Dalam',
      durationSec: 45,
      cue: {
        'en-US': 'Press back heel gently into the floor while inhaling 4 seconds and exhaling slowly for 6 seconds.',
        'id-ID': 'Tekan tumit belakang perlahan ke lantai sambil tarik napas 4 detik dan embuskan pelan 6 detik.',
      },
    },
  ],
  upper: [
    {
      id: 'cd_chest_door',
      name: 'Chest & Front Shoulder Opener',
      nameId: 'Peregangan Dada & Bahu Depan',
      durationSec: 45,
      cue: {
        'en-US': 'Clasp hands behind your back or rest forearm on a doorway and gently open your chest.',
        'id-ID': 'Kaitkan tangan di belakang punggung atau tempelkan lengan di kusen pintu untuk membuka dada perlahan.',
      },
    },
    {
      id: 'cd_cross_shoulder',
      name: 'Cross-Body Shoulder & Triceps Stretch',
      nameId: 'Peregangan Bahu & Trisep',
      durationSec: 60,
      cue: {
        'en-US': 'Draw one arm across chest then reach behind head to stretch triceps. 30 seconds each side.',
        'id-ID': 'Tarik satu lengan menyilang dada lalu raih belakang kepala untuk trisep. 30 detik per sisi.',
      },
    },
    {
      id: 'cd_childs_pose',
      name: "Child's Pose Lat Stretch",
      nameId: "Child's Pose Peregangan Punggung",
      durationSec: 60,
      cue: {
        'en-US': 'Sit hips back toward heels, walk fingertips far forward, and let your lats and upper back lengthen.',
        'id-ID': 'Turunkan pinggul ke tumit, julurkan jari jauh ke depan, biarkan punggung dan bahu memanjang rileks.',
      },
    },
    {
      id: 'cd_neck_breath',
      name: 'Neck Release & Deep Exhales',
      nameId: 'Relaksasi Leher & Napas Panjang',
      durationSec: 45,
      cue: {
        'en-US': 'Drop shoulders away from ears, tilt ear gently side-to-side, and take 4 slow calming breaths.',
        'id-ID': 'Turunkan bahu dari telinga, miringkan kepala perlahan ke kiri-kanan, dan tarik 4 napas dalam menenangkan.',
      },
    },
  ],
  full_body: [
    {
      id: 'cd_fb_child',
      name: "Child's Pose + Side Reach",
      nameId: "Child's Pose + Tarikan Samping",
      durationSec: 50,
      cue: {
        'en-US': 'Sink hips to heels and walk hands slightly left then right to stretch lats and lower back.',
        'id-ID': 'Turunkan pinggul ke tumit lalu geser tangan pelan ke kiri dan kanan untuk meregangkan punggung.',
      },
    },
    {
      id: 'cd_fb_hip_flexor',
      name: 'Kneeling Hip Flexor & Chest Stretch',
      nameId: 'Peregangan Pinggul & Dada Berlutut',
      durationSec: 60,
      cue: {
        'en-US': 'Half-kneeling stance, squeeze back glute gently and reach arm overhead. 30 seconds each side.',
        'id-ID': 'Posisi setengah berlutut, kencangkan bokong belakang pelan sambil angkat lengan ke atas. 30 detik per sisi.',
      },
    },
    {
      id: 'cd_fb_hamstring',
      name: 'Standing Hamstring & Calf Stretch',
      nameId: 'Peregangan Hamstring & Betis',
      durationSec: 50,
      cue: {
        'en-US': 'Extend front heel with toes up and hinge gently forward until you feel a smooth stretch.',
        'id-ID': 'Luruskan kaki depan dengan ujung jari ke atas lalu condongkan badan pelan.',
      },
    },
    {
      id: 'cd_fb_breath',
      name: 'Slow Recovery Breathing',
      nameId: 'Pendinginan Napas Teratur',
      durationSec: 45,
      cue: {
        'en-US': 'Inhale smoothly through your nose for 4 seconds, exhale through your mouth for 6 seconds to lower heart rate.',
        'id-ID': 'Tarik napas pelan lewat hidung 4 detik, embuskan panjang 6 detik untuk menurunkan detak jantung.',
      },
    },
  ],
  cardio_hiit: [
    {
      id: 'cd_hiit_walk',
      name: 'Slow Walk & Shake-Out',
      nameId: 'Jalan Pelan & Lemaskan Tubuh',
      durationSec: 60,
      cue: {
        'en-US': 'Keep moving slowly around the room — never stop abruptly after HIIT; let your heart rate ease down.',
        'id-ID': 'Tetap berjalan pelan di ruangan — jangan langsung duduk setelah HIIT agar detak jantung turun bertahap.',
      },
    },
    {
      id: 'cd_hiit_calf',
      name: 'Deep Calf & Achilles Stretch',
      nameId: 'Peregangan Betis & Pergelangan Kaki',
      durationSec: 60,
      cue: {
        'en-US': 'Essential after Ghost Jump Rope and High Knees: lean into a wall with straight then slightly bent back knee.',
        'id-ID': 'Penting setelah lompat tali dan high knees: dorong dinding dengan lutut belakang lurus lalu sedikit tekuk.',
      },
    },
    {
      id: 'cd_hiit_quad_hip',
      name: 'Quad & Hip Flexor Release',
      nameId: 'Peregangan Paha Depan & Pinggul',
      durationSec: 60,
      cue: {
        'en-US': 'Stretch each quad and hip gently for 30 seconds while breathing slowly.',
        'id-ID': 'Regangkan paha depan dan pinggul masing-masing 30 detik sambil bernapas perlahan.',
      },
    },
    {
      id: 'cd_hiit_fold',
      name: 'Forward Fold & Deep Breathing',
      nameId: 'Forward Fold & Napas Dalam',
      durationSec: 45,
      cue: {
        'en-US': 'Relax shoulders and hamstrings with slow 4-in, 6-out recovery breaths. Great session!',
        'id-ID': 'Rilekskan bahu dan paha belakang dengan napas 4 detik masuk, 6 detik keluar. Latihan hebat!',
      },
    },
  ],
};

const stretch = (id:string,name:string,nameId:string,en:string,idCue:string):RoutineStep=>({
  id,name,nameId,durationSec:45,cue:{'en-US':en,'id-ID':idCue}
});
const upper=[
  stretch('quadruped_thoracic_rot','Quadruped Thoracic Rotation','Rotasi Dada Merangkak','Keep hips steady, rotate elbow toward the ceiling, and return smoothly.','Jaga pinggul stabil, putar siku ke arah langit-langit, lalu kembali pelan.'),
  stretch('triceps','Overhead triceps stretch','Peregangan trisep','Reach behind your head. Support the elbow lightly and switch halfway.','Tekuk siku di belakang kepala. Topang perlahan lalu ganti sisi.'),
  stretch('wrist','Wrist and forearm release','Peregangan lengan bawah','Reach forward, palm out. Gently guide fingers back and switch sides.','Luruskan lengan, telapak ke depan. Tarik jari perlahan lalu ganti sisi.'),
  stretch('bend','Standing lat reach','Peregangan sisi tubuh','Reach overhead and lean gently to the opposite side. Switch halfway.','Angkat lengan dan miringkan badan perlahan ke sisi berlawanan. Ganti sisi.'),
  ...COOLDOWN_ROUTINES.upper
];
const lower=[
  stretch('hip_crossover_90_90','90/90 Hip Crossover','90/90 Hip Crossover','Keep shoulders grounded and slowly sweep both knees side to side.','Jaga bahu tetap di lantai dan ayunkan kedua lutut perlahan ke kiri dan kanan.'),
  stretch('deep_squat_pry','Deep Squat Pry','Deep Squat Pry','Sink low with heels down, press knees open with elbows, and shift slowly.','Jongkok dalam dengan tumit menempel, buka lutut dengan siku, geser perlahan.'),
  stretch('rocking_frog_stretch','Rocking Frog Stretch','Rocking Frog Stretch','Spread knees wide and rock hips gently back and forth for a smooth groin stretch.','Lebarkan lutut lalu ayunkan pinggul pelan ke belakang dan depan.'),
  stretch('hip_capsule_mob','Kneeling Hip Capsule Mobilization','Mobilitas Kapsul Pinggul Berlutut','Shift hips back gently and breathe deeply into the outer hip stretch.','Dorong pinggul perlahan ke belakang dan bernapas dalam.'),
  stretch('butterfly','Seated butterfly','Peregangan kupu-kupu','Bring soles together and sit tall. Let knees relax without pressing.','Satukan telapak kaki dan duduk tegak. Rilekskan lutut tanpa ditekan.'),
  stretch('side','Standing inner thigh stretch','Peregangan paha dalam','Shift weight to one bent knee, other leg long. Switch sides slowly.','Tekuk satu lutut, luruskan kaki lainnya. Ganti sisi perlahan.'),
  COOLDOWN_ROUTINES.full_body[1],...COOLDOWN_ROUTINES.lower
];
export function exerciseFocus(ex:import('./exercises').ExerciseDefinition):RoutineFocus {
  if(ex.category==='cardio'||ex.category==='hiit') return 'cardio_hiit';
  if(['squat','hinge','lunge'].includes(ex.movementPattern)) return 'lower';
  return ex.movementPattern==='core'?'full_body':'upper';
}
export function pickWarmupAndCooldown(focus:RoutineFocus, rotation=0, stretching=false) {
  const pool=focus==='upper'?upper:focus==='lower'?lower:focus==='cardio_hiit'
    ? [...lower,...COOLDOWN_ROUTINES.cardio_hiit.slice(1)]
    : upper.flatMap((item,i)=>[item,lower[i]]);
  const offset=rotation*(focus==='full_body'?2:1);
  const steps=Array.from({length:stretching?6:focus==='cardio_hiit'?3:4},(_,i)=>pool[(offset+i)%pool.length]);
  if(focus==='cardio_hiit') steps.unshift(COOLDOWN_ROUTINES.cardio_hiit[0]);
  return {warmUp:WARMUP_ROUTINES[focus],cooldown:steps};
}
