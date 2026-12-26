import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SOURCE_REPO = 'namnq/workout-free-videos';
const VERSION = 'v2.2.0';
const COMMIT = '40ec65fc6587397f1b026e14319780ff7424eb58';
const LICENSE = 'CC0-1.0';
const RAW_BASE = `https://raw.githubusercontent.com/${SOURCE_REPO}/${VERSION}`;
const OUT_DIR = path.join(process.cwd(), 'public', 'video-guides');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');

/** Explicit 35-item slug -> KineticForge exerciseId mapping (bodyweight & dumbbells only). */
export const CC0_VIDEO_MAP = [
  // 9 existing exercise IDs
  ['push-up', 'pushup'],
  ['dumbbell-goblet-squat', 'goblet_squat'],
  ['dumbbell-romanian-deadlift', 'db_rdl'],
  ['bent-over-dumbbell-row', 'db_row'],
  ['dumbbell-lateral-raise', 'db_lateral_raise'],
  ['alternating-standing-dumbbell-curl', 'db_bicep_curl'],
  ['dead-bug', 'dead_bug'],
  ['bodyweight-glute-bridge', 'glute_bridge'],
  ['dumbbell-walking-lunge', 'db_lunge'],
  // 26 new curated home/dumbbell IDs
  ['dumbbell-front-raise', 'db_front_raise'],
  ['bent-over-dumbbell-reverse-fly', 'db_reverse_fly'],
  ['standing-hammer-curl', 'db_hammer_curl'],
  ['farmers-walk', 'db_farmers_walk'],
  ['dumbbell-shrug', 'db_shrug'],
  ['dumbbell-side-bends', 'db_side_bend'],
  ['dumbbell-stiff-leg-deadlift', 'db_stiff_leg_deadlift'],
  ['bodyweight-standing-calf-raise', 'bw_calf_raise'],
  ['bodyweight-jump-squat', 'bw_jump_squat'],
  ['curtsy-lunge', 'curtsy_lunge'],
  ['glute-kick-back', 'glute_kickback'],
  ['nordic-hamstring-curl', 'nordic_hamstring_curl'],
  ['superman', 'superman'],
  ['sit-up', 'sit_up'],
  ['lying-floor-leg-raise', 'lying_leg_raise'],
  ['side-plank-with-hip-dip', 'side_plank_hip_dip'],
  ['rollover-into-v-sits', 'rollover_v_sit'],
  ['90-90-hip-crossover', 'hip_crossover_90_90'],
  ['alternating-lateral-lunge-with-overhead-reach', 'lateral_lunge_reach'],
  ['deep-squat-prying', 'deep_squat_pry'],
  ['rocking-frog-stretch', 'rocking_frog_stretch'],
  ['cradle-walk', 'cradle_walk'],
  ['fire-hydrant-circles', 'fire_hydrant_circles'],
  ['kneeling-posterior-hip-capsule-mobilization', 'hip_capsule_mob'],
  ['cradle-walk-to-forward-lunge', 'cradle_walk_lunge'],
  ['quadruped-extension-rotation', 'quadruped_thoracic_rot'],
];

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function isValidMp4(buf) {
  return buf.byteLength >= 512 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
}

async function run() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const metaRes = await fetch(`${RAW_BASE}/data/exercises.json`);
  if (!metaRes.ok) {
    throw new Error(`Failed to fetch exercises.json: HTTP ${metaRes.status}`);
  }
  const allEntries = await metaRes.json();
  const bySlug = new Map(allEntries.map((entry) => [entry.slug, entry]));

  const clips = {};
  let downloaded = 0;
  let reused = 0;
  let totalBytes = 0;

  for (const [slug, exerciseId] of CC0_VIDEO_MAP) {
    const entry = bySlug.get(slug);
    if (!entry?.video?.sha256) {
      throw new Error(`Slug "${slug}" missing from upstream exercises.json at ${VERSION}`);
    }
    const expectedHash = entry.video.sha256.toLowerCase();
    const filename = `${slug}.mp4`;
    const destPath = path.join(OUT_DIR, filename);

    if (fs.existsSync(destPath)) {
      const existingBuf = fs.readFileSync(destPath);
      if (isValidMp4(existingBuf) && sha256(existingBuf) === expectedHash) {
        reused += 1;
        totalBytes += existingBuf.byteLength;
        clips[exerciseId] = {
          file: `video-guides/${filename}`,
          slug,
          bytes: existingBuf.byteLength,
          sha256: expectedHash,
          durationSec: entry.video.durationSec ?? 0,
        };
        continue;
      }
    }

    const url = `${RAW_BASE}/media/video/${filename}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (!isValidMp4(buf)) {
      throw new Error(`Invalid MP4 header for ${filename} (${buf.byteLength} bytes)`);
    }
    const actualHash = sha256(buf);
    if (actualHash !== expectedHash) {
      throw new Error(`SHA-256 mismatch for ${filename}: expected ${expectedHash}, got ${actualHash}`);
    }

    const tmpPath = `${destPath}.tmp`;
    fs.writeFileSync(tmpPath, buf);
    fs.renameSync(tmpPath, destPath);
    downloaded += 1;
    totalBytes += buf.byteLength;
    clips[exerciseId] = {
      file: `video-guides/${filename}`,
      slug,
      bytes: buf.byteLength,
      sha256: actualHash,
      durationSec: entry.video.durationSec ?? 0,
    };
    console.log(`Verified ${filename} -> ${exerciseId} (${Math.round(buf.byteLength / 1024)} KB)`);
  }

  const manifest = {
    source: `https://github.com/${SOURCE_REPO}`,
    version: VERSION,
    commit: COMMIT,
    license: LICENSE,
    count: Object.keys(clips).length,
    totalBytes,
    clips,
  };
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(
    `Done: ${manifest.count} clips verified (${downloaded} downloaded, ${reused} reused, ${(totalBytes / (1024 * 1024)).toFixed(2)} MB).`,
  );
}

run().catch((err) => {
  console.error('fetch-cc0-videos failed:', err);
  process.exit(1);
});
