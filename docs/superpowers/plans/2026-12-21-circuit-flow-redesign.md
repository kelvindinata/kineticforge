# Execution Plan: KineticForge Circuit Flow & YouTube Mix-and-Match Redesign

**Date:** 2026-12-21  
**Spec:** [docs/superpowers/specs/2026-12-21-circuit-flow-design.md](../specs/2026-12-21-circuit-flow-design.md)  
**Base Branch:** `origin/feat/time-first-pilot` (`7e6ea15`)  
**Feature Branch:** `feat/circuit-flow-redesign`

## Key Invariants
1. Keep `EXERCISES` in `src/data/exercises.ts` untouched so `src/data/voiceManifest.test.ts` continues to verify every bundled Brian Neural MP3 clip. New curated moves live in `src/data/circuitMoves.ts` and merge inside `getAllAvailableExercises(plan)` in `src/engines/planEngine.ts`.
2. Keep `dist/sw.js` precache under `1,500,000` bytes and keep initial Classic controls present on `TrainArena` when no queue is active so `scripts/verify-workout-browser.mjs` passes at `360px` and `390px`.
3. Never merge to `main`, force-push, or deploy Firebase without separate approval.
4. Keep Oliver Sjöström videos strictly as metadata-only reference templates (no bundled video/audio/thumbnails).

## Steps
- **Step 0:** Branch `feat/circuit-flow-redesign` from `origin/feat/time-first-pilot`, approve spec, save plan, verify baseline `npm test`, commit docs.
- **Step 1:** Create `src/data/circuitMoves.ts` (15 curated moves + muscle roles), register roles in `src/engines/muscleRegions.ts`, merge in `src/engines/planEngine.ts`, create `src/data/circuitPool.ts` & `src/data/circuitPool.test.ts`.
- **Step 2:** Create `src/engines/circuitGenerator.ts` & `src/engines/circuitGenerator.test.ts` (camera-zone grouping, Water Break placement, equipment/exclusion filtering, 7-day muscle balancing, source template replay).
- **Step 3:** Create `src/engines/intervalProgression.ts` & `src/engines/intervalProgression.test.ts` (interval-aware targets, bodyweight `+1 rep`, DB weight bump, hold/baseline/unconfirmed/legacy guards).
- **Step 4:** Add `RepConfidence` / `repConfidence?` to `src/types/domain.ts`, guard `recomputeExercisePRMap` in `src/engines/workoutPlanner.ts`, extend `ActiveWorkoutQueue` and add `commitCircuitIntervalLog` (+ unconfirmed edit promotion) in `src/state/useAppStore.tsx`.
- **Step 5:** Create `CircuitStartCard.tsx`, `CircuitRestStrip.tsx`, `CircuitRecapCard.tsx`, and `CircuitRestStrip.test.tsx`.
- **Step 6:** Wire non-blocking Circuit Player, fixed-spot camera auto-fill, `60s` Water Break, and Recap into `src/components/train/TrainArena.tsx` + `src/state/circuitFlow.integration.test.tsx`.
- **Step 7:** Run `npm test`, `npm run build`, `node scripts/verify-workout-browser.mjs`, push `feat/circuit-flow-redesign`, and verify remote SHA.
