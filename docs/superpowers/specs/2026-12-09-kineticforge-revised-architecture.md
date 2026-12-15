# KineticForge — Revised Architecture & Product Specification (Rev 3.0)

**Date:** 2026-12-09  
**Status:** Revised Product Architecture — Pending Milestone 2.5A Approval  
**Supersedes:** [2026-12-07-kineticforge-design.md](file:///c:/Users/Kelvin%20Sapta%20Dinata/Downloads/exercise%20live%20view/docs/superpowers/specs/2026-12-07-kineticforge-design.md) for Milestones 2.5 onward  
**Branch:** `feat/milestone-2.5a-data-foundations` (branched from `main` @ `fc1de0e`)

---

## 1. Product Direction & Identity

KineticForge is a **professional, intelligent, offline-first home fitness PWA** with lightweight consistency-oriented progression — **not a fantasy RPG**.

- **Preserved Visual Identity:** OLED dark `#090D16` base, `#111827` cards, Amber `#F59E0B` primary accents, Teal `#14B8A6` / `#06B6D4` highlights, `tabular-nums` monospace readouts, Lucide SVG iconography, `>=44px` touch targets, `registerType: 'prompt'` safe PWA updates.
- **Permanently Removed Scope:** Fantasy RPG avatars, character evolution, armor tiers, equipment rewards, dungeon systems, fantasy quests, character customization, and 3D character models.
- **Deferred Scope (Explicitly Excluded from M2.5A–M3.0):** Interactive 3D anatomy, live heart-rate monitoring, Zepp heart-rate timeline synchronization, speculative muscle recovery percentages, paid AI services, and active cloud databases/auth (deferred to M3.1).
- **Navigation (5-Tab Limit):** `Train` | `Plan` | `Meals` | `Zepp` | `Progress` (`History` renamed to `Progress` as features land, housing `Sessions`, `Muscles`, and `Level & Goals` sub-tabs introduced incrementally *only* when their corresponding milestone ships). Exercise Library opens from `Train` and `Plan`; `My Equipment` lives in `Settings` with a shortcut from `Plan`.
- **Hosting & Stack:** React 19, Vite 6, TypeScript, Tailwind CSS v4, Vitest, Workbox (`vite-plugin-pwa`). **Firebase Hosting** (`https://kineticforge-pwa.web.app`, Spark free plan) is primary; **GitHub Pages** (`/kineticforge/`) compatibility is maintained on every milestone.

---

## 2. Current Repository & GitHub Audit Baseline (As of `2026-12-09`)

- **Local Git:** Branch `main` @ `fc1de0e`, **3 commits ahead** of `origin/main` (`813ab36`):
  - `10f1f3d` — Spark-free Firebase Hosting config (`firebase.json`) + deduplicated 11-entry SW precache
  - `f5d590c` — `.gitignore` update (`*-debug.log`, `.firebase/`, `.firebaserc`)
  - `fc1de0e` — Mobile `360px`/`390px` fit fixes, initial `voiceCommands.ts`, touch Pause/Resume, Plan rest-timer sync
- **Automated Baseline:** 11/11 Vitest suites (66/66 tests) passing; headless Chrome CDP `360×800` & `390×844` checks passing (`scrollWidth === innerWidth`).
- **Physical Device Status (OPPO Find X8 on `https://kineticforge-pwa.web.app`):**
  - *Verified on phone:* Standalone PWA install, Airplane Mode launch, offline TTS playback, live Goblet Squat Pose AI scoring (93/100 on 11/12 reps), Gemini Copy/Paste meal logging.
  - *Pending phone verification:* Redeploy of `fc1de0e`, real `BODY_*.csv` Zepp import, real-world EN/ID voice commands online vs offline, backgrounding/recording interaction.

---

## 3. Persistent Storage & Future Cloud-Sync Readiness (Milestone 2.5A)

### 3.1 Storage Split (Avoid Fragmentation & Quota Risk)
Growing user data moves out of `localStorage` into **one unified structured IndexedDB database (`kineticforge_data_v1`)**, leaving the existing heavy video blob store (`kineticforge_vault_v1`, 7-day Video Vault clips) cleanly separated:

1. **IndexedDB `kineticforge_data_v1` (Structured User & Telemetry Records):**
   - Object stores: `workoutLogs`, `workoutSessions`, `activeDrafts`, `mealLogs`, `mealPresets`, `customFoods`, `zeppEntries`, `customExercises`, `planState`, `equipmentInventory`, `progressionState`, `tombstones`, `meta`.
   - Duplicate prevention enforced by IndexedDB unique secondary indexes: `clientToken` on `workoutLogs` and `recordKey` on `zeppEntries`.
2. **IndexedDB `kineticforge_vault_v1` (Untouched):** Stores `.webm`/`.mp4` blobs; clips always remain device-local and excluded from JSON backups & future cloud sync.
3. **`localStorage` (`kineticforge_prefs_v1` + Preserved Legacy `kineticforge_state_v1`):**
   - `kineticforge_prefs_v1`: lightweight preferences, UI flags, voice/camera settings (`< 5 KB`).
   - `kineticforge_state_v1`: legacy v1/v2 monolith preserved untouched until migration status `verified` is proven; **never deleted automatically during M2.5A**.
4. **Future Static Catalog Store (M2.6):** `kineticforge_catalog_v1` (or precached lazy JSON chunk) keeps static MIT exercise data separate from user-owned stores.

### 3.2 Cloud-Sync-Ready, Provider-Agnostic Record Model (No Firebase SDK Added Now)
Every syncable user entity carries provider-agnostic synchronization metadata (zero Firebase Auth/Firestore imports before M3.1):

```ts
export interface SyncMetadata {
  id: string;                  // Globally unique UUID v4 / deterministic ULID-like ID
  ownerId: string;             // 'local' until multi-user sign-in in M3.1
  createdAtIso: string;        // Immutable creation timestamp (UTC ISO-8601)
  updatedAtIso: string;        // Last local/remote mutation timestamp (UTC ISO-8601)
  revision: number;            // Monotonically incremented integer per edit (starts at 1)
  deletedAtIso: string | null; // Soft-delete timestamp for deterministic tombstones
  clientToken?: string;        // Idempotent deduplication key where applicable
  schemaVersion: number;       // Per-record schema version (3 for M2.5A)
}
```

- **Conflict Resolution Rules (Prepared for M3.1 across OPPO Find X8, iPad, Windows):**
  - Append-only logs (`workoutLogs`, `mealLogs`, `zeppEntries`) deduplicate by `id` / `clientToken` / `recordKey`.
  - Editable records resolve conflicts deterministically via **higher `revision`**, breaking ties by **`updatedAtIso` (Last-Write-Wins)** and honoring **`deletedAtIso` tombstones** so deleted workouts/sets stay deleted across devices without resurrecting.
  - Derived analytics (PRs, muscle heatmaps, session summaries, XP ledger) are recomputed locally from source records — never synced as stale counters.

### 3.3 Brought-Forward Workout Telemetry (Schema v3)
- `WorkoutSessionRecord` captures `startedAtIso`, `completedAtIso`, `totalDurationSec`, `setupDurationSec`, `activeDurationSec`, `restDurationSec`, `pausedDurationSec`, `interruptedDurationSec`, `warmupCompleted`, `cooldownCompleted`, `source` (`'planned' | 'manual'`), `plannedDateKey`, and `setIds[]`.
- `WorkoutSetLog` preserves all v1/v2 fields and adds optional telemetry: `sessionId`, `setType` (`'working' | 'warmup'`), `trackingMode` (`'pose_ai' | 'reps_weight' | 'duration'`), `startedAtIso`, `endedAtIso`, `setupDurationSec`, `activeDurationSec`, `pausedDurationSec`, `restStartedAtIso`, `restEndedAtIso`, `restDurationSec`, `durationSec`, plus `interruptedGaps[]`.
- **Extended-Closure Guard:** Visibility/closure gaps exceeding **`300s` (5 minutes)** during an active set are classified into `interruptedDurationSec` and **never added to `activeDurationSec`**.
- **Honest Legacy Boundary:** Pre-v3 logs keep timing fields `undefined`; M2.9 analytics renders missing historical telemetry explicitly as `"Unavailable"` and never guesses `0` or synthetic durations.

---

## 4. Revised Milestone Architecture (M2.5B – M3.2)

### Milestone 2.5B — Guided Workout Refinement
- **Camera Positioning & Body Visibility:** Exercise-specific required landmark checks (side-view shoulder/hip/knee/ankle for Squat/Hinge/Push-up; front/45° bilateral shoulder/elbow/wrist/hip for OHP), real-time framing guidance (visual banner + rate-limited EN/ID Voice Coach), green readiness indicator (`Camera Ready`), zero rep counting during positioning or countdown.
- **Countdowns & Set Lifecycle:** Configurable `0 / 3 / 5 / 10s` walk-back countdowns; manual + voice-triggered start; Pause/Resume preserving `repCount`, active duration, and `MediaRecorder` state.
- **Opt-In Auto-Completion (`autoCompleteAtTargetReps`, default `false`):** Toggle in `Train` and `Settings`. Requires **exercise-specific full-repetition completion confirmation** (returning past lockout threshold cleanly + stabilizing through completion criteria — the 1.2s delay is *provisional* and must not substitute for movement-completion detection). **Never** auto-starts the next set without explicit user readiness.
- **Immediate Rest & Next-Set Prep:** Rest timer starts immediately upon finishing a set (using exercise-specific rest duration) and keeps running while the user edits/saves `ConfirmSetBar` (never restarts on Save). Saving advances to an explicit **"Next Up Ready"** state awaiting manual tap or voice `"Start"`.
- **Interrupted Workout Recovery:** Persisted `ActiveSessionDraft` in `kineticforge_data_v1` prompts **Resume Workout / Discard Draft** on cold restart.
- **Expanded Voice Commands:** `Start`, `Pause`, `Resume`, `Stop`, `Save`, `Skip rest`, `Next exercise`, `Repeat instructions` — tested separately for EN vs ID, online vs offline (without assuming Android offline speech packs guarantee Web Speech API availability), mic denial, self-echo suppression, recording state, backgrounding, and touch fallbacks.

### Milestone 2.6 — Comprehensive Exercise Database & Equipment Inventory
- **Upstream Source:** `https://github.com/hasaneyldrm/exercises-dataset` pinned strictly to commit **`7455efae41b330c265e7cd4b78dfa848e7ce5ebd`** (`2026-07-16T06:50:40Z`, **1,324 records**).
- **Licensing Compliance:** Retain `MIT License (Copyright (c) 2026 Hasan Emir Yıldırım)` + copyright notice in `THIRD_PARTY_LICENSES.md` and `Settings → About & Licenses`. Import metadata & **English instructions only** (`id`, `name`, `category`, `body_part`, `equipment`, `target`, `secondary_muscles`, `instructions.en`, `instruction_steps.en`). Strip `image`, `gif_url`, `media_id`, `attribution`; **never bundle Gym Visual images or GIFs**.
- **Language Policy:** Imported 1,324-exercise instructions stay **English-only** (do not spend time translating 1,324 exercises or generating generic Indonesian templates). Preserve existing curated Indonesian core content, EN/ID Voice Coach, and EN/ID voice commands.
- **ID Stability:** Curated 22 IDs preserved verbatim (`goblet_squat`, `barbell_squat`, etc.); imported exercises use dataset-derived `ext_<id>` IDs (never array index).
- **Equipment Inventory & Compatibility Tiers:**
  - Dedicated **Settings → My Equipment** manager (plus Plan shortcut) supporting equipment types, quantities, dumbbell/kettlebell/barbell weights, and band resistance levels, distinguishing `requiredEquipment` vs `optionalEquipment`.
  - Strict 4-tier classification (derived transparently from the 1,324 records): **Minimal Home** (`325` bodyweight entries, further split by pull-up bar / bench / stairs / wall / pure floor), **Standard Home Equipment** (`460`), **Heavy Home Gym** (`215`), **Commercial Gym / Specialty** (`324`). Never describe all 1,000 non-machine exercises as suitable for ordinary home setups; mark ambiguous setups `equipmentVerified: false` and exclude unverified items from auto-recommendations.
  - Make **My Equipment** the default library filter once configured; keep unsupported difficulty as `null` (`Unrated`); restrict `pose_ai` tracking badge strictly to validated exercises.

### Milestone 2.7 — Exercise Visual System (No Fantasy Characters / 3D)
- **Gradual Photo Retirement:** Keep the 15 existing AI `.jpg`s until validated programmatic/muscle replacements are verified in M2.7, then gradually remove them (estimated ~9.1 MB offline cache reduction — target until measured).
- **Dynamic Muscle Thumbnails (Default for Library):** One reusable Front/Back anatomical `<AnatomicalMuscleMap />` SVG with 18 regions: Amber `#F59E0B` (primary), Teal `#14B8A6` + SVG diagonal hatch pattern (secondary, CVD-accessible), Slate `#334155` (uninvolved).
- **Programmatic Stick Figure Player:** Clarified **14-joint 2D rig** (`head, neck, lShoulder, rShoulder, lElbow, rElbow, lWrist, rWrist, lHip, rHip, lKnee, rKnee, lAnkle, rAnkle`) supporting unilateral legs/hips, side/front views, equipment props, optional joint-angle overlays, Play/Pause, speed (`0.5× / 1× / 1.5×`), and loop controls. Target coverage (~34 priority exercises, subject to individual movement validation — never assume every variant inside a Pose AI family is automatically validated). Unanimated exercises show Muscle Map + English instructions; during active Pose AI the approved guide continues in a movable top-right inset with adaptive frame rate and manual pause or hide controls. Measure CPU and frame rate on device.

### Milestone 2.8 — Muscle Training Analytics
- Interactive Front/Back anatomical heatmap inside `Progress → Muscles` with Current Exercise, Current Workout, Daily, Weekly, Monthly, and Custom Date Range filters + muscle region drill-down history.
- Weighted-set exposure with 18-region deduplication: Primary `1.0`, Secondary `0.5`, explicitly validated Stabilizer `0.25`.
- Distinguishes strength-training exposure from mobility/stretching/cardio and separates warm-up sets from working sets.
- Neglected-muscle recommendations filtered by user goal, exclusions/restrictions, `equipmentInventory`, and active split.
- Explicitly labeled *"Estimated weighted set exposure — not measured muscle activation, hypertrophy, or recovery"*. Zero speculative recovery %.

### Milestone 2.9 — Advanced Workout Analytics
- Post-workout summary card + `Progress → Sessions` detail view surfacing: total duration, exercises completed, working sets, warm-up sets (explicit `"Unavailable"` when unknown on pre-v3 logs), total reps (rep-based working sets only), external-load kg volume (separate from bodyweight reps & duration seconds), active exercise duration, rest duration, paused duration, average set duration (over timed sets only), **3 density metrics** (`Active Exercise %`, `Working Sets / 10 min`, `External-Load Volume kg/min`), PRs, avg form score, Pose AI coverage, exercise breakdown, workout timeline, muscle heatmap, and historical progress charts. Reconciles live on edit/delete.

### Milestone 3.0 — Training Progression System
- **Corrected Cumulative Level Formula:**
  $$\text{XP}_{\text{cumulative}}(L) = 25 \times (L - 1) \times (L + 4)$$
  Verified milestones: $L=1 \to 0$, $L=5 \to 900$, $L=10 \to 3,150$, $L=20 \to 11,400$, $L=35 \to 33,150$. Incremental step from $L$ to $L+1$ is $50L + 75$.
- **Deterministic Versioned XP Rules (`xpRuleVersion: 1`):**
  - Completed working set (manual, timed, or Pose AI equally): `5 XP` (capped at 16 sets/day)
  - Completed valid workout (both **manual** and **planned** sessions with ≥2 working sets): `50 XP` (max 1/day)
  - Valid new PR: `20 XP` (max 1 per exercise per local calendar day)
  - Completed daily goal / weekly goal / recovery session: `15 XP` / `50 XP` / `15 XP` (goals snapshotted historically per date/ISO week so changing today's goal never rewrites historical XP!)
- **Integrity Rules:** Local timezone `dateKey` (`YYYY-MM-DD`) and Monday-start ISO-week boundaries; full recomputation on edit/delete/restore/future sync so XP can never be duplicated or farmed; rest days never penalized; form scores kept independent of level. Clearly disclosed as engagement/consistency progression.

### Milestone 3.1 (Deferred) — Optional Free-Tier Cloud Synchronization
- Optional Google sign-in via Firebase Auth + Cloud Firestore + existing IndexedDB local-first persistence (remains usable 100% locally without registration).
- Strictly Spark free plan; isolated per-user Firestore security rules; incremental delta sync (`updatedAtIso` + `revision` + `deletedAtIso` tombstones); safe initial local upload; **excludes Video Vault clips (no Cloud Storage) and static exercise catalog**. Approved separately before work begins.

### Milestone 3.2 (Deferred) — iPad & Cross-Platform Compatibility
- Deferred verification & adaptive polish for iPadOS Safari/Chrome PWA installation, portrait/landscape tablet controls, Web Worker MediaPipe + Safari `MediaRecorder` MP4 fallback, capability-detected speech/Wake Lock, and cross-device sync across OPPO + iPad + Windows. Prefer feature detection; never claim iPad support until physically tested.

---

## 5. Responsive & Cross-Milestone Quality Gates

- All responsive layouts verified at **9 exact CSS widths**: `320, 360, 375, 390, 393, 412, 430, 768, 1024px`.
- Automated CDP checks must inspect actual element `getBoundingClientRect()` bounds, contrast/visibility, and interactive reachability (`right <= viewportWidth`, `height > 0`, no hidden/clipped controls) — never relying solely on `scrollWidth === innerWidth` because `overflow-x: clip` masks clipped controls.
- Every milestone ships on its own feature branch, opens a PR for independent review before merging to `main`, and provides an honest checklist separating verified automated checks from pending real-device tests.
