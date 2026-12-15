# KineticForge — Design Specification (Rev 2)

**Date:** 2026-12-07 (Revised 2026-12-08, Rev 2.1 — Approved for Milestone 1)
**Status:** Superseded for Milestones 2.5+ by Rev 3.0 (`docs/superpowers/specs/2026-12-09-kineticforge-revised-architecture.md`)
**Project Root:** `c:\Users\Kelvin Sapta Dinata\Downloads\exercise live view\`

> [!NOTE]
> Rev 2.1 governs completed Milestones 1–2 only. For Milestones 2.5 and onward, see [2026-12-09-kineticforge-revised-architecture.md](file:///c:/Users/Kelvin%20Sapta%20Dinata/Downloads/exercise%20live%20view/docs/superpowers/specs/2026-12-09-kineticforge-revised-architecture.md), which retires the Fantasy RPG concept in favor of a professional offline-first fitness architecture with lightweight XP progression, IndexedDB persistence, and future multi-device sync readiness.

---

## 1. Intent & Why

KineticForge is a personal, **free, offline-first** Android mobile PWA built primarily for **home strength training & calisthenics**, combining four tools into one cohesive app:

1. **Live On-Device Pose Form Coach & Workout Arena** — real-time Web-Worker MediaPipe skeleton tracking, biomechanical SVG motion guides, validated rep/form evaluation (with honest *"Unable to assess"* fallback), 2-decimal manual & saved-weight PR tracking, and a 7-day video vault with skeleton guides baked into playback.
2. **Adaptive Strength & Calisthenics Calendar** — weekly splits tailored to your owned home tools, difficulty level (`Beginner`, `Intermediate`, `Expert`), session time cap, max home weight cap, and exercise exclusions, with `YYYY-MM-DD` date-only swaps.
3. **Offline Indonesian & Fitness Macro Counter + Gemini Copy/Paste Bridge** — instant fuzzy local meal parsing with transparent serving/cooked-vs-raw assumptions, plus a copy/paste workflow to import meal macro estimates from the Google Gemini mobile app.
4. **Game-Like Evolving Hero & Zepp Smart Scale Tracker** — a stylized cartoonish RPG hero (Male / Female) whose physique visibly evolves from real body composition data (`Weight`, `Height`, `Body Fat %`, verified `FFMI`, `Muscle kg`) alongside RPG armor tiers, stats, daily quests, and weekly boss battles.

### Honest Offline Scope
- **Core features work 100% offline after initial PWA setup** (workouts, timers, PR logs, Pose Coach, 7-day Video Vault, adaptive plans, offline meal dictionary, Zepp history, RPG progression, and JSON backup/restore).
- **Optional Gemini photo meal estimation** uses the user's external online Google Gemini mobile app (copied & pasted into KineticForge); availability and pricing of that external service depend on Google.

### Goals
- Reliable **Airplane-Mode** startup and execution on Android Chrome (verified on **OPPO Find X8**).
- Safe PWA updates (`registerType: 'prompt'`) that **never auto-reload during an active workout or recording**.
- Clean separation between **pure, unit-tested domain engines** and **browser/hardware adapters**.
- Resilient personal data safety via schema-versioned local persistence, `lastBackupAt` reminders, validated JSON export/import round-trips, and explicit separation of JSON backups vs. video clips.

### Non-Goals (v1)
- Cloud sync, accounts, backend servers, or paid in-app LLM APIs.
- Scheduling or tracking Padel/Tennis matches in the calendar (app stays focused on strength & calisthenics; users can use date-only day swaps whenever they want a lighter day).
- Native Android APK build via Capacitor (architecture stays Capacitor-ready, but v1 ships as an installable HTTPS PWA).
- Claiming clinical spinal diagnostics or full Zepp CSV compatibility prior to testing against a real `BODY_*.csv` sample.

---

## 2. Constraints, Performance & Deployment

- **Local Environment:** Node.js `v22.23.3`, npm `10.9.9` available locally; no Python required.
- **Workspace Layout:** Scaffold Vite project directly in `c:\Users\Kelvin Sapta Dinata\Downloads\exercise live view\` (no nested subfolder).
- **HTTPS & Hosting:** Target root-domain static HTTPS hosting (**Cloudflare Pages** or **Netlify**, base `'/'`) for seamless Android PWA install, Camera, `MediaRecorder`, and `WakeLock`. Support `VITE_BASE_PATH` env override in `vite.config.ts` for optional subpath hosts (e.g., GitHub Pages).
- **PWA Update Safety:** Configure `vite-plugin-pwa` with `registerType: 'prompt'` and self-hosted offline assets in `public/mediapipe/` (`maximumFileSizeToCacheInBytes` raised above 15 MB). Only prompt/apply updates when no set, timer, or recording is active.
- **On-Device Pose Performance:** Because MediaPipe's `detectForVideo()` is synchronous, run inference inside a **Web Worker + `OffscreenCanvas`** when supported (supported on modern Android Chrome / OPPO Find X8), with automatic main-thread throttled fallback. Expose an **Adaptive Performance mode**: `Smooth (15 FPS)`, `Battery Saver (10 FPS)`, or `Mirror Only (No AI)`.
- **Video Recording Cap:** Cap composited `MediaRecorder` output around `720p / ~1.2 Mbps` with `MediaRecorder.isTypeSupported` codec probing (`vp9` → `vp8` → `webm` → `mp4`).

---

## 3. Approaches Considered

- **Approach A: Zero-Build Single-File HTML + CDNs** *(Rejected)* — breaks true offline support (Tailwind Play CDN runtime JIT, external FontAwesome/MediaPipe fetches) and cannot cleanly unit-test complex domain logic.
- **Approach B: Vite + Vanilla TypeScript PWA** *(Rejected)* — brittle manual DOM sync across 5 reactive tabs, modals, timers, tool filters, itemized meal breakdowns, and morphing SVGs.
- **Approach C: Vite + React + TypeScript + Bundled Tailwind PWA + Vitest** *(Chosen)* — outputs static `dist/` with compiled CSS (~15 KB), inline Lucide SVG icons, Workbox precaching for app + local MediaPipe assets, and fast Vitest verification for all pure engines.

---

## 4. Phased 3-Milestone Roadmap

| Milestone | Scope & Deliverable | Exit Gate |
|---|---|---|
| **Milestone 1 — Prove the Core** | Offline PWA shell (`prompt` updates), `storageAdapter` + tested JSON backup/restore round-trip, manual 2-decimal & saved-weight workout logging (with Confirm Set bar, PR rules, edit/delete reconciliation), Work/Rest timers + Wake Lock + Web Audio/Speech, **1 validated camera-tracked exercise (Squat)** via Web Worker MediaPipe + smoothed rep/form evaluation (*"Unable to assess"* fallback) + composited 7-day Video Vault recording. | All M1 Vitest suites pass + production build + **OPPO Find X8** real-device checklist verified. |
| **Milestone 2 — Complete Tracking** | Expand validated form scoring to **Push-up, RDL/Hinge, Overhead Press**; full **Plan** tab (strength & calisthenics splits, custom **My Gym Tools**, `Beginner`/`Intermediate`/`Expert` progressions, time/weight caps, exclusions, `YYYY-MM-DD` date-only swaps); **Meals** tab (fuzzy offline Indonesian/English parser with explicit serving/cooked assumptions + Gemini Copy/Paste workflow); **Zepp** tab (verified against real `BODY_*.csv` sample, raw timestamp preservation, manual check-in, Canvas trend chart). | Full M2 Vitest suite + verified against real Zepp CSV + mobile UI check. |
| **Milestone 3 — Add Progression** | Stylized cartoonish/game-like **Male & Female** morphing Hero SVG Avatar driven by verified `FFMI` & `Body Fat %`, **Start vs. Current** comparison toggle, RPG Armor Tiers I–III, `STR`/`AGI`/`VIT`/`TEC` stats, Daily Quests, Weekly Boss (*The Iron Baseline Titan*), Archetype dynamic theme switching, and Onboarding polish. | Full M3 Vitest suite + end-to-end backup/restore & mobile viewport check. |

---

## 5. Architecture & Deep Modules

One primary seam separates **Pure Domain Engines** (zero DOM/browser globals, 100% unit-testable in Vitest) from **Browser/Hardware Adapters** and **React UI**.

```text
exercise live view/
├── index.html
├── package.json
├── vite.config.ts               # Vite + Tailwind + vite-plugin-pwa (registerType: 'prompt')
├── public/
│   ├── icons/                   # PWA app icons (192x192, 512x512, maskable)
│   └── mediapipe/               # Self-hosted MediaPipe WASM + pose_landmarker_lite.task
└── src/
    ├── main.tsx
    ├── App.tsx                  # Shell, 5-tab nav, safe-update banner, onboarding modal
    ├── styles/
    │   └── theme.css            # OLED dark base tokens + Archetype semantic CSS variables
    ├── types/
    │   └── domain.ts            # Persisted state schema (schemaVersion) & domain types
    ├── data/
    │   ├── equipment.ts         # Built-in home/calisthenics tools + presets
    │   ├── exercises.ts         # Strength & Calisthenics catalog, difficulty tiers, cues, tool reqs, load modes
    │   ├── splits.ts            # Strength & Calisthenics weekly templates (+ optional conditioning template)
    │   └── foodDictionary.ts    # ~45+ Indonesian & fitness foods with USDA/TKPI ref, cooked/raw state, serving g
    ├── engines/                 # PURE MODULES (unit-tested with Vitest)
    │   ├── formEvaluator.ts     # Smoothing, camera-angle check, rep hysteresis, 0-100 score or 'unable_to_assess'
    │   ├── mealParser.ts        # Fuzzy offline parser (exposes assumptions) + Gemini copy/paste macro parser
    │   ├── zeppImporter.ts      # Field-specific locale parser + raw timestamp retention + daily-latest projection
    │   ├── workoutPlanner.ts    # Tools, level, time/weight caps, exclusions, YYYY-MM-DD swaps, tiered PR & edit/delete recompute
    │   ├── rpgEngine.ts         # XP, levels, armor tiers, stats, daily quests, weekly boss, set-edit XP reconciliation
    │   └── avatarMorph.ts       # Verified FFM/FFMI + Body Fat % (Male/Female) -> cartoon game hero morph params
    ├── adapters/                # IMPURE BROWSER/HARDWARE SEAMS
    │   ├── storageAdapter.ts    # Versioned localStorage + backup reminders + validated JSON export/import (no videos)
    │   ├── vaultDB.ts           # IndexedDB video clips (eligible for deletion after 7d, cleaned on boot/pre-rec)
    │   ├── poseWorker.ts        # Web Worker running MediaPipe PoseLandmarker off the main thread
    │   ├── poseEngine.ts        # Camera lifecycle, Worker/main fallback, cover projection, composited canvas stream
    │   ├── audioCoach.ts        # Web Audio synthesized tones + optional Web Speech voice callouts
    │   └── wakeLock.ts          # navigator.wakeLock acquire/release + visibilitychange re-acquire
    ├── state/
    │   └── useAppStore.tsx      # React Context + reducer wired cleanly to storageAdapter & pure engines
    └── components/
        ├── layout/              # Top HUD, 5-tab bottom nav, Safe Update banner, Settings/Backup modal, Onboarding
        ├── train/               # Split/Focus Arena, SVG MotionAnimator, PoseCanvas, Confirm-Set/PR Logger, VaultDrawer
        ├── plan/                # Split picker, Difficulty toggle, My Tools manager, Plan constraints, Date-only swap
        ├── meals/               # Macro progress, Fuzzy parser + assumptions breakdown, Gemini Copy/Paste helper
        ├── zepp/                # CSV dropzone + unit-verified preview, Manual check-in modal, Canvas chart
        └── hero/                # Cartoon Male/Female Morphing SVG Hero + Start/Current toggle, Stats, Quests, Boss
```

---

## 6. Detailed Feature Specifications

### A. Visual System (OLED Tactical Game HUD)
- **Surfaces:** OLED dark base (`#090D16`), elevated cards (`#111827`), controls (`#1E293B`), subtle hairline borders (`rgba(255,255,255,0.08)`).
- **Dynamic Archetype Semantic Tokens:**
  - `Iron Vanguard` (Strength / Hypertrophy): Amber `#F59E0B` + Rose `#F43F5E`
  - `All-Rounder` (Hybrid / Calisthenics): Violet `#8B5CF6` + Cyan `#06B6D4`
  - `Court Striker` (Athletic / Agility): Emerald `#10B981` + Cyan `#06B6D4`
- **Ergonomics:** `tabular-nums` monospace for all timers, 2-decimal weights (`12.50 kg`), rep counts, macros, and deltas; `≥44×44px` touch targets; `env(safe-area-inset-bottom)` nav padding; inline **Lucide SVG icons** (no emoji UI chrome).

### B. `Train` Tab — Workout Arena, Validated Pose Coach & Video Vault
- **Adaptive Layout & Distance UX:**
  - **Default 50/50 Split:** Portrait (Top Guide / Bottom Camera) and Landscape (Left Guide / Right Camera).
  - **1-Tap Focus Mode:** Camera expands to ~75% viewport with oversized rep/timer/angle overlay readable from 2–3 meters away, automatic **Screen Wake Lock**, Web Audio tones, and toggleable Web Speech voice callouts.
- **Unified Active-Set Flow & Safe Confirmation:**
  - Tap **Start Set** (optional 5s walk-back countdown) → starts Pose rep tracking + optional Vault recording + Wake Lock.
  - Tap **Finish Set** → stops recording and opens a compact **Confirm & Save Set** bar showing:
    - Editable detected reps (advisory/pre-filled for camera-tracked exercises)
    - 2-decimal weight (`kg`) with load-mode label
    - Form assessment (`0–100` score + praise + 1 cue, OR **`Unable to assess`** with reason if tracking was poor)
  - Tapping **Save Set** (debounced/guarded against double-taps) commits the set, attaches the form result to both the set and Vault clip, checks PRs, awards XP, and starts the Rest timer.
  - **Edit / Delete Set Reconciliation:** Editing or deleting a logged set immediately recomputes the exercise's historical PRs and reconciles any XP/daily-quest credit tied to that set.
  - **Quick Manual Log & Interval Mode:** Log sets directly without camera, or switch to Work/Rest Interval Timer for timed holds/conditioning drills.
- **Weight Convention, Saved Weights & Fair PR Tiers:**
  - Manual numeric input accepting **2 decimal places** (accepts `.` or `,`, e.g., `12.50`, `2.25`). Any entered weight can be pinned to reusable **Saved Weight Chips** (plus `BW` and each exercise's last-used weight).
  - **Explicit Load Modes per Exercise:**
    - **Dumbbells:** Entered **per hand** (clearly labeled `kg / hand`; total set volume doubles internally for bilateral exercises).
    - **Barbell:** Total bar + plates (`kg total`).
    - **Bodyweight / Calisthenics:** Supports **Assisted (`-kg`)**, **Strict (`BW` / `0.00`)**, and **Weighted (`+kg`)**. PRs are compared **within the same tier** (Strict BW compares max reps; Weighted compares total added weight / volume; Assisted tracks least assistance + reps) so assisted sets never falsely beat strict or weighted PRs.
- **Validated Form Evaluation (`formEvaluator.ts`):**
  - **Milestone 1:** Validate **Squat (Side View)** end-to-end first.
  - **Milestone 2:** Expand to **Push-up (Side View)**, **Hinge / RDL (Side View)**, and **Overhead Press (Front / 45° View)**.
  - **Reliability Pipeline:**
    1. **Landmark Smoothing:** Exponential Moving Average (EMA) / One-Euro filter on key joint coordinates to eliminate frame-to-frame jitter.
    2. **Camera Placement & Occlusion Check:** Verify primary joints stay visible (`visibility ≥ 0.6` across sustained frames) and check side-vs-front silhouette ratio for side-view exercises; guide the user if out of frame.
    3. **Rep State Machine with Per-Rep Phase Reliability:** Explicit `ready → descending → bottom/peak → ascending → rep_complete` thresholds plus minimum rep duration (≥0.6s). **Every assessed rep must have reliable tracking across its key phases (including the bottom/turnaround phase where depth is measured)** — a set-wide percentage alone is not sufficient.
    4. **Honest `"Unable to assess"` Outcome:** If any rep loses reliable tracking through its key phase, it is excluded from form scoring; if zero reliably tracked reps are segmented, return `status: 'unable_to_assess'` with a clear positioning tip (e.g., *"Move back 0.5m so ankles and shoulders stay in frame"*) instead of a misleading low score. Acceptance target for real-phone validation: validate rep counts & depth classification against manually reviewed recordings (≤ ±1 rep error per 10-rep set).
    5. **Honest Biomechanical Labeling:** Frame torso metrics explicitly as **2D landmark alignment estimates** (e.g., *torso lean stability*), never as clinical spinal alignment proof.
- **Composited 7-Day Video Vault (`vaultDB.ts`):**
  - **Live Mirror Mode (`0 MB`)** vs. **Vault Rec Mode:** Captures the **composited `<canvas>` stream** with live camera + MediaPipe skeleton + joint-angle overlays baked into the recording so visual guides remain visible on playback.
  - **Actual MIME Type & Matching File Extension:** Persist the actual `MediaRecorder.mimeType` (e.g., `video/webm;codecs=vp9` → `.webm`, `video/mp4` → `.mp4`) alongside each clip record and generate matching download filenames — never hardcode `.webm` when an MP4 fallback is recorded.
  - Clips are stored in `IndexedDB` with `expiresAt = createdAt + 7 days` and **`eligible for deletion after 7 days; cleaned up when the app launches and before new recordings`**.
  - Requests `navigator.storage.persist()` (protecting against automatic browser eviction, *not* manual site-data clearing). Failed recordings or `QuotaExceededError` show a clear warning and **never block or lose the logged workout set**.
  - **In-Tab Vault Drawer:** Storage usage gauge, clip cards with exercise, date, Form Score / *"Unable to assess"* badge, days-left pill, **Play**, **Download** (using the clip's actual MIME extension), **Pin/Unpin** (exempts PR clips from 7-day cleanup), and **Delete**.

### C. `Plan` Tab — Adaptive Strength & Calisthenics Calendar
- **Strength-First Focus (No Padel Calendar Required):**
  - **Weekly Split Templates:**
    1. `Upper / Lower Strength` (4-Day)
    2. `Full Body Strength` (3-Day)
    3. `Push / Pull / Legs` (6-Day)
    4. `Calisthenics Mastery` (4-Day progressive bodyweight/bar/dip/core skill track)
    5. *(Optional)* `Athletic Conditioning Add-On` (for users who ever want dedicated agility/mobility sessions)
- **Adaptive Strength Controls:**
  - **Difficulty Level (`Beginner` / `Intermediate` / `Expert`):** Tunes sets, reps, rest, and selects the appropriate progression ladder (e.g., *Incline Push-up → Standard Push-up → Archer/Decline Push-up*; *Dead Hang / Banded Pull-up → Strict Pull-up → Weighted Pull-up*; *Box/BW Squat → Goblet/Barbell Squat → Bulgarian/Pistol Squat*).
  - **My Gym Tools Inventory:** Quick presets (**Full Home** = Adjustable Dumbbells, Barbell, Pull-up Bar, 2 kg Light Dumbbells; **Dumbbells & Pull-up Bar**; **Bodyweight Only**) toggle checkboxes in a full Equipment Inventory (*Adjustable Dumbbells*, *2 kg Light Dumbbells*, *Barbell*, *Pull-up Bar*, *Weight Bench*, *Resistance Bands*, *Kettlebell*, *Parallettes / Dip Bars*, *Gymnastic Rings*, *Ab Wheel*), plus **Add Custom Tool** (name + category) and **Add Custom Exercise** so personal gear dynamically adapts workouts.
  - **Session Time Cap (`20 / 35 / 45 / 60 min`):** Automatically trims accessory sets/exercises to fit your available time.
  - **Max Home Weight Cap (Optional):** Set your heaviest dumbbell/barbell; when a logged weight nears your cap, suggests harder unilateral or calisthenics progressions.
  - **Exercise Exclusions:** Exclude any exercise (e.g., due to joint discomfort) to auto-substitute a safe movement-pattern alternative across all splits.
- **Date-Only Same-Day Swap (`YYYY-MM-DD`):** Editing today's focus (e.g., switching to *Light Recovery* after a tiring day) or swapping an exercise affects **only that calendar date** and reverts automatically next week.

### D. `Meals` Tab — Transparent Offline Parser + Gemini Copy/Paste Bridge
- **Calorie & Macro Target Formula (Milestone 2):**
  - Priority order: (1) Latest **Zepp BMR** × editable Activity Multiplier (`1.2`–`1.725`); (2) **Mifflin-St Jeor** when explicit physiological **Age** and **Biological Sex** inputs are provided (stored separately from the cosmetic Hero Avatar frame); (3) **Manual calorie target** if neither BMR nor Age+Sex are provided.
  - Goal modifier: `Lean Cut −15%`, `Body Recomp 0%`, `Lean Bulk +10%`.
  - Macro split: **Protein** = `2.0 g/kg FFM` when Body Fat % is known (otherwise `1.6 g/kg` body weight); **Fat** = `25%` of target calories (`÷ 9 kcal/g`, floor `0.6 g/kg` body weight); **Carbs** = remaining calories (`÷ 4 kcal/g`). All targets remain manually overridable.
- **100% Offline Fuzzy Indonesian + English Parser (`mealParser.ts`):**
  - Preloaded with ~45+ Indonesian & fitness foods citing approximate reference data (**USDA FoodData Central** & **Indonesian TKPI / Panganku** averages). Every item stores explicit **`state: 'cooked' | 'raw'`** and **`defaultServingGrams`** (e.g., *Sate Taichan · 20g/tusuk · cooked*, *Nasi Merah · 150g/porsi · cooked*, *Dada Ayam · 100g · cooked*).
  - Understands Indonesian + English units (`tusuk`, `butir`, `potong`, `porsi`, `mangkok`, `sdm`, `sdt`, `scoop`, `g/gr/gram`, `ml`, `pcs`), decimal commas (`1,5`), fractions (`1/2`), cooking-method modifiers (`goreng` vs `bakar`/`rebus`/`kukus`), and fuzzy typo matching.
  - **Transparent Itemized Breakdown:** Every matched line explicitly exposes its assumptions (*"Matched: Sate Taichan (cooked, 20g/tusuk, fuzzy)"*) with quick quantity/edit controls, and highlights unmatched tokens with a 1-tap **"Add Custom Food"** dialog.
- **Primary Gemini Photo Workflow (Copy → Paste → Review → Save):**
  - **1-Tap "Copy Gemini Photo Prompt":** Copies a concise prompt for the Google Gemini mobile app (*"Estimate this meal's macros and reply in 1 line: Meal Name | 520 kcal | 42g P | 48g C | 16g F"*).
  - **Paste & Auto-Parse:** Pasting Gemini's response (1-line format or standard macro text) populates an editable review card before saving, with a 1-tap **"Save as Preset / Add to Offline Dictionary"** option.
  - *(Optional/Experimental: plain-text `share_target` may be registered in `manifest.json`, explicitly documented as conditional since Gemini Android's Share button generates a web link rather than raw macro text.)*

### E. `Zepp` Tab — Verified Body Composition Importer & Trends
- **Tracked Zepp Metrics:** `Weight (kg)`, `Body Fat (%)`, derived `Fat Mass (kg)` and `FFM (kg)`, `Muscle (kg)`, `BMI`, `BMR (kcal)`, plus optional `Water (%)`, `Protein (%)`, `Visceral Fat`, `Bone Mass (kg)`, `Body Score`, and `Body Type`.
- **Real-CSV Verification & Raw Timestamp Retention (`zeppImporter.ts`):**
  - Preserve **every unique timestamped entry** in `bodyMetrics[]` keyed by a stable record identity (`source + normalizedTimestampIso + weightKg`) so importing the same CSV twice never creates duplicates; derive **"latest reading per calendar day"** purely as a view projection for charts and daily deltas.
  - Use **field-specific locale parsing** (e.g., `BMR: 1.903` → `1903 kcal` vs `Weight: 98,40` → `98.40 kg`) and require confirmation in an **Import Preview Modal** showing mapped columns, unit toggles (`kg / %`), parsed sample rows, and skipped-line warnings.
  - Full Zepp CSV compatibility will be validated against a **real `BODY_*.csv` export** in Milestone 2 before marking verified.
- **Manual Check-In & Baseline:** Quick weigh-in modal (`+50 XP`, `+1 VIT`, capped once per local calendar day). Avatar Baseline defaults to the **earliest recorded timestamp**, with a **"Set as Baseline"** pin button on any entry.

### F. `Hero` Tab — Stylized Cartoon RPG Hero & Verified FFMI Morphing (Milestone 3)
- **Corrected FFMI & Body-Composition Math (`avatarMorph.ts`):**
  - $\text{Fat-Free Mass (FFM)} = \text{Weight}_{kg} \times (1 - \text{Body Fat \%} / 100)$
  - $\text{FFMI} = \text{FFM} / (\text{Height}_m)^2$ (also optionally display normalized FFMI: $\text{FFMI} + 6.1 \times (1.8 - \text{Height}_m)$)
  - `Muscle kg` from Zepp is displayed as its own tracked metric and **never substituted for FFM** in the FFMI formula.
  - **Missing Body Fat Fallback:** If Body Fat % has not been logged, display `FFMI: — (add Body Fat %)` and render a clean default/approximate athletic silhouette without inventing fake fat/muscle numbers.
- **Cartoonish / Game-Like Male & Female Hero SVG:**
  - Bold-outlined, cel-shaded RPG character with **Male** and **Female** body-frame curves calibrated separately for FFMI & Body Fat %.
  - Morphs across **two axes**: (1) **Physique** (shoulders, chest/arms/legs, midsection taper, definition lines) + **Start vs. Current** comparison toggle with real deltas; (2) **RPG Armor Tiers** (Lv 1–4 *Tier I Initiate*, Lv 5–9 *Tier II Forged*, Lv 10+ *Tier III Apex*).
- **Attributes, Quests & Boss:** `STR`, `AGI`, `VIT`, `TEC`, 3 Daily Quests (midnight reset), Weekly Boss (*The Iron Baseline Titan*, Monday reset, `+500 XP`), with XP/quest reconciliation when sets are edited or deleted.
- **Backup & Restore (Settings Modal — Built in Milestone 1):**
  - Displays `Last backup: <date or Never>` and shows a gentle reminder badge after 7+ days or 10+ new logged sets.
  - **Export JSON Backup** downloads a versioned `.json` snapshot of all structured app data (**explicitly labeled: excludes IndexedDB video clips; download videos individually from the Vault**).
  - **Import JSON Backup** validates schema, previews record counts (sets, PRs, saved weights, settings), explicitly warns **"Replace all current local data with this backup?"** (replace mode, not ambiguous merge, with a pre-restore summary), and restores cleanly.

---

## 7. Verification & Real-Device Testing Strategy

### Automated Unit Suite (Vitest — Pure Engines + Storage Round-Trip)
- `storageAdapter.test.ts` — schema migration, corrupt-JSON fallback, and full **export → import round-trip** equality.
- `formEvaluator.test.ts` — smoothing, visibility & angle gating, *"Unable to assess"* on occluded/noisy frames, rep hysteresis, and accurate scoring (Squat in M1; Push-up, RDL, Overhead Press in M2).
- `workoutPlanner.test.ts` — 2-decimal weights, DB per-hand vs BB total vs BW assisted/strict/weighted PR tiers, set edit/delete PR recomputation, custom tools, Beginner/Intermediate/Expert progressions, time/weight caps, exclusions, and `YYYY-MM-DD` swaps.
- `mealParser.test.ts` — cooked/raw serving assumptions, fuzzy matching, unmatched tokens, and Gemini copy/paste macro parsing.
- `zeppImporter.test.ts` — validated against real `BODY_*.csv` fixture, field-specific `98,40` / `1.903` parsing, and raw timestamp preservation with daily-latest projection.
- `avatarMorph.test.ts` & `rpgEngine.test.ts` — verified FFM/FFMI formula, missing-BF fallback, Male/Female clamping, and set-edit XP reconciliation.

### Real-Device Acceptance Requirements (OPPO Find X8 — Pending Until Tested on Device)
*(Automated Vitest checks and desktop checks do NOT substitute for these real-phone acceptance requirements; Milestone 2 remains deferred until these pass on device.)*
1. **Cold Airplane-Mode Launch:** Install PWA over HTTPS, confirm offline model precache completes, toggle Airplane Mode, kill Chrome, and cold-launch KineticForge cleanly.
2. **Sustained Camera + Skeleton + Composited Recording:** Run a full multi-set Squat session with Worker MediaPipe + composited Vault recording; verify UI responsiveness, FPS stability, thermal comfort, and saved clip playback with visible skeleton guides.
3. **Interruptions & Edge Cases:** Test Portrait ↔ Landscape rotation, Front ↔ Rear camera flip, app backgrounding/resume (Wake Lock re-acquire), and Camera permission denial (graceful fallback to manual logging).
4. **Low Storage / Recording Failure Safety:** Simulate recording failure / storage error and confirm the logged workout set & PR still save cleanly.
5. **Clean-Install Backup Round-Trip:** Export JSON backup, clear site data (or open a fresh profile), import backup, and verify all workouts, saved weights, PRs, and settings restore identically.
6. **Safe PWA Update:** Deploy a new build while a timer/set is running and confirm the app does **not** reload mid-set (`registerType: 'prompt'`).
