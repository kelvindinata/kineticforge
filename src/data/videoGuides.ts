export interface VideoGuideAsset {
  file: string;
  slug: string;
  bytes: number;
  durationSec: number;
}

/**
 * Self-hosted CC0-1.0 bodyweight & dumbbell demonstration loops from
 * `namnq/workout-free-videos@v2.2.0` (commit 40ec65fc6587397f1b026e14319780ff7424eb58).
 * Excluded from initial SW precache and cached on-demand via Workbox `CacheFirst`.
 */
export const VIDEO_GUIDES: Record<string, VideoGuideAsset> = {
  pushup: { file: 'video-guides/push-up.mp4', slug: 'push-up', bytes: 454253, durationSec: 6.7 },
  goblet_squat: { file: 'video-guides/dumbbell-goblet-squat.mp4', slug: 'dumbbell-goblet-squat', bytes: 306857, durationSec: 4.2 },
  db_rdl: { file: 'video-guides/dumbbell-romanian-deadlift.mp4', slug: 'dumbbell-romanian-deadlift', bytes: 432524, durationSec: 9.3 },
  db_row: { file: 'video-guides/bent-over-dumbbell-row.mp4', slug: 'bent-over-dumbbell-row', bytes: 353855, durationSec: 6 },
  db_lateral_raise: { file: 'video-guides/dumbbell-lateral-raise.mp4', slug: 'dumbbell-lateral-raise', bytes: 317798, durationSec: 6.8 },
  db_bicep_curl: { file: 'video-guides/alternating-standing-dumbbell-curl.mp4', slug: 'alternating-standing-dumbbell-curl', bytes: 211959, durationSec: 4.8 },
  dead_bug: { file: 'video-guides/dead-bug.mp4', slug: 'dead-bug', bytes: 353641, durationSec: 4.7 },
  glute_bridge: { file: 'video-guides/bodyweight-glute-bridge.mp4', slug: 'bodyweight-glute-bridge', bytes: 430006, durationSec: 6.5 },
  db_lunge: { file: 'video-guides/dumbbell-walking-lunge.mp4', slug: 'dumbbell-walking-lunge', bytes: 1015919, durationSec: 12.7 },
  db_front_raise: { file: 'video-guides/dumbbell-front-raise.mp4', slug: 'dumbbell-front-raise', bytes: 226708, durationSec: 4.3 },
  db_reverse_fly: { file: 'video-guides/bent-over-dumbbell-reverse-fly.mp4', slug: 'bent-over-dumbbell-reverse-fly', bytes: 326201, durationSec: 4.5 },
  db_hammer_curl: { file: 'video-guides/standing-hammer-curl.mp4', slug: 'standing-hammer-curl', bytes: 268462, durationSec: 5 },
  db_farmers_walk: { file: 'video-guides/farmers-walk.mp4', slug: 'farmers-walk', bytes: 727110, durationSec: 6.5 },
  db_shrug: { file: 'video-guides/dumbbell-shrug.mp4', slug: 'dumbbell-shrug', bytes: 395334, durationSec: 8 },
  db_side_bend: { file: 'video-guides/dumbbell-side-bends.mp4', slug: 'dumbbell-side-bends', bytes: 218988, durationSec: 4.5 },
  db_stiff_leg_deadlift: { file: 'video-guides/dumbbell-stiff-leg-deadlift.mp4', slug: 'dumbbell-stiff-leg-deadlift', bytes: 320014, durationSec: 8.3 },
  bw_calf_raise: { file: 'video-guides/bodyweight-standing-calf-raise.mp4', slug: 'bodyweight-standing-calf-raise', bytes: 213477, durationSec: 3 },
  bw_jump_squat: { file: 'video-guides/bodyweight-jump-squat.mp4', slug: 'bodyweight-jump-squat', bytes: 256900, durationSec: 4.3 },
  curtsy_lunge: { file: 'video-guides/curtsy-lunge.mp4', slug: 'curtsy-lunge', bytes: 404049, durationSec: 5.7 },
  glute_kickback: { file: 'video-guides/glute-kick-back.mp4', slug: 'glute-kick-back', bytes: 297297, durationSec: 4.5 },
  nordic_hamstring_curl: { file: 'video-guides/nordic-hamstring-curl.mp4', slug: 'nordic-hamstring-curl', bytes: 625988, durationSec: 8 },
  superman: { file: 'video-guides/superman.mp4', slug: 'superman', bytes: 507965, durationSec: 8 },
  sit_up: { file: 'video-guides/sit-up.mp4', slug: 'sit-up', bytes: 355090, durationSec: 5 },
  lying_leg_raise: { file: 'video-guides/lying-floor-leg-raise.mp4', slug: 'lying-floor-leg-raise', bytes: 593734, durationSec: 8 },
  side_plank_hip_dip: { file: 'video-guides/side-plank-with-hip-dip.mp4', slug: 'side-plank-with-hip-dip', bytes: 188361, durationSec: 4 },
  rollover_v_sit: { file: 'video-guides/rollover-into-v-sits.mp4', slug: 'rollover-into-v-sits', bytes: 621886, durationSec: 6.8 },
  hip_crossover_90_90: { file: 'video-guides/90-90-hip-crossover.mp4', slug: '90-90-hip-crossover', bytes: 349763, durationSec: 4.5 },
  lateral_lunge_reach: { file: 'video-guides/alternating-lateral-lunge-with-overhead-reach.mp4', slug: 'alternating-lateral-lunge-with-overhead-reach', bytes: 756229, durationSec: 8 },
  deep_squat_pry: { file: 'video-guides/deep-squat-prying.mp4', slug: 'deep-squat-prying', bytes: 501514, durationSec: 8 },
  rocking_frog_stretch: { file: 'video-guides/rocking-frog-stretch.mp4', slug: 'rocking-frog-stretch', bytes: 350385, durationSec: 6.5 },
  cradle_walk: { file: 'video-guides/cradle-walk.mp4', slug: 'cradle-walk', bytes: 569861, durationSec: 8 },
  fire_hydrant_circles: { file: 'video-guides/fire-hydrant-circles.mp4', slug: 'fire-hydrant-circles', bytes: 432945, durationSec: 6.8 },
  hip_capsule_mob: { file: 'video-guides/kneeling-posterior-hip-capsule-mobilization.mp4', slug: 'kneeling-posterior-hip-capsule-mobilization', bytes: 449470, durationSec: 6.5 },
  cradle_walk_lunge: { file: 'video-guides/cradle-walk-to-forward-lunge.mp4', slug: 'cradle-walk-to-forward-lunge', bytes: 954646, durationSec: 10.8 },
  quadruped_thoracic_rot: { file: 'video-guides/quadruped-extension-rotation.mp4', slug: 'quadruped-extension-rotation', bytes: 324675, durationSec: 4.5 },
};

export function hasVideoGuide(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(VIDEO_GUIDES, id);
}

export function videoGuideUrls(ids: readonly string[], base = '/'): string[] {
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return [...new Set(ids.flatMap((id) => (VIDEO_GUIDES[id] ? [`${normalizedBase}${VIDEO_GUIDES[id].file}`] : [])))];
}
