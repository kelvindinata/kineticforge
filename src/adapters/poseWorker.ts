import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { NormalizedLandmark } from '../engines/formEvaluator';

type IncomingMessage =
  | { type: 'init'; baseUrl: string }
  | { type: 'frame'; bitmap: ImageBitmap; timestampMs: number }
  | { type: 'close' };

type OutgoingMessage =
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'error'; message: string }
  | {
      type: 'landmarks';
      landmarks: NormalizedLandmark[] | null;
      timestampMs: number;
      frameWidth: number;
      frameHeight: number;
    };

let landmarker: PoseLandmarker | null = null;
let lastVideoTimeMs = -1;

async function initLandmarker(baseUrl: string): Promise<'GPU' | 'CPU'> {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const wasmRoot = `${normalizedBase}mediapipe/wasm`;
  const modelAssetPath = `${normalizedBase}mediapipe/pose_landmarker_lite.task`;

  const vision = await FilesetResolver.forVisionTasks(wasmRoot);

  // Use WASM SIMD CPU delegate inside the Web Worker to avoid OffscreenCanvas WebGL stalls,
  // and verify with a real 1-frame warmup inference before reporting 'ready'.
  landmarker = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath,
      delegate: 'CPU',
    },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });

  if (typeof OffscreenCanvas !== 'undefined') {
    const warmupCanvas = new OffscreenCanvas(64, 64);
    const warmupBitmap = warmupCanvas.transferToImageBitmap();
    try {
      lastVideoTimeMs = 1;
      landmarker.detectForVideo(warmupBitmap, lastVideoTimeMs);
    } finally {
      warmupBitmap.close();
    }
  }

  return 'CPU';
}

self.onmessage = async (event: MessageEvent<IncomingMessage>) => {
  const msg = event.data;

  if (msg.type === 'init') {
    try {
      const delegate = await initLandmarker(msg.baseUrl);
      const out: OutgoingMessage = { type: 'ready', delegate };
      self.postMessage(out);
    } catch (err) {
      landmarker?.close();
      landmarker = null;
      const out: OutgoingMessage = {
        type: 'error',
        message: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(out);
    }
    return;
  }

  if (msg.type === 'frame') {
    const { bitmap, timestampMs } = msg;
    try {
      if (!landmarker) {
        return;
      }
      const safeTs = timestampMs > lastVideoTimeMs ? timestampMs : lastVideoTimeMs + 1;
      lastVideoTimeMs = safeTs;

      const result = landmarker.detectForVideo(bitmap, safeTs);
      const raw = result.landmarks?.[0] ?? null;
      const landmarks: NormalizedLandmark[] | null = raw
        ? raw.map((pt) => ({
            x: pt.x,
            y: pt.y,
            z: pt.z,
            visibility: pt.visibility ?? 0,
          }))
        : null;

      const out: OutgoingMessage = {
        type: 'landmarks',
        landmarks,
        timestampMs: safeTs,
        frameWidth: bitmap.width,
        frameHeight: bitmap.height,
      };
      self.postMessage(out);
    } catch (err) {
      const out: OutgoingMessage = {
        type: 'error',
        message: err instanceof Error ? err.message : String(err),
      };
      self.postMessage(out);
    } finally {
      bitmap.close();
    }
    return;
  }

  if (msg.type === 'close') {
    landmarker?.close();
    landmarker = null;
    self.close();
  }
};
