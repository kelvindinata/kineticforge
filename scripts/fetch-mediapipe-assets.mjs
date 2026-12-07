import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = process.cwd();
const WASM_SRC = path.join(ROOT, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const WASM_DEST = path.join(ROOT, 'public', 'mediapipe', 'wasm');
const MODEL_DEST = path.join(ROOT, 'public', 'mediapipe', 'pose_landmarker_lite.task');
const META_DEST = path.join(ROOT, 'public', 'mediapipe', 'assets-manifest.json');

// Pinned v1 float16 model URL (avoid mutable /latest/)
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

async function main() {
  if (!fs.existsSync(WASM_SRC)) {
    throw new Error(`MediaPipe WASM source directory not found: ${WASM_SRC}. Run npm install first.`);
  }

  fs.mkdirSync(WASM_DEST, { recursive: true });
  const wasmFiles = fs.readdirSync(WASM_SRC);
  for (const file of wasmFiles) {
    fs.copyFileSync(path.join(WASM_SRC, file), path.join(WASM_DEST, file));
  }
  console.log(`Copied ${wasmFiles.length} MediaPipe WASM files to public/mediapipe/wasm/`);

  if (!fs.existsSync(MODEL_DEST) || fs.statSync(MODEL_DEST).size < 1_000_000) {
    console.log(`Downloading pinned pose_landmarker_lite.task from ${MODEL_URL}...`);
    const res = await fetch(MODEL_URL);
    if (!res.ok) {
      throw new Error(`Failed to download pose_landmarker_lite.task: HTTP ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 1_000_000) {
      throw new Error(`Downloaded model unexpectedly small (${buf.byteLength} bytes)`);
    }
    fs.writeFileSync(MODEL_DEST, buf);
    console.log(`Saved pose_landmarker_lite.task (${(buf.byteLength / 1024 / 1024).toFixed(2)} MB)`);
  } else {
    console.log('pose_landmarker_lite.task already present locally.');
  }

  const modelBytes = fs.readFileSync(MODEL_DEST);
  const sha256 = crypto.createHash('sha256').update(modelBytes).digest('hex');
  fs.writeFileSync(
    META_DEST,
    JSON.stringify(
      {
        tasksVisionVersion: '0.10.21',
        modelUrl: MODEL_URL,
        modelBytes: modelBytes.byteLength,
        modelSha256: sha256,
        wasmFiles: wasmFiles.sort(),
      },
      null,
      2,
    ),
  );
  console.log(`Recorded asset manifest (sha256: ${sha256.slice(0, 12)}...)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
