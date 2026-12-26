import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const REQUIRED_FILES = [
  'public/mediapipe/pose_landmarker_lite.task',
  'public/mediapipe/wasm/vision_wasm_internal.js',
  'public/mediapipe/wasm/vision_wasm_internal.wasm',
  'public/mediapipe/wasm/vision_wasm_nosimd_internal.js',
  'public/mediapipe/wasm/vision_wasm_nosimd_internal.wasm',
  'public/icons/icon-192.svg',
  'public/icons/icon-512.svg',
  'public/icons/icon-192.png',
  'public/icons/icon-512.png',
];

const missing = [];
for (const rel of REQUIRED_FILES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
    missing.push(rel);
  }
}

const modelPath = path.join(ROOT, 'public/mediapipe/pose_landmarker_lite.task');
if (fs.existsSync(modelPath) && fs.statSync(modelPath).size < 1_000_000) {
  missing.push('public/mediapipe/pose_landmarker_lite.task (corrupt/truncated < 1 MB)');
}

const voiceManifestPath = path.join(ROOT, 'public/audio/voice/brian/manifest.json');
let verifiedVoiceClips = 0;
if (!fs.existsSync(voiceManifestPath) || fs.statSync(voiceManifestPath).size === 0) {
  missing.push('public/audio/voice/brian/manifest.json');
} else {
  const manifest = JSON.parse(fs.readFileSync(voiceManifestPath, 'utf8'));
  const clips = Object.values(manifest.clips ?? {});
  verifiedVoiceClips = clips.length;
  if (verifiedVoiceClips < 100) {
    missing.push(`public/audio/voice/brian/manifest.json (expected >= 100 clips, found ${verifiedVoiceClips})`);
  }
  for (const clip of clips) {
    const mp3Path = path.join(ROOT, 'public/audio/voice/brian', clip.file);
    if (!fs.existsSync(mp3Path) || fs.statSync(mp3Path).size < 512) {
      missing.push(`public/audio/voice/brian/${clip.file}`);
    }
  }
}

// Verify the reviewed anatomical inventory and prevent partial guide releases.
const anatomyManifest = path.join(ROOT, 'public/anatomy-v1/manifest.json');
let anatomyCount = 0;
if (!fs.existsSync(anatomyManifest)) {
  missing.push('public/anatomy-v1/manifest.json');
} else {
  const assets = JSON.parse(fs.readFileSync(anatomyManifest, 'utf8'));
  anatomyCount = Object.keys(assets).length;
  for (const {clip, poster} of Object.values(assets)) {
    for (const rel of [clip, poster]) {
      if (!/^anatomy-v1\/[a-z0-9_-]+-[0-9a-f]{10}\.(mp4|webp)$/.test(rel) || !fs.existsSync(path.join(ROOT,'public',rel)) || fs.statSync(path.join(ROOT,'public',rel)).size < 512) {
        missing.push('public/' + rel);
      }
    }
  }
  if (anatomyCount < 25) missing.push('anatomy inventory is incomplete');
}

// Verify self-hosted CC0 home/dumbbell exercise video guides (cached on demand, not precached).
const videoGuideManifest = path.join(ROOT, 'public/video-guides/manifest.json');
let videoGuideCount = 0;
if (!fs.existsSync(videoGuideManifest)) {
  missing.push('public/video-guides/manifest.json');
} else {
  const vm = JSON.parse(fs.readFileSync(videoGuideManifest, 'utf8'));
  const entries = Object.values(vm.clips ?? {});
  videoGuideCount = entries.length;
  if (videoGuideCount < 35) {
    missing.push(`public/video-guides/manifest.json (expected >= 35 clips, found ${videoGuideCount})`);
  }
  for (const clip of entries) {
    const rel = clip?.file;
    if (!rel || !/^video-guides\/[a-z0-9-]+\.mp4$/.test(rel) || !fs.existsSync(path.join(ROOT, 'public', rel)) || fs.statSync(path.join(ROOT, 'public', rel)).size < 512) {
      missing.push(`public/${rel}`);
    }
  }
}

if (missing.length > 0) {
  console.error('BUILD FAILED — Required offline PWA / MediaPipe / Voice assets are missing:');
  for (const item of missing) {
    console.error(`  - ${item}`);
  }
  console.error('Run `npm run assets:mediapipe`, `npm run voice:generate`, or `node scripts/fetch-cc0-videos.mjs` to populate missing assets.');
  process.exit(1);
}

console.log(
  `Offline asset verification passed (MediaPipe WASM, pose_landmarker_lite.task, PWA icons, ${verifiedVoiceClips} Brian Neural MP3 clips, ${anatomyCount} anatomical guide mappings, and ${videoGuideCount} CC0 video guides present).`,
);
