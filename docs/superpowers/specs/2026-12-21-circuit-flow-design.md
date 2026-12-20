# KineticForge — Circuit Flow & YouTube Mix-and-Match Redesign

**Date:** 2026-12-21  
**Status:** Approved (2026-12-21)  
**Recommended Base Branch for Implementation:** `origin/feat/time-first-pilot` (`7e6ea15`), which already includes the follow-along trainer (`4180919`), pre-rendered anatomical 3D guides (`8f07c2f`), daily muscle summary (`4793029`), and the 4-move timed pilot (`7e6ea15`).

---

## 1. Intent & Why

KineticForge already has strong foundations (offline PWA, local MediaPipe Pose, Brian Neural voice coach, 18-region muscle map, IndexedDB storage), but day-to-day workouts feel harder to use than following a YouTube video (specifically **Oliver Sjöström**'s follow-along sessions):

- `jW03IPooIlY` — *30 Min Extreme HIIT (Full Body, No Equipment)*: `45s work / 15s rest`, Warm-Up → Lower Body → Cardio → Water Break → Upper Body → Core → Finisher → Cool Down.
- `gZ5Mc0UqQN4` — *1 Hour Full Body With Dumbbells*: `40s work / 20s rest`, Warm-Up → 8 circuits (2 rounds each) → Water Break → Finisher → Cool Down.

The two main pain points to solve are **staying in the flow** and **logging reps without stalling the clock**, while adding what YouTube cannot do: **smart planning across videos**, **muscle-group tracking**, and **progressive "push me harder" targets**.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **One-tap Start Screen:** Pick Focus, Equipment, and Duration → press **Start** on a YouTube-style circuit arc (`Warm-Up → Standing Circuits → Water Break → Floor/Core & Finisher → Cool Down`).
- **YouTube-derived Exercise Pool (metadata only):** Store structured moves extracted from user-provided videos (muscles, equipment, circuit role, camera zone, default interval, voice cues) so the app can mix-and-match fresh workouts or replay a saved video template.
- **Uninterrupted Follow-Along Clock:** Never pause the workout timer waiting for rep input or camera framing.
- **Zero-friction Hybrid Rep Logging:** Optional camera auto-fill during work intervals on supported moves from a **single fixed phone position**; pre-filled **`-` / `+`** rest-strip controls during `15–20s` rest (auto-saves at `0` if untouched); fast post-workout recap to fill any skipped items.
- **Camera Setup Respect:** Group **standing** moves together and **floor/mat** moves together after the Water Break so the phone moves at most once per workout.
- **Interval-Aware Progression ("Push Me Harder"):** Track bests per `(exerciseId, workSeconds, weightKg)` and automatically nudge next session's target up (`+1 rep`, next dumbbell weight step, or denser interval).

### Non-Goals
- Downloading, bundling, or embedding YouTube video, audio, or thumbnails.
- Live client-side scraping of YouTube URLs/transcripts inside the PWA.
- Rewriting KineticForge's IndexedDB schema, cloud sync adapter, or Brian Neural pipeline.
- Claiming automatic camera rep counting works reliably for floor core moves, static holds, or rapid spinning HIIT moves.

### Anti-Goals
- Blocking or pausing a live interval because of poor camera visibility.
- Asking the user to reposition their phone between back-to-back circuit moves.
- Fabricating fake rep counts (e.g., logging `0` as "0 reps performed") when camera tracking is unreliable or skipped.

## 3. Constraints
- **Offline-first PWA:** All pool metadata, voice cues, timers, and pose tracking run locally without network access.
- **Preserve existing data & licensing:** Reuse `dataDB.ts` (IndexedDB `kineticforge_data_v1`), `muscleAnalytics.ts`, `voiceManifest` / Brian Neural MP3s, and metadata-only attribution rules.
- **Responsive mobile-first:** Controls must remain large (`>=44px`) and glanceable at arm's length (`2.5–3m`) during rest.
- **Separate deployment approval:** Keep work on a feature branch; do not merge to `main` (which triggers GitHub Pages) or deploy Firebase without explicit approval.

## 4. Approaches Considered

| Approach | Summary | Trade-off | Decision |
|---|---|---|---|
| **A. Circuit Player + Mix-and-Match Pool** | Extract structured metadata from user-shared YouTube videos into a reusable local pool; generate camera-zone-grouped YouTube-style arcs with a non-blocking clock, rest-strip auto-save, camera auto-fill, and interval-aware progression. | One-time metadata extraction per new video in chat; unifies cleanly with existing `feat/time-first-pilot`. | **Selected** |
| **B. Fixed Video Playlists Only** | Save each YouTube video strictly as a static replay list. | Faster to build, but no cross-video mix-and-match and gets repetitive. | Rejected |
| **C. Live In-App YouTube URL Importer** | Parse YouTube URLs directly inside the browser app. | Fragile (CORS/API keys), fails offline, and descriptions rarely contain clean muscle/equipment/camera metadata. | Rejected |

## 5. Key Design Decisions

1. **Exercise Pool Schema (new metadata layer on top of `exercises.ts`):**
   Each curated/YouTube move adds lightweight circuit metadata:
   - `sourceVideoIds: string[]` (e.g., `['oliver_30m_hiit']`, `['oliver_60m_db']`)
   - `circuitRole`: `'warmup' | 'lower' | 'upper' | 'functional' | 'cardio' | 'core' | 'finisher' | 'cooldown'`
   - `cameraZone`: `'standing' | 'floor' | 'either'`
   - `trackingMode`: `'auto_rep' | 'manual_rep' | 'hold'`
   - `defaultInterval`: `{ workSec: number; restSec: number }` (e.g., `40/20` or `45/15`)
   - Existing muscle region mappings (`primary` / `secondary`) are reused directly for both generation and the `Progress → Muscles` heatmap.

2. **Mix-and-Match Generator (`circuitGenerator`):**
   - Inputs: `focus` (`full_body` | `hiit` | `upper` | `lower` | `core`), `equipment` (`none` | `dumbbells` | `all_owned`), `durationMin` (`20 | 30 | 45 | 60`), optional `sourceVideoId` (for exact replay).
   - Orders blocks as: `Warm-Up → Standing Circuits (grouped) → Water Break (60s) → Floor/Core & Finisher → Cool Down`.
   - Prioritizes exercises targeting **under-trained muscle regions** from recent `workoutLogs` while honoring user exclusions.

3. **Non-Blocking Circuit Player & Hybrid Logging:**
   - **Camera mode:** Designed for one fixed **45° diagonal, hip-height (~2.5–3m)** position. One-tap **Timer Only** toggle skips camera entirely.
   - **Work state:** Large countdown, visual guide (anatomical 3D clip or motion rig), target badge (`Beat 12 reps @ 10 kg`), next-up preview, and voice cues. If camera is on and move is `auto_rep`, count live without ever blocking the clock on lost visibility.
   - **Rest state (`15–20s`):** Shows the *just-completed* move with pre-filled Weight/Reps **`-` / `+`** steppers (populated from reliable camera count, else last workout's value as a starting point, clearly marked if unconfirmed). Auto-saves and advances when rest hits `0`.
   - **Post-workout recap:** Lists any unconfirmed intervals for quick fill, shows the Front/Back muscle map of muscles hit, and highlights next-session progression bumps.

4. **Interval-Aware "Push Me Harder" Engine:**
   - Computes target per `(exerciseId, workSec)` from historical `WorkoutSetLog` records:
     - **Bodyweight / rep moves:** Beat target cleanly → `+1 rep` next session.
     - **Dumbbell moves:** Beat upper rep threshold twice (or by ≥ 2 reps at current weight) → suggest next weight increment (`+2 kg` or next owned dumbbell step) and reset rep target downward slightly.
     - **Unreliable/missed camera count:** Never used to lower or falsely inflate progression targets.
   - Clearly separated from the existing XP/Level consistency score.

## 6. Left to the Implementation Plan / Builder
- Exact extraction of all individual exercise names and timestamps from `jW03IPooIlY` and `gZ5Mc0UqQN4` (requires user confirmation if any YouTube chapters omit individual move names).
- Exact UI wiring between the existing `TrainArena.tsx` / `PlanView.tsx` on `origin/feat/time-first-pilot` and the new Circuit Start Screen.
- Which additional pose trackers (e.g., lunge, row, jumping jacks, high knees) are worth adding *after* the core circuit flow and rest-strip logging ship and pass phone testing.
- Voice cue audio generation for any newly added exercise names (using existing `npm run voice:generate` offline pipeline).
