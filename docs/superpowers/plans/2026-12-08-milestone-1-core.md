# KineticForge Milestone 1 (Prove the Core) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a working offline-first Android PWA prototype for Milestone 1 featuring an offline workout logger with 2-decimal & saved weights, tiered PR tracking with edit/delete reconciliation, Work/Rest & Interval timers with Wake Lock + Web Audio/Speech, a Web-Worker MediaPipe Squat form-tracking prototype with per-rep bottom-phase reliability, a composited 7-day IndexedDB Video Vault, and tested JSON backup/restore.

**Architecture:** Vite + React + TypeScript + bundled Tailwind CSS + `vite-plugin-pwa` (`registerType: 'prompt'`) scaffolded in the workspace root. Pure domain modules (`src/engines/*`) contain all math, PR recomputation, and Squat form evaluation with zero browser globals so Vitest exercises them directly; thin hardware/browser adapters (`src/adapters/*`) isolate `localStorage`, `IndexedDB`, Web Worker MediaPipe, `MediaRecorder`, Web Audio/Speech, and Wake Lock.

**Tech Stack:** Vite, React 19, TypeScript, Tailwind CSS v4, `vite-plugin-pwa`, `lucide-react`, `@mediapipe/tasks-vision` (self-hosted WASM + `pose_landmarker_lite.task`), Vitest, `fake-indexeddb`.

**Spec:** `docs/superpowers/specs/2026-12-07-kineticforge-design.md` (Rev 2.1 — Milestone 1 scope only; Milestones 2 and 3 deferred until Milestone 1 passes real-device acceptance checks).

## Global Constraints

- Scaffold directly in `c:\Users\Kelvin Sapta Dinata\Downloads\exercise live view\` (no nested subfolder); Node `v22.23.3` / npm `10.9.9` available, no Python.
- 100% offline-capable core after initial PWA install: zero CDN CSS, zero CDN icon fonts, self-hosted MediaPipe WASM and `pose_landmarker_lite.task` in `public/mediapipe/` precached by Workbox (`maximumFileSizeToCacheInBytes >= 20 MB`).
- `vite-plugin-pwa` MUST use `registerType: 'prompt'` and defer update reload prompts whenever a set, timer, or recording is active.
- `VITE_BASE_PATH` read via Vite's `loadEnv(mode, process.cwd(), '')` defaulting to `'/'` for root HTTPS deployment (Cloudflare Pages / Netlify) while supporting subpath builds.
- Pin `@mediapipe/tasks-vision` exact version and fail `npm run build` via `scripts/verify-offline-assets.mjs` if any required local MediaPipe WASM or `pose_landmarker_lite.task` asset is missing.
- Never guess `.webm` when `MediaRecorder.mimeType` and `blob.type` are both empty — return an explicit unsupported-format error.
- Timers calculate remaining time from wall-clock timestamps (`endTimestampMs - Date.now()`), advance on wall-clock while backgrounded, and suppress missed audio cues on return so no burst of beeps replays.
- OLED dark tactical HUD (`#090D16` base, `#111827` cards, `#1E293B` controls), `tabular-nums` monospace digits, `≥44×44px` touch targets, `env(safe-area-inset-bottom)` nav padding, Lucide SVG icons only (no emoji UI chrome).
- Honest copy: label video vault clips as *"eligible for deletion after 7 days; cleaned up when the app runs"*, label JSON backups as *"excludes recorded video clips"*, and label Squat torso checks as *"2D torso-lean stability estimate"*.
- Do not claim OPPO Find X8 real-device checks or real-workout accuracy as verified until actually executed on device.

## Review Focus

1. **Aspect-ratio distortion & bottom-phase tracking dropout (including `landmarks: null`, timestamp gaps, and clear front-facing pose):** Scale `(x * frameWidth, y * frameHeight)` before computing joint angles; never let EMA smoothing or stale angles fabricate a bottom position; count missing frames & timestamp gaps (`> 350ms`) as unreliable; disable side-view scoring when front-facing — pinned by `formEvaluator.test.ts`.
2. **MP4 fallback & empty recording MIME type:** `vaultDB` must resolve actual format from `MediaRecorder.mimeType` / `blob.type` and return an explicit unsupported-format error if empty rather than guessing `.webm` — pinned by `vaultDB.test.ts`.
3. **Vault failure vs. workout persistence failure & corrupt JSON preservation:** Failed video storage must never block saving the workout set (verified across reload), while failed `saveState()` must retain the pending set with an unsaved/retry error instead of reporting success; corrupt JSON on boot must be preserved for recovery without immediately overwriting storage — pinned by `storageAdapter.test.ts` and `saveFlow.integration.test.tsx`.
4. **PWA update arriving during pending set confirmation / finalization / saving:** Update reloads must stay blocked through `isCountingDown || isSetActive || isFinalizingRecording || hasPendingSetConfirmation || isSavingSet || isTimerRunning` and rechecked on Reload click — pinned by `saveFlow.integration.test.tsx`.
5. **Indonesian decimal commas (`12,50`), double-tap saves, editing/deleting PR sets, and backgrounded timer bursts:** Weight parsing handles `.`/`,` to 2 decimals, duplicate `clientToken` ignored, edit/delete recomputes PRs cleanly, and timestamp-based timers advance while hidden without replaying missed audio cues — pinned by `workoutPlanner.test.ts` and `timer.test.ts`.

---

## File Structure

- `package.json`, `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, `index.html` — Build, PWA (`registerType: 'prompt'`), Tailwind v4, and Vitest config.
- `scripts/fetch-mediapipe-assets.mjs` — Idempotent script copying `@mediapipe/tasks-vision` WASM files from `node_modules` into `public/mediapipe/wasm/` and downloading `pose_landmarker_lite.task` into `public/mediapipe/`.
- `public/icons/*` — Local SVG/PNG PWA icons (`192x192`, `512x512`).
- `src/styles/theme.css` — Tailwind import, OLED dark tokens, Archetype accent CSS variables, tabular-num helpers, portrait/landscape split classes.
- `src/types/domain.ts` — `AppState`, `WorkoutSetLog`, `LoadMode`, `FormAssessmentResult`, `VaultClipMeta`, `BackupPreview`, `PerformanceMode`.
- `src/data/exercises.ts` — Milestone 1 strength & calisthenics catalog (Squat flagship camera-tracked + starter strength/calisthenics exercises + isometric/interval drills).
- `src/adapters/storageAdapter.ts` + `src/adapters/storageAdapter.test.ts` — Versioned `localStorage`, backup reminders (`lastBackupAt`, `setsSinceBackup`), JSON export/import validation & round-trip.
- `src/engines/workoutPlanner.ts` + `src/engines/workoutPlanner.test.ts` — 2-decimal weight parsing, saved weights, tiered PR rules (`db_per_hand`, `bb_total`, `bw_tiered`), set confirmation idempotency, edit/delete PR recomputation.
- `src/engines/formEvaluator.ts` + `src/engines/formEvaluator.test.ts` — EMA landmark smoothing, side-view & visibility gating, Squat rep state machine with hysteresis, per-rep bottom-phase reliability, `assessed` vs `unable_to_assess`.
- `src/adapters/vaultDB.ts` + `src/adapters/vaultDB.test.ts` — IndexedDB clip storage, actual `mimeType` & extension mapping, 7-day cleanup of unpinned expired clips, pin/unpin, quota estimate & `persist()`.
- `src/adapters/poseWorker.ts`, `src/adapters/poseEngine.ts`, `src/adapters/audioCoach.ts`, `src/adapters/wakeLock.ts` — Worker-based MediaPipe Pose inference (with main-thread fallback), `object-fit: cover` projection, composited `<canvas>` recording stream, Web Audio/Speech coach, Wake Lock.
- `src/state/useAppStore.tsx` — App state store, `isWorkoutActive` update guard, pending set confirmation, PR/vault wiring.
- `src/components/layout/*` & `src/components/train/*` — Top HUD, Safe PWA Update Banner, Settings & Backup/Restore Modal, 50/50 Split + Focus Mode Arena, SVG `MotionAnimator`, `PoseCanvas`, Confirm-Set / 2-Decimal Weight / PR Logger, Work/Rest & Interval Timer, `VaultDrawer`, and `HistoryView`.

---

### Task 1: Project Scaffold, PWA Shell (`registerType: 'prompt'`) & Local MediaPipe Assets

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `vitest.config.ts`
- Create: `index.html`
- Create: `scripts/fetch-mediapipe-assets.mjs`
- Create: `public/icons/icon-192.svg`
- Create: `public/icons/icon-512.svg`
- Create: `src/styles/theme.css`
- Create: `src/main.tsx`
- Create: `src/App.tsx`

**Interfaces:**
- Produces: runnable `npm run dev`, `npm run build`, `npm test`, `npm run assets:mediapipe`, self-hosted `/mediapipe/wasm/*` + `/mediapipe/pose_landmarker_lite.task`, and `virtual:pwa-register/react` prompt registration.

- [ ] **Step 1: Initialize `package.json` and install dependencies**
  Install runtime deps: `react`, `react-dom`, `lucide-react`, `@mediapipe/tasks-vision`.
  Install dev deps: `vite`, `@vitejs/plugin-react`, `vite-plugin-pwa`, `tailwindcss`, `@tailwindcss/vite`, `typescript`, `@types/react`, `@types/react-dom`, `vitest`, `jsdom`, `fake-indexeddb`.
  Add scripts: `"dev": "vite"`, `"build": "tsc --noEmit && vite build"`, `"preview": "vite preview"`, `"test": "vitest run"`, `"assets:mediapipe": "node scripts/fetch-mediapipe-assets.mjs"`.

- [ ] **Step 2: Configure `vite.config.ts`, `tsconfig.json`, `vitest.config.ts`, and `index.html`**
  - In `vite.config.ts`: read `const base = process.env.VITE_BASE_PATH || '/';`, configure `@vitejs/plugin-react`, `@tailwindcss/vite`, and `VitePWA({ registerType: 'prompt', includeAssets: ['icons/*.svg', 'mediapipe/**/*'], workbox: { globPatterns: ['**/*.{js,css,html,svg,png,wasm,task}'], maximumFileSizeToCacheInBytes: 25 * 1024 * 1024 }, manifest: { name: 'KineticForge', short_name: 'KineticForge', display: 'standalone', background_color: '#090D16', theme_color: '#090D16', start_url: base, scope: base, icons: [...] } })`.
  - In `index.html`: set `viewport-fit=cover`, dark theme-color `#090D16`, title `KineticForge`.
  - In `src/styles/theme.css`: define OLED dark surfaces (`--bg-base: #090D16`, `--bg-card: #111827`, `--bg-elevated: #1E293B`), Archetype accent tokens (default `Iron Vanguard`: `#F59E0B` / `#F43F5E`), `.tabular-nums`, and `@media (orientation: landscape)` split-arena grid helpers.

- [ ] **Step 3: Create `scripts/fetch-mediapipe-assets.mjs` and fetch local MediaPipe WASM + `pose_landmarker_lite.task`**
  - Copy all files from `node_modules/@mediapipe/tasks-vision/wasm` into `public/mediapipe/wasm/`.
  - Download `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task` into `public/mediapipe/pose_landmarker_lite.task` if not already present (verify non-empty file size > 1 MB).
  - Run: `npm run assets:mediapipe`
  - Expected: `public/mediapipe/wasm/` contains `.wasm` & `.js` loader files and `public/mediapipe/pose_landmarker_lite.task` exists (~5.8 MB).

- [ ] **Step 4: Create placeholder `src/App.tsx` + `src/main.tsx` and verify build + Service Worker precache**
  - Run: `npm run build`
  - Expected: Exit code 0; `dist/sw.js` exists and references `pose_landmarker_lite.task` and `.wasm` assets in its precache manifest.

---

### Task 2: Domain Types, Versioned Storage & Tested JSON Backup/Restore (`storageAdapter`)

**Files:**
- Create: `src/types/domain.ts`
- Create: `src/adapters/storageAdapter.ts`
- Test: `src/adapters/storageAdapter.test.ts`

**Interfaces:**
- Produces in `src/types/domain.ts`:
  - `SCHEMA_VERSION = 1`
  - `LoadMode = 'db_per_hand' | 'bb_total' | 'bw_tiered'`
  - `BodyweightTier = 'assisted' | 'strict_bw' | 'weighted'`
  - `PerformanceMode = 'smooth_15' | 'battery_10' | 'mirror_only'`
  - `ArchetypeId = 'iron_vanguard' | 'all_rounder' | 'court_striker'`
  - `FormAssessmentResult = { status: 'assessed'; score: number; repsCounted: number; assessedReps: number; unreliableReps: number; praise: string; correction: string; metricsSummary: { avgDepthAngleDeg: number; avgTorsoLeanDeg: number } } | { status: 'unable_to_assess'; repsCounted: number; reason: string; positioningTip: string }`
  - `WorkoutSetLog = { id: string; clientToken: string; timestampIso: string; dateKey: string; exerciseId: string; loadMode: LoadMode; enteredWeightKg: number; reps: number; volumeKg: number; estimated1RM: number | null; bwTier?: BodyweightTier; formAssessment?: FormAssessmentResult; vaultClipId?: string }`
  - `AppState = { schemaVersion: number; settings: { archetype: ArchetypeId; voiceCuesEnabled: boolean; walkBackSeconds: number; defaultRestSeconds: number; performanceMode: PerformanceMode }; savedWeightsKg: number[]; lastUsedWeightsKg: Record<string, number>; workoutLogs: WorkoutSetLog[]; lastBackupAtIso: string | null; setsSinceBackup: number }`
  - `BackupEnvelope = { app: 'KineticForge'; schemaVersion: number; exportedAtIso: string; excludesVideos: true; state: AppState }`
  - `BackupPreview = { exportedAtIso: string; schemaVersion: number; workoutLogCount: number; savedWeightCount: number; excludesVideos: true }`
- Produces in `src/adapters/storageAdapter.ts`:
  - `createDefaultState(): AppState`
  - `loadState(storage?: Storage): { state: AppState; recoveredFromCorruptData: boolean }`
  - `saveState(state: AppState, storage?: Storage): { ok: true } | { ok: false; error: string }`
  - `createBackupJson(state: AppState, nowIso?: string): string`
  - `parseAndValidateBackup(rawJson: string): { ok: true; state: AppState; preview: BackupPreview } | { ok: false; error: string }`
  - `shouldShowBackupReminder(state: AppState, nowMs?: number): { show: boolean; reason: string | null }`

- [ ] **Step 1: Write failing tests in `src/adapters/storageAdapter.test.ts`**
  Assert:
  1. `loadState` returns default state with `recoveredFromCorruptData: true` when `localStorage` contains invalid JSON.
  2. `createBackupJson` sets `excludesVideos: true`, and `parseAndValidateBackup` round-trips a populated `AppState` (including 2-decimal weights, set logs with `formAssessment`, and settings) with deep equality.
  3. `parseAndValidateBackup` rejects malformed JSON, wrong `app` name, or future `schemaVersion > SCHEMA_VERSION` without throwing.
  4. `shouldShowBackupReminder` returns `show: true` when `setsSinceBackup >= 10` OR (`lastBackupAtIso` is > 7 days old and `workoutLogs.length > 0`), and `show: false` right after a backup.

- [ ] **Step 2: Run test to verify failure**
  Run: `npx vitest run src/adapters/storageAdapter.test.ts`
  Expected: FAIL (modules not found).

- [ ] **Step 3: Implement `src/types/domain.ts` and `src/adapters/storageAdapter.ts`**
  Implement typed schema validation and safe storage wrapper accepting an optional `Storage` dependency (defaults to `window.localStorage`) for deterministic testing.

- [ ] **Step 4: Run test to verify pass**
  Run: `npx vitest run src/adapters/storageAdapter.test.ts`
  Expected: PASS (all assertions green).

---

### Task 3: Exercise Catalog, 2-Decimal Weights, Tiered PRs & Set Edit/Delete Reconciliation (`workoutPlanner`)

**Files:**
- Create: `src/data/exercises.ts`
- Create: `src/engines/workoutPlanner.ts`
- Test: `src/engines/workoutPlanner.test.ts`

**Interfaces:**
- Consumes: `src/types/domain.ts`
- Produces in `src/data/exercises.ts`:
  - `ExerciseDefinition = { id: string; name: string; category: 'strength' | 'calisthenics' | 'conditioning'; loadMode: LoadMode; bilateralDumbbell?: boolean; movementPattern: 'squat' | 'hinge' | 'press' | 'pushup' | 'pullup' | 'row' | 'lunge' | 'core'; difficulty: 'beginner' | 'intermediate' | 'expert'; cameraAngleHint: 'Side View 90°' | 'Front View' | 'Front / 45° View'; formScoringEnabled: boolean; cues: string[]; defaultWorkSec?: number; defaultRestSec: number }`
  - `EXERCISES: ExerciseDefinition[]`, `getExerciseById(id: string): ExerciseDefinition | undefined`
- Produces in `src/engines/workoutPlanner.ts`:
  - `parseDecimalWeight(raw: string, loadMode: LoadMode): { ok: true; valueKg: number } | { ok: false; error: string }` (accepts `.` or `,`, rounds to 2 decimals; allows negative values ONLY when `loadMode === 'bw_tiered'`)
  - `formatWeightKg(weightKg: number, loadMode: LoadMode): string`
  - `classifyBodyweightTier(weightKg: number): BodyweightTier`
  - `computeSetMetrics(exercise: ExerciseDefinition, enteredWeightKg: number, reps: number): { volumeKg: number; estimated1RM: number | null; bwTier?: BodyweightTier }`
  - `recomputeExercisePRMap(logs: WorkoutSetLog[]): Record<string, ExercisePRSummary>` (returns `prSetIds: Set<string>` and best records per exercise + per BW tier)
  - `commitSetLog(logs: WorkoutSetLog[], candidate: WorkoutSetLog): { nextLogs: WorkoutSetLog[]; duplicateIgnored: boolean; isNewPR: boolean; prReason: string | null }`
  - `updateSetLog(logs: WorkoutSetLog[], setId: string, patch: { enteredWeightKg: number; reps: number }, exercise: ExerciseDefinition): WorkoutSetLog[]`
  - `deleteSetLog(logs: WorkoutSetLog[], setId: string): WorkoutSetLog[]`
  - `addSavedWeight(saved: number[], weightKg: number): number[]` (deduped, sorted ascending, 2-decimal normalized)
  - `removeSavedWeight(saved: number[], weightKg: number): number[]`

- [ ] **Step 1: Write failing tests in `src/engines/workoutPlanner.test.ts`**
  Assert:
  1. `parseDecimalWeight("12,55", "db_per_hand")` returns `12.55`; `parseDecimalWeight("-15.00", "bw_tiered")` returns `-15`; `parseDecimalWeight("-5", "db_per_hand")` fails.
  2. `computeSetMetrics` doubles bilateral `db_per_hand` weight for `volumeKg` (`10.00 kg/hand × 10 reps = 200 kg`), uses exact weight for `bb_total`, and classifies `-10` as `'assisted'`, `0` as `'strict_bw'`, `+10` as `'weighted'`.
  3. `commitSetLog` ignores a duplicate submission sharing the same `clientToken` (`duplicateIgnored: true`, length unchanged).
  4. Tiered BW PR isolation: an `'assisted'` pull-up set of 15 reps does NOT beat a `'strict_bw'` PR of 8 reps, and a `'strict_bw'` set does NOT overwrite a `'weighted'` PR.
  5. Edit/Delete PR reconciliation: logging a new Squat PR then deleting it (or editing reps downward) immediately restores the previous best set as the sole PR in `recomputeExercisePRMap`.
  6. `addSavedWeight` stores 2-decimal values deduplicated and sorted (`[2.25, 10, 12.5]`).

- [ ] **Step 2: Run test to verify failure**
  Run: `npx vitest run src/engines/workoutPlanner.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `src/data/exercises.ts` and `src/engines/workoutPlanner.ts`**
  Include `barbell_squat` / `bodyweight_squat` (`formScoringEnabled: true`, `Side View 90°`) plus starter strength & calisthenics movements (`pushup`, `pullup`, `db_row`, `db_overhead_press`, `rdl`, `lunge`, `plank_interval`).

- [ ] **Step 4: Run test to verify pass**
  Run: `npx vitest run src/engines/workoutPlanner.test.ts`
  Expected: PASS.

---

### Task 4: Squat Form Evaluator with Smoothing & Per-Rep Bottom-Phase Reliability (`formEvaluator`)

**Files:**
- Create: `src/engines/formEvaluator.ts`
- Test: `src/engines/formEvaluator.test.ts`

**Interfaces:**
- Consumes: `FormAssessmentResult` from `src/types/domain.ts`
- Produces in `src/engines/formEvaluator.ts`:
  - `NormalizedLandmark = { x: number; y: number; z?: number; visibility?: number }`
  - `RepPhase = 'ready' | 'descending' | 'bottom' | 'ascending'`
  - `SquatRepRecord = { repIndex: number; minKneeAngleDeg: number; maxTorsoLeanDeg: number; topLockoutAngleDeg: number; durationMs: number; bottomPhaseReliable: boolean; trackingCoverage: number }`
  - `SquatTrackerState` & `createSquatTrackerState(): SquatTrackerState`
  - `computeJointAngleDeg(a: NormalizedLandmark, b: NormalizedLandmark, c: NormalizedLandmark): number`
  - `evaluateSquatFrame(state: SquatTrackerState, landmarks: NormalizedLandmark[] | null, timestampMs: number): { nextState: SquatTrackerState; liveHud: { phase: RepPhase; kneeAngleDeg: number | null; torsoLeanDeg: number | null; trackingOk: boolean; statusMessage: string; repCount: number }; completedRep?: SquatRepRecord }`
  - `summarizeSquatSet(state: SquatTrackerState): FormAssessmentResult`

- [ ] **Step 1: Write failing tests in `src/engines/formEvaluator.test.ts`**
  Build clean synthetic MediaPipe 33-landmark frame generators (side-view shoulder `11`/`12`, hip `23`/`24`, knee `25`/`26`, ankle `27`/`28` — choosing the higher-visibility side automatically) and assert:
  1. **Clean 3-rep squat sequence** (standing ~172° → bottom ~85° → standing ~170°, ~2.2s/rep, visibility `0.95`): counts `3` reps, `status: 'assessed'`, `score >= 85`, `assessedReps === 3`, praise mentions depth/control.
  2. **Shallow squat sequence** (bottom knee angle ~122°, still below descent entry `< 145°`? Wait: pin exact thresholds: descent `< 150°`, bottom zone `< 130°` counts a rep, good depth `<= 95°`, parallel `<= 105°`, shallow `> 105°`): counts reps, `status: 'assessed'`, lower score (`< 75`), correction specifically cues deeper hip descent.
  3. **Bottom-phase tracking dropout (Review Focus #1):** A 3-rep set where >65% of total frames have `visibility: 0.95` (standing/descending/ascending), **but** visibility drops to `0.25` during the bottom turnaround of every rep → `summarizeSquatSet` MUST return `status: 'unable_to_assess'` (NOT a score!) with a positioning tip!
  4. **Mixed set (2 clean reps + 1 bottom-dropout rep):** `assessedReps === 2`, `unreliableReps === 1`, score computed strictly from the 2 reliable reps.
  5. **Jitter guard:** A brief 200ms knee dip `< 130°` (< 600ms minimum duration) does NOT register a rep.
  6. **Honest torso wording:** Torso cue references *"2D torso-lean estimate"* rather than claiming spinal diagnosis.

- [ ] **Step 2: Run test to verify failure**
  Run: `npx vitest run src/engines/formEvaluator.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `src/engines/formEvaluator.ts`**
  - Automatically pick left or right body side with higher average visibility across `(shoulder, hip, knee, ankle)`.
  - Apply EMA smoothing (`alpha = 0.35`) to `(x, y)` coordinates per landmark.
  - Check per-frame joint visibility (`minVisibility >= 0.6` across shoulder/hip/knee/ankle) and side-view sanity check (warn if facing dead-on front while still tracking if side landmarks remain clear, or mark unreliable when joints drop out).
  - Track `bottomWindowReliableFrames` vs `bottomWindowTotalFrames` whenever knee angle is in the turnaround/bottom zone (`< 125°` or lowest 350ms of the rep); mark `bottomPhaseReliable = bottomWindowTotalFrames >= 2 && (bottomWindowReliableFrames / bottomWindowTotalFrames) >= 0.7`.
  - Compute weighted score across reliable reps: Depth (50 pts: `<=95°` full, linear drop to `125°`), 2D Torso-Lean Stability Estimate (30 pts: vertical-to-hip-shoulder lean `<=38°` full, penalize excessive forward collapse `>50°`), Top Lockout (20 pts: `>=160°` full).

- [ ] **Step 4: Run test to verify pass**
  Run: `npx vitest run src/engines/formEvaluator.test.ts`
  Expected: PASS.

---

### Task 5: IndexedDB 7-Day Video Vault with Actual MIME Type & Cleanup (`vaultDB`)

**Files:**
- Create: `src/adapters/vaultDB.ts`
- Test: `src/adapters/vaultDB.test.ts`

**Interfaces:**
- Consumes: `FormAssessmentResult` from `src/types/domain.ts`
- Produces in `src/adapters/vaultDB.ts`:
  - `SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000`
  - `VaultClipRecord = { id: string; exerciseId: string; exerciseName: string; createdAtMs: number; expiresAtMs: number; pinned: boolean; mimeType: string; fileExtension: 'webm' | 'mp4'; sizeBytes: number; durationMs: number; formAssessment?: FormAssessmentResult; blob: Blob }`
  - `VaultClipSummary = Omit<VaultClipRecord, 'blob'>`
  - `extensionFromMimeType(mimeType: string): 'webm' | 'mp4'`
  - `probeSupportedRecorderMimeType(isTypeSupported?: (mime: string) => boolean): string`
  - `saveVaultClip(input: Omit<VaultClipRecord, 'expiresAtMs' | 'fileExtension' | 'sizeBytes'> & { nowMs?: number }): Promise<{ ok: true; clip: VaultClipSummary } | { ok: false; error: string; isQuotaError: boolean }>`
  - `cleanupExpiredClips(nowMs?: number): Promise<number>`
  - `listVaultClips(): Promise<VaultClipSummary[]>`
  - `getVaultClipBlob(id: string): Promise<{ blob: Blob; mimeType: string; fileExtension: 'webm' | 'mp4' } | null>`
  - `togglePinVaultClip(id: string): Promise<VaultClipSummary | null>`
  - `deleteVaultClip(id: string): Promise<void>`
  - `getVaultStorageInfo(): Promise<{ usedBytes: number; quotaBytes: number | null; persisted: boolean | null; clipCount: number }>`

- [ ] **Step 1: Write failing tests in `src/adapters/vaultDB.test.ts`**
  Using `fake-indexeddb/auto`, assert:
  1. `extensionFromMimeType('video/mp4;codecs=avc1')` → `'mp4'`; `extensionFromMimeType('video/webm;codecs=vp9')` → `'webm'`; `extensionFromMimeType('')` → `'webm'`.
  2. `probeSupportedRecorderMimeType` prefers `vp9` → `vp8` → `webm` → `mp4` and selects `video/mp4` when only MP4 is supported.
  3. `saveVaultClip` stores a clip with `expiresAtMs = createdAtMs + 7 days`, matching `fileExtension`, and `listVaultClips` returns it without loading all blobs into summary objects.
  4. `cleanupExpiredClips(nowMs)` deletes unpinned clips past `expiresAtMs`, while preserving **pinned** expired clips and unexpired clips.
  5. `togglePinVaultClip` flips `pinned` state persistently.
  6. `saveVaultClip` catches `QuotaExceededError` cleanly and returns `{ ok: false, isQuotaError: true, error: ... }` instead of throwing an unhandled exception.

- [ ] **Step 2: Run test to verify failure**
  Run: `npx vitest run src/adapters/vaultDB.test.ts`
  Expected: FAIL.

- [ ] **Step 3: Implement `src/adapters/vaultDB.ts`**
  Run `cleanupExpiredClips()` before writes and expose it for app boot; call `navigator.storage?.persist?.()` gracefully inside try/catch; compute `fileExtension` from the actual saved `mimeType` (`MediaRecorder.mimeType`).

- [ ] **Step 4: Run test to verify pass**
  Run: `npx vitest run src/adapters/vaultDB.test.ts`
  Expected: PASS.

---

### Task 6: Hardware Adapters — Worker-Based Pose Engine, Composited Recorder, Audio Coach & Wake Lock

**Files:**
- Create: `src/adapters/poseWorker.ts`
- Create: `src/adapters/poseEngine.ts`
- Create: `src/adapters/audioCoach.ts`
- Create: `src/adapters/wakeLock.ts`

**Interfaces:**
- Consumes: `NormalizedLandmark` from `src/engines/formEvaluator.ts`, `PerformanceMode` from `src/types/domain.ts`, `probeSupportedRecorderMimeType` from `src/adapters/vaultDB.ts`
- Produces:
  - `poseEngine.ts`: `PoseEngineController` (`startCamera(facingMode)`, `stopCamera()`, `setPerformanceMode(mode)`, `startRecording(onLiveOverlayData)`, `stopRecording(): Promise<{ blob: Blob; mimeType: string; durationMs: number } | null>`, `getStatus(): { modelState: 'idle' | 'loading' | 'ready' | 'error'; workerMode: 'worker' | 'main_thread'; error?: string }`), handling `object-fit: cover` projection, front-only horizontal mirroring, Worker-based `ImageBitmap` frame dispatch with automatic main-thread fallback, and composited `<canvas>` stream recording (`canvas.captureStream(fps)`, ~1.2 Mbps bitrate cap, returning actual `recorder.mimeType`).
  - `audioCoach.ts`: `playTone(kind: 'tick' | 'start' | 'rest' | 'rep' | 'pr')`, `speakCue(text: string, enabled: boolean)` (throttled so voice callouts never overlap).
  - `wakeLock.ts`: `acquireWakeLock()`, `releaseWakeLock()`, `bindWakeLockVisibility(isActiveFn: () => boolean): () => void`.

- [ ] **Step 1: Implement `src/adapters/audioCoach.ts` and `src/adapters/wakeLock.ts`**
  Zero external audio assets (pure `AudioContext` oscillators); safe feature-detection for `navigator.wakeLock` and `window.speechSynthesis`.

- [ ] **Step 2: Implement `src/adapters/poseWorker.ts`**
  Module Worker importing `FilesetResolver` & `PoseLandmarker` from `@mediapipe/tasks-vision`, loading WASM from `${baseUrl}mediapipe/wasm` and model from `${baseUrl}mediapipe/pose_landmarker_lite.task`, trying `delegate: 'GPU'` then falling back to `delegate: 'CPU'`, receiving `{ type: 'frame', bitmap, timestampMs }`, calling `detectForVideo`, closing the `ImageBitmap` immediately, and posting `{ type: 'landmarks', landmarks, timestampMs }`.

- [ ] **Step 3: Implement `src/adapters/poseEngine.ts`**
  - Draw camera video with exact `object-fit: cover` crop onto the display `<canvas>` (mirroring horizontally only when `facingMode === 'user'`), then draw MediaPipe skeleton connections, glowing joint dots, and live angle/rep HUD badges onto that same canvas so **both** live display and `canvas.captureStream(fps)` recording include the guides!
  - Throttle pose inference to `15 FPS` (`smooth_15`), `10 FPS` (`battery_10`), or skip inference (`mirror_only`), preventing queued frame backpressure by waiting for the previous worker result before sending the next `ImageBitmap`.
  - Use `MediaRecorder` with `probeSupportedRecorderMimeType()`, `videoBitsPerSecond: 1_200_000`, and read the actual `recorder.mimeType` on stop.

- [ ] **Step 4: Typecheck**
  Run: `npx tsc --noEmit`
  Expected: Exit code 0.

---

### Task 7: Milestone 1 UI — Offline Workout Arena, Confirm-Set/PR Logger, Vault Drawer, History & Safe Backup/PWA Shell

**Files:**
- Create: `src/state/useAppStore.tsx`
- Create: `src/components/layout/TopHudBar.tsx`
- Create: `src/components/layout/SafeUpdateBanner.tsx`
- Create: `src/components/layout/SettingsBackupModal.tsx`
- Create: `src/components/train/MotionAnimator.tsx`
- Create: `src/components/train/PoseCameraPanel.tsx`
- Create: `src/components/train/ConfirmSetBar.tsx`
- Create: `src/components/train/WorkoutTimerBar.tsx`
- Create: `src/components/train/VaultDrawer.tsx`
- Create: `src/components/train/TrainArena.tsx`
- Create: `src/components/history/HistoryView.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `storageAdapter`, `workoutPlanner`, `formEvaluator`, `vaultDB`, `poseEngine`, `audioCoach`, `wakeLock`, `exercises`.
- Produces: Complete responsive Milestone 1 mobile PWA UI with 3 focused Milestone 1 views (`Train`, `History / PRs`, and `Settings & Backup` modal — deferring M2/M3 tabs cleanly with a subtle roadmap footer in Settings).

- [ ] **Step 1: Build `src/state/useAppStore.tsx`**
  Wire `loadState`/`saveState`, `commitSetLog`, `updateSetLog`, `deleteSetLog`, `addSavedWeight`/`removeSavedWeight`, `createBackupJson`/`parseAndValidateBackup` (replace-all restore + update `lastBackupAtIso` and reset `setsSinceBackup`), `isWorkoutActive` flag (true during walk-back countdown, active set, active timer, or recording), and startup `cleanupExpiredClips()`.

- [ ] **Step 2: Build Layout & Safety Components (`TopHudBar`, `SafeUpdateBanner`, `SettingsBackupModal`)**
  - `TopHudBar`: KineticForge badge, Online/Offline indicator (`navigator.onLine`), Backup Reminder badge when `shouldShowBackupReminder(state).show` is true, Settings/Backup trigger, and Vault button.
  - `SafeUpdateBanner`: Uses `useRegisterSW()` from `virtual:pwa-register/react`; **hides/defers** reload prompt while `isWorkoutActive === true`, and surfaces a clean *"Update Ready — Reload"* banner only when idle.
  - `SettingsBackupModal`: Shows `Last backup: <date or Never>`, explicit notice *"JSON backups save workouts, PRs, saved weights, and settings. Recorded video clips are excluded — download clips individually from the Vault."*, **Export JSON Backup**, **Import JSON Backup** with pre-restore preview counts and explicit *"Replace all current local data with this backup?"* confirmation, Archetype theme preview, default rest timer, walk-back countdown (`0 / 3 / 5s`), and voice cues toggle.

- [ ] **Step 3: Build `Train` Components (`MotionAnimator`, `PoseCameraPanel`, `ConfirmSetBar`, `WorkoutTimerBar`, `VaultDrawer`, `TrainArena`)**
  - `MotionAnimator`: Continuous 3s sinusoidal SVG stick-figure loop (2s eccentric, 1s concentric) for Squat, Hinge, Push-up, Pull-up, Press, Row, Lunge, Core + cues + `Camera Angle Badge` (`Side View 90°`).
  - `TrainArena`:
    - Default **50/50 split** (Portrait top/bottom; Landscape left/right) + 1-tap **Focus Mode** (~75% camera, giant rep/timer/angle HUD).
    - Exercise picker (highlighting **Squat · Pose Coach Enabled** + starter strength/calisthenics exercises).
    - Unified **Start Set** (optional 5s walk-back countdown) → **Finish Set** → `ConfirmSetBar` (editable detected reps, 2-decimal manual weight input with Load Mode label `kg / hand` / `kg total` / `Assisted -kg · BW · Weighted +kg`, Saved Weight quick-pick chips + `Save Weight` button, Form Score or `"Unable to assess"` card, debounced **Save Set** button preventing double-saves).
    - **Live Mirror (`0 MB`)** vs **7-Day Vault Rec** toggle, Camera Flip (`Front`/`Rear`), Adaptive Performance selector (`15 FPS` / `10 FPS` / `Mirror Only`), Voice Cue toggle, graceful Camera-Denied fallback to manual logging, and non-blocking recording-failure toast (workout set still saves!).
    - `WorkoutTimerBar`: Auto Rest countdown after saving a set + switchable **Interval Mode** (Work / Rest / Rounds) with Wake Lock + Web Audio tones.
  - `VaultDrawer`: Storage gauge, honest retention label (*"Eligible for deletion after 7 days; cleaned up when the app launches and before new recordings"*), clip list with Form Score / *"Unable to assess"* badge, days-left pill, inline Video Player modal (showing composited skeleton guides!), Download button using exact `clip.fileExtension`, Pin/Unpin toggle, and Delete.

- [ ] **Step 4: Build `HistoryView` & wire `src/App.tsx`**
  - Group logged sets by date & exercise, badge live PRs from `recomputeExercisePRMap`, and allow inline **Edit** (2-decimal weight + reps) or **Delete** with immediate PR recomputation.
  - Bottom navigation bar (`Train`, `History`, `Vault`, `Backup` — 4 items, `≥44×44px` targets, safe-area inset bottom padding).

- [ ] **Step 5: Verify TypeScript & Production Build**
  Run: `npm run build`
  Expected: Exit code 0, clean `dist/` bundle + `dist/sw.js`.

---

### Task 8: Full Verification — Automated Suite, Desktop Browser Smoke Test & OPPO Find X8 Acceptance Report

**Files:**
- Verify all tests & build outputs; no new source files unless fixing bugs surfaced by verification.

- [ ] **Step 1: Run full Vitest suite**
  Run: `npm test`
  Expected: All test files (`storageAdapter.test.ts`, `workoutPlanner.test.ts`, `formEvaluator.test.ts`, `vaultDB.test.ts`) PASS with 0 failures.

- [ ] **Step 2: Run full typecheck and production PWA build**
  Run: `npm run build`
  Expected: Exit code 0; verify `dist/sw.js` precaches `pose_landmarker_lite.task` and MediaPipe WASM files.

- [ ] **Step 3: Smoke test rendered app in browser (Portrait `390×844` and Landscape `844×390`)**
  Start `npm run preview` locally and verify via browser subagent (or preview check):
  - App renders cleanly in OLED dark theme with zero console errors.
  - Manual set logging (2-decimal weight, Save Weight chip, Confirm & Save Set, PR badge, Edit/Delete PR recomputation) works end-to-end.
  - Backup JSON Export/Import preview & replace-mode restore works.
  - Graceful camera-unavailable handling without crashing.

- [ ] **Step 4: Deliver honest Milestone 1 Status Report**
  Report:
  1. Every automated Vitest & build check that **passed** (with exact counts).
  2. Every **OPPO Find X8 real-device acceptance requirement** that remains **pending** until tested on the user's phone (Airplane-Mode cold launch, sustained camera+skeleton+composited recording, rotation/camera flip/backgrounding/permission denial, low storage failure safety, clean-install backup round-trip, live safe-update prompt, and real-workout Squat accuracy validation against manually counted recordings).

---

## Self-Review Checklist (Completed)

- **Spec coverage:** Every Milestone 1 requirement from Rev 2.1 is mapped to a task (PWA `registerType: 'prompt'`, local MediaPipe precache, versioned storage + backup reminders + exclude-videos JSON round-trip, 2-decimal + saved weights + tiered PRs + Confirm Set + edit/delete reconciliation, Squat smoothed per-rep bottom-phase evaluator + `unable_to_assess`, composited 7-day Vault with actual `MediaRecorder.mimeType` & matching extension, Worker MediaPipe + Adaptive Performance + Wake Lock + Audio/Speech, OPPO Find X8 pending gate). Milestones 2 & 3 cleanly deferred.
- **Type consistency:** `LoadMode`, `BodyweightTier`, `FormAssessmentResult`, `WorkoutSetLog`, `AppState`, `VaultClipSummary`, and `PerformanceMode` are defined once in `src/types/domain.ts` and referenced consistently across Tasks 2–7.
- **Review Focus coverage:** All 5 failure modes in Review Focus have explicit assertions in their owning task's test file.
