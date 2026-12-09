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

if (missing.length > 0) {
  console.error('BUILD FAILED — Required offline PWA / MediaPipe assets are missing:');
  for (const item of missing) {
    console.error(`  - ${item}`);
  }
  console.error('Run `npm run assets:mediapipe` to fetch and bundle local MediaPipe assets.');
  process.exit(1);
}

console.log('Offline asset verification passed (MediaPipe WASM, pose_landmarker_lite.task, PWA icons present).');
