import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import type { FrameDimensions, NormalizedLandmark } from '../engines/formEvaluator';
import type { PerformanceMode } from '../types/domain';
import { probeSupportedRecorderMimeType } from './vaultDB';

export type CameraFacingMode = 'user' | 'environment';
export type ModelState = 'idle' | 'loading' | 'ready' | 'error';
export type WorkerExecutionMode = 'worker' | 'main_thread' | 'none';

export interface PoseEngineStatus {
  modelState: ModelState;
  workerMode: WorkerExecutionMode;
  delegate?: 'GPU' | 'CPU';
  error?: string;
}

export interface PoseFrameCallbackData {
  landmarks: NormalizedLandmark[] | null;
  dims: FrameDimensions;
  timestampMs: number;
}

export interface OverlayHudSnapshot {
  repCount: number;
  kneeAngleDeg: number | null;
  statusMessage: string;
  trackingOk: boolean;
  isRecording: boolean;
  timerText?: string;
}

export interface RecordingResult {
  blob: Blob;
  mimeType: string;
  durationMs: number;
}

const SKELETON_EDGES: Array<[number, number]> = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
  [27, 31],
  [28, 32],
];

function fpsForMode(mode: PerformanceMode): number {
  if (mode === 'battery_10') return 10;
  if (mode === 'smooth_15') return 15;
  return 0;
}

export interface CoverCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function computeCoverCrop(
  videoW: number,
  videoH: number,
  canvasW: number,
  canvasH: number,
): CoverCropRect {
  if (videoW <= 0 || videoH <= 0 || canvasW <= 0 || canvasH <= 0) {
    return { sx: 0, sy: 0, sw: videoW, sh: videoH };
  }
  const videoAspect = videoW / videoH;
  const canvasAspect = canvasW / canvasH;
  if (videoAspect > canvasAspect) {
    const sw = videoH * canvasAspect;
    return { sx: (videoW - sw) / 2, sy: 0, sw, sh: videoH };
  }
  const sh = videoW / canvasAspect;
  return { sx: 0, sy: (videoH - sh) / 2, sw: videoW, sh };
}

export function resolveMediaPipeBaseUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  if (typeof window !== 'undefined' && window.location?.origin) {
    return new URL(base, window.location.origin).toString();
  }
  return base;
}

export class PoseEngineController {
  private videoEl: HTMLVideoElement | null = null;
  private canvasEl: HTMLCanvasElement | null = null;
  private stream: MediaStream | null = null;
  private facingMode: CameraFacingMode = 'user';
  private performanceMode: PerformanceMode = 'smooth_15';
  private status: PoseEngineStatus = { modelState: 'idle', workerMode: 'none' };

  private worker: Worker | null = null;
  private mainThreadLandmarker: PoseLandmarker | null = null;
  private lastMainTs = -1;
  private workerBusy = false;
  private lastInferAtMs = 0;
  private rafId: number | null = null;
  private latestLandmarks: NormalizedLandmark[] | null = null;
  private hudSnapshot: OverlayHudSnapshot = {
    repCount: 0,
    kneeAngleDeg: null,
    statusMessage: 'Camera idle',
    trackingOk: false,
    isRecording: false,
  };

  private recorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordingStartMs = 0;

  private onFrameCallback: ((data: PoseFrameCallbackData) => void) | null = null;
  private onStatusChange: ((status: PoseEngineStatus) => void) | null = null;

  constructor(callbacks?: {
    onFrame?: (data: PoseFrameCallbackData) => void;
    onStatusChange?: (status: PoseEngineStatus) => void;
  }) {
    this.onFrameCallback = callbacks?.onFrame ?? null;
    this.onStatusChange = callbacks?.onStatusChange ?? null;
  }

  private emitStatus(next: PoseEngineStatus): void {
    this.status = next;
    this.onStatusChange?.(next);
  }

  getStatus(): PoseEngineStatus {
    return this.status;
  }

  private routineCanvas: HTMLCanvasElement | null = null;

  setRoutineCanvas(canvas: HTMLCanvasElement | null): void {
    this.routineCanvas = canvas;
  }

  setHudSnapshot(snapshot: OverlayHudSnapshot): void {
    this.hudSnapshot = snapshot;
  }

  setPerformanceMode(mode: PerformanceMode): void {
    this.performanceMode = mode;
    if (mode === 'mirror_only') {
      this.latestLandmarks = null;
    } else if (
      this.stream &&
      (this.status.modelState === 'idle' || this.status.modelState === 'error')
    ) {
      void this.initPoseBackend();
    }
  }

  async initPoseBackend(options?: { forceMainThreadFallback?: boolean }): Promise<PoseEngineStatus> {
    if (this.status.modelState === 'ready' && !options?.forceMainThreadFallback) {
      return this.status;
    }

    this.disposePoseBackend();
    this.emitStatus({ modelState: 'loading', workerMode: 'none' });
    const baseUrl = resolveMediaPipeBaseUrl();

    if (!options?.forceMainThreadFallback && typeof Worker !== 'undefined' && typeof createImageBitmap === 'function') {
      const workerOk = await this.tryInitWorker(baseUrl);
      if (workerOk) return this.status;
    }

    // Fallback to main-thread MediaPipe PoseLandmarker (lazy-imported so bundle/tests stay fast)
    try {
      const { FilesetResolver, PoseLandmarker: PoseLandmarkerCtor } = await import(
        '@mediapipe/tasks-vision'
      );
      const vision = await FilesetResolver.forVisionTasks(`${baseUrl}mediapipe/wasm`);
      const modelAssetPath = `${baseUrl}mediapipe/pose_landmarker_lite.task`;
      let usedDelegate: 'GPU' | 'CPU' = 'GPU';
      try {
        this.mainThreadLandmarker = await PoseLandmarkerCtor.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      } catch {
        usedDelegate = 'CPU';
        this.mainThreadLandmarker = await PoseLandmarkerCtor.createFromOptions(vision, {
          baseOptions: { modelAssetPath, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      }
      this.emitStatus({ modelState: 'ready', workerMode: 'main_thread', delegate: usedDelegate });
      return this.status;
    } catch (err) {
      this.emitStatus({
        modelState: 'error',
        workerMode: 'none',
        error: err instanceof Error ? err.message : String(err),
      });
      return this.status;
    }
  }

  private tryInitWorker(baseUrl: string): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const fail = () => {
        if (settled) return;
        settled = true;
        this.worker?.terminate();
        this.worker = null;
        resolve(false);
      };

      try {
        // Classic worker (vite worker.format = 'iife') so MediaPipe importScripts() works cleanly in production
        const worker = new Worker(new URL('./poseWorker.ts', import.meta.url));
        this.worker = worker;

        const timeout = window.setTimeout(fail, 12_000);

        worker.onerror = () => {
          window.clearTimeout(timeout);
          fail();
        };

        worker.onmessage = (event: MessageEvent) => {
          const msg = event.data;
          if (!settled) {
            if (msg?.type === 'ready') {
              settled = true;
              window.clearTimeout(timeout);
              this.emitStatus({
                modelState: 'ready',
                workerMode: 'worker',
                delegate: msg.delegate,
              });
              resolve(true);
              return;
            }
            if (msg?.type === 'error') {
              window.clearTimeout(timeout);
              fail();
              return;
            }
          }

          if (msg?.type === 'landmarks') {
            this.workerBusy = false;
            this.latestLandmarks = msg.landmarks;
            this.onFrameCallback?.({
              landmarks: msg.landmarks,
              dims: { width: msg.frameWidth, height: msg.frameHeight },
              timestampMs: msg.timestampMs,
            });
          } else if (msg?.type === 'error') {
            this.workerBusy = false;
            this.latestLandmarks = null;
            this.emitStatus({
              modelState: 'error',
              workerMode: 'worker',
              error: msg.message || 'Pose worker frame error',
            });
          }
        };

        worker.postMessage({ type: 'init', baseUrl });
      } catch {
        fail();
      }
    });
  }

  /** Direct diagnostic probe used for automated smoke verification of worker & main-thread inference */
  async runSingleBitmapProbe(bitmap: ImageBitmap): Promise<{
    workerMode: WorkerExecutionMode;
    landmarkCount: number;
    error?: string;
  }> {
    if (this.status.modelState !== 'ready') {
      return { workerMode: this.status.workerMode, landmarkCount: 0, error: 'Model not ready' };
    }
    if (this.status.workerMode === 'worker' && this.worker) {
      return new Promise((resolve) => {
        const w = this.worker!;
        const prevHandler = w.onmessage;
        const timer = window.setTimeout(() => {
          w.onmessage = prevHandler;
          resolve({ workerMode: 'worker', landmarkCount: 0, error: 'Worker probe timeout' });
        }, 8000);
        w.onmessage = (ev: MessageEvent) => {
          if (ev.data?.type === 'landmarks' || ev.data?.type === 'error') {
            window.clearTimeout(timer);
            w.onmessage = prevHandler;
            if (ev.data.type === 'error') {
              resolve({ workerMode: 'worker', landmarkCount: 0, error: ev.data.message });
            } else {
              resolve({
                workerMode: 'worker',
                landmarkCount: Array.isArray(ev.data.landmarks) ? ev.data.landmarks.length : 0,
              });
            }
          }
        };
        w.postMessage({ type: 'frame', bitmap, timestampMs: performance.now() }, [bitmap]);
      });
    }
    if (this.status.workerMode === 'main_thread' && this.mainThreadLandmarker) {
      try {
        const ts = Math.max(performance.now(), this.lastMainTs + 1);
        this.lastMainTs = ts;
        const res = this.mainThreadLandmarker.detectForVideo(bitmap, ts);
        const count = res.landmarks?.[0]?.length ?? 0;
        return { workerMode: 'main_thread', landmarkCount: count };
      } catch (err) {
        return {
          workerMode: 'main_thread',
          landmarkCount: 0,
          error: err instanceof Error ? err.message : String(err),
        };
      } finally {
        bitmap.close();
      }
    }
    bitmap.close();
    return { workerMode: 'none', landmarkCount: 0, error: 'No pose backend active' };
  }

  async startCamera(
    videoEl: HTMLVideoElement,
    canvasEl: HTMLCanvasElement,
    facingMode: CameraFacingMode,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    this.stopCamera();
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.facingMode = facingMode;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return {
        ok: false,
        error: 'Camera API is unavailable (Android Chrome requires HTTPS or localhost). Manual logging remains available.',
      };
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode,
          width: { ideal: 720 },
          height: { ideal: 1280 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });
      this.stream = stream;
      videoEl.srcObject = stream;
      videoEl.playsInline = true;
      videoEl.muted = true;
      await videoEl.play();

      if (this.performanceMode !== 'mirror_only' && this.status.modelState === 'idle') {
        void this.initPoseBackend();
      }

      this.startRenderLoop();
      return { ok: true };
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Camera permission denied. You can still log sets, weights, and timers manually.'
          : err instanceof Error
            ? `Camera unavailable: ${err.message}`
            : 'Camera unavailable.';
      return { ok: false, error: msg };
    }
  }

  private startRenderLoop(): void {
    const step = (nowMs: number) => {
      this.rafId = window.requestAnimationFrame(step);
      this.renderFrame(nowMs);
    };
    this.rafId = window.requestAnimationFrame(step);
  }

  private renderFrame(nowMs: number): void {
    const video = this.videoEl;
    const canvas = this.routineCanvas ?? this.canvasEl;
    if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    // Keep backing canvas crisp while bounded for Android thermal safety — NEVER resize mid-recording
    const isActivelyRecording = this.recorder?.state === 'recording';
    if (!isActivelyRecording) {
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(320, Math.min(960, Math.round(rect.width || 480)));
      const targetH = Math.max(240, Math.min(960, Math.round(rect.height || 480)));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    }
    const targetW = canvas.width || 480;
    const targetH = canvas.height || 480;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const crop = computeCoverCrop(vw, vh, targetW, targetH);
    const mirror = this.facingMode === 'user';

    // 1. Draw camera feed with exact object-fit: cover projection
    ctx.save();
    if (mirror) {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, targetW, targetH);
    ctx.restore();

    // 2. Dispatch throttled pose inference (off-thread worker or main-thread fallback)
    const targetFps = fpsForMode(this.performanceMode);
    if (targetFps > 0 && this.status.modelState === 'ready') {
      const intervalMs = 1000 / targetFps;
      if (nowMs - this.lastInferAtMs >= intervalMs) {
        if (
          this.status.workerMode === 'worker' &&
          this.worker &&
          !this.workerBusy &&
          typeof createImageBitmap === 'function'
        ) {
          this.lastInferAtMs = nowMs;
          this.workerBusy = true;
          createImageBitmap(video)
            .then((bitmap) => {
              if (!this.worker) {
                bitmap.close();
                this.workerBusy = false;
                return;
              }
              this.worker.postMessage({ type: 'frame', bitmap, timestampMs: nowMs }, [bitmap]);
            })
            .catch(() => {
              this.workerBusy = false;
            });
        } else if (this.status.workerMode === 'main_thread' && this.mainThreadLandmarker) {
          this.lastInferAtMs = nowMs;
          const safeTs = nowMs > this.lastMainTs ? nowMs : this.lastMainTs + 1;
          this.lastMainTs = safeTs;
          try {
            const res = this.mainThreadLandmarker.detectForVideo(video, safeTs);
            const raw = res.landmarks?.[0] ?? null;
            this.latestLandmarks = raw
              ? raw.map((pt) => ({ x: pt.x, y: pt.y, z: pt.z, visibility: pt.visibility ?? 0 }))
              : null;
            this.onFrameCallback?.({
              landmarks: this.latestLandmarks,
              dims: { width: vw, height: vh },
              timestampMs: safeTs,
            });
          } catch {
            // ignore transient frame errors
          }
        }
      }
    }

    // 3. Draw MediaPipe skeleton using the EXACT same cover crop + mirror transform
    if (this.latestLandmarks && this.performanceMode !== 'mirror_only') {
      this.drawSkeletonOverlay(ctx, this.latestLandmarks, vw, vh, crop, targetW, targetH, mirror);
    }

    // 4. Bake compact angle/rep HUD directly into the composited canvas so Vault recordings keep guides
    if (!this.routineCanvas) this.drawBakedHud(ctx, targetW);
  }

  private drawSkeletonOverlay(
    ctx: CanvasRenderingContext2D,
    landmarks: NormalizedLandmark[],
    vw: number,
    vh: number,
    crop: CoverCropRect,
    canvasW: number,
    canvasH: number,
    mirror: boolean,
  ): void {
    const project = (lm: NormalizedLandmark) => {
      const px = lm.x * vw;
      const py = lm.y * vh;
      let cx = ((px - crop.sx) / crop.sw) * canvasW;
      const cy = ((py - crop.sy) / crop.sh) * canvasH;
      if (mirror) cx = canvasW - cx;
      return { x: cx, y: cy };
    };

    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.hudSnapshot.trackingOk ? '#10B981' : '#F59E0B';
    for (const [i, j] of SKELETON_EDGES) {
      const a = landmarks[i];
      const b = landmarks[j];
      if (!a || !b || (a.visibility ?? 0) < 0.5 || (b.visibility ?? 0) < 0.5) continue;
      const pa = project(a);
      const pb = project(b);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    for (const idx of [11, 12, 23, 24, 25, 26, 27, 28]) {
      const lm = landmarks[idx];
      if (!lm || (lm.visibility ?? 0) < 0.5) continue;
      const pt = project(lm);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = this.hudSnapshot.trackingOk ? '#10B981' : '#F43F5E';
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawBakedHud(ctx: CanvasRenderingContext2D, canvasW: number): void {
    ctx.save();
    const pad = 10;
    const pillH = 30;
    ctx.fillStyle = 'rgba(9, 13, 22, 0.72)';
    ctx.beginPath();
    ctx.roundRect(pad, pad, Math.min(canvasW - pad * 2, 260), pillH, 8);
    ctx.fill();

    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = this.hudSnapshot.trackingOk ? '#34D399' : '#FBBF24';
    const angleTxt =
      this.hudSnapshot.kneeAngleDeg !== null ? `${this.hudSnapshot.kneeAngleDeg}°` : '--°';
    const label = `REPS ${this.hudSnapshot.repCount} · KNEE ${angleTxt}${this.hudSnapshot.isRecording ? ' · REC' : ''}`;
    ctx.fillText(label, pad + 10, pad + 19);
    ctx.restore();
  }

  startRecording(): { ok: true; mimeType: string } | { ok: false; error: string } {
    if (!this.canvasEl || typeof this.canvasEl.captureStream !== 'function') {
      return { ok: false, error: 'Canvas video capture is unsupported in this browser.' };
    }
    if (typeof MediaRecorder === 'undefined') {
      return { ok: false, error: 'MediaRecorder is unavailable in this browser.' };
    }
    const mimeType = probeSupportedRecorderMimeType();
    if (!mimeType) {
      return {
        ok: false,
        error: 'No supported WebM or MP4 video recording codec is available on this device.',
      };
    }

    try {
      const fps = Math.max(15, fpsForMode(this.performanceMode) || 15);
      const canvasStream = this.canvasEl.captureStream(fps);
      this.recordedChunks = [];
      const recorder = new MediaRecorder(canvasStream, {
        mimeType,
        videoBitsPerSecond: 1_200_000,
      });
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };
      recorder.start(500);
      this.recorder = recorder;
      this.recordingStartMs = Date.now();
      return { ok: true, mimeType: recorder.mimeType || mimeType };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to start composited video recording.',
      };
    }
  }

  pauseRecording(): boolean {
    if (
      this.recorder &&
      this.recorder.state === 'recording' &&
      typeof this.recorder.pause === 'function'
    ) {
      try {
        this.recorder.pause();
        return true;
      } catch {
        // Safari/iOS WebKit may omit or throw on MediaRecorder.pause()
        return false;
      }
    }
    return false;
  }

  resumeRecording(): boolean {
    if (
      this.recorder &&
      this.recorder.state === 'paused' &&
      typeof this.recorder.resume === 'function'
    ) {
      try {
        this.recorder.resume();
        return true;
      } catch {
        // Safari/iOS WebKit may omit or throw on MediaRecorder.resume()
        return false;
      }
    }
    return false;
  }

  stopRecording(): Promise<RecordingResult | null> {
    const rec = this.recorder;
    if (!rec || rec.state === 'inactive') {
      this.recorder = null;
      return Promise.resolve(null);
    }

    return new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeoutId);
        const durationMs = Math.max(500, Date.now() - this.recordingStartMs);
        // Report actual recorder/blob MIME honestly (never fabricate a format if both are empty)
        const actualMime = rec.mimeType || this.recordedChunks[0]?.type || '';
        const blob = new Blob(this.recordedChunks, actualMime ? { type: actualMime } : undefined);
        this.recorder = null;
        this.recordedChunks = [];
        if (blob.size === 0) {
          resolve(null);
          return;
        }
        resolve({ blob, mimeType: actualMime, durationMs });
      };
      const timeoutId = window.setTimeout(finish, 3000);
      rec.onstop = finish;
      try {
        rec.stop();
      } catch {
        finish();
      }
    });
  }

  stopCamera(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // ignore
      }
    }
    this.recorder = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    this.latestLandmarks = null;
  }

  disposePoseBackend(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'close' });
      } catch {
        // ignore
      }
      this.worker.terminate();
      this.worker = null;
    }
    if (this.mainThreadLandmarker) {
      this.mainThreadLandmarker.close();
      this.mainThreadLandmarker = null;
    }
    this.workerBusy = false;
  }

  dispose(): void {
    this.stopCamera();
    this.disposePoseBackend();
  }
}
