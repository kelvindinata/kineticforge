import { GEAR_PRESETS } from '../data/equipment';
import { imported } from '../data/catalog';
import { EXERCISES, type ExerciseDefinition } from '../data/exercises';
import { CIRCUIT_EXTRA_EXERCISES } from '../data/circuitMoves';
import { CC0_EXTRA_EXERCISES } from '../data/cc0VideoMoves';
import { TIFFXDAN_EXTRA_EXERCISES } from '../data/tiffxdanMoves';
import { exerciseFocus, pickWarmupAndCooldown, type RoutineFocus, type RoutineStep } from '../data/routines';
import { DAY_WORKOUT_FOCUSES, getSplitTemplateById } from '../data/splits';
import type {
  CustomExercise,
  DifficultyLevel,
  PlanState,
  WorkoutSetLog,
} from '../types/domain';

export interface ResolvedPlanExercise {
  originalId: string;
  exercise: ExerciseDefinition;
  targetSets: number;
  targetReps: number;
  restSeconds: number;
  workSeconds?: number;
  swappedReason: string | null;
  progressionTip: string | null;
}

export interface ResolvedWorkoutDay {
  dateKey: string;
  dayIndex: number;
  dayName: string;
  focusLabel: string;
  isRestDay: boolean;
  hasDateOverride: boolean;
  estimatedMinutes: number;
  warmUp: RoutineStep[];
  exercises: ResolvedPlanExercise[];
  cooldown: RoutineStep[];
}

export function createDefaultPlanState(): PlanState {
  return {
    selectedSplitId: 'upper_lower_4',
    difficultyLevel: 'intermediate',
    ownedToolIds: [...GEAR_PRESETS[0].toolIds],
    customTools: [],
    customExercises: [],
    sessionMinutesCap: 45,
    maxHomeWeightKg: null,
    excludedExerciseIds: [],
    dateOverrides: {},
  };
}

function customToExerciseDef(custom: CustomExercise): ExerciseDefinition {
  return {
    id: custom.id,
    name: custom.name,
    nameId: custom.name,
    category: custom.category,
    loadMode: custom.loadMode,
    bilateralDumbbell: custom.loadMode === 'db_per_hand',
    movementPattern: custom.movementPattern,
    difficulty: custom.difficulty,
    requiredToolIds: custom.requiredToolIds,
    progressionFamily: custom.movementPattern,
    swapFallbackIds: [],
    cameraAngleHint: 'Side View 90°',
    formScoringEnabled: false,
    startPhotoPath: 'exercise-guides/bodyweight_squat.jpg',
    startPhotoCaption: 'Custom exercise setup.',
    cues: custom.cues.length > 0 ? custom.cues : ['Perform with controlled 2s eccentric and 1s concentric tempo.'],
    spokenInstructions: {
      'en-US': `${custom.name}. Perform with controlled form and full range of motion.`,
      'id-ID': `${custom.name}. Lakukan dengan teknik terkontrol dan rentang gerak penuh.`,
    },
    defaultSets: 3,
    defaultReps: 10,
    defaultRestSec: 90,
  };
}

export function getAllAvailableExercises(plan: PlanState): ExerciseDefinition[] {
  const seen = new Set<string>();
  const out: ExerciseDefinition[] = [];
  for (const ex of [...EXERCISES, ...CIRCUIT_EXTRA_EXERCISES, ...CC0_EXTRA_EXERCISES, ...TIFFXDAN_EXTRA_EXERCISES, ...plan.customExercises.map(customToExerciseDef), ...imported]) {
    if (seen.has(ex.id)) continue;
    seen.add(ex.id);
    out.push(ex);
  }
  return out;
}

export function dayIndexFromDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  // Convert JS Sun=0..Sat=6 -> Mon=0..Sun=6
  return (dt.getUTCDay() + 6) % 7;
}

function hasRequiredTools(ex: ExerciseDefinition, owned: Set<string>): boolean {
  return ex.requiredToolIds.every((id) => owned.has(id));
}

const DIFFICULTY_RANK: Record<DifficultyLevel, number> = {
  beginner: 0,
  intermediate: 1,
  expert: 2,
};

function pickExerciseForLevelAndGear(
  desiredId: string,
  catalog: ExerciseDefinition[],
  ownedSet: Set<string>,
  excludedSet: Set<string>,
  difficulty: DifficultyLevel,
): { exercise: ExerciseDefinition; swappedReason: string | null } | null {
  const byId = new Map(catalog.map((e) => [e.id, e]));
  const desired = byId.get(desiredId);
  if (!desired) return null;

  // 1. Check if progression family has a better difficulty match (e.g., incline_pushup -> pushup -> archer_pushup)
  const familyCandidates = catalog.filter(
    (e) =>
      e.progressionFamily === desired.progressionFamily &&
      hasRequiredTools(e, ownedSet) &&
      !excludedSet.has(e.id),
  );

  // For calisthenics progression families (pushup, squat bw, etc.), prefer exact difficulty match when desired is same family & not explicitly forced
  const exactDifficultyMatch = familyCandidates.find(
    (e) =>
      e.difficulty === difficulty &&
      (desired.category === 'calisthenics' || desired.requiredToolIds.length === 0
        ? e.category === 'calisthenics' || e.requiredToolIds.length === 0
        : true),
  );

  const desiredEligible = hasRequiredTools(desired, ownedSet) && !excludedSet.has(desired.id);

  if (desired.category === 'calisthenics' && exactDifficultyMatch && exactDifficultyMatch.id !== desired.id) {
    return {
      exercise: exactDifficultyMatch,
      swappedReason: `Adjusted to ${difficulty} progression`,
    };
  }

  if (desiredEligible) {
    return { exercise: desired, swappedReason: null };
  }

  // 2. Try explicit fallback list
  for (const fbId of desired.swapFallbackIds) {
    const fb = byId.get(fbId);
    if (fb && hasRequiredTools(fb, ownedSet) && !excludedSet.has(fb.id)) {
      return {
        exercise: fb,
        swappedReason: excludedSet.has(desired.id)
          ? `Substituted (excluded ${desired.name})`
          : `Adapted for owned tools`,
      };
    }
  }

  // 3. Try any compatible exercise in the same progression family, sorted closest to difficulty
  if (familyCandidates.length > 0) {
    familyCandidates.sort(
      (a, b) =>
        Math.abs(DIFFICULTY_RANK[a.difficulty ?? 'intermediate'] - DIFFICULTY_RANK[difficulty]) -
        Math.abs(DIFFICULTY_RANK[b.difficulty ?? 'intermediate'] - DIFFICULTY_RANK[difficulty]),
    );
    return {
      exercise: familyCandidates[0],
      swappedReason: excludedSet.has(desired.id)
        ? `Substituted (excluded ${desired.name})`
        : `Adapted for owned tools`,
    };
  }

  // 4. Fallback to any bodyweight non-excluded exercise
  const anySafe = catalog.find((e) => hasRequiredTools(e, ownedSet) && !excludedSet.has(e.id));
  if (anySafe) {
    return { exercise: anySafe, swappedReason: 'Substituted with compatible movement' };
  }
  return null;
}

function estimateMinutesForItems(items: ResolvedPlanExercise[]): number {
  const totalSets = items.reduce((s, item) => s + item.targetSets, 0);
  // ~2.5 min per set (work + rest + setup) + 4 min warmup
  return Math.round(4 + totalSets * 2.5);
}

export function resolveDayPlan(
  plan: PlanState,
  dateKey: string,
  historyLogs: WorkoutSetLog[],
  rotation=0, stretching=false,
): ResolvedWorkoutDay {
  const split = getSplitTemplateById(plan.selectedSplitId);
  const dayIndex = dayIndexFromDateKey(dateKey);
  const templateDay = split.days[dayIndex] ?? split.days[0];
  const override = plan.dateOverrides[dateKey];

  const focus = DAY_WORKOUT_FOCUSES.find(item => item.id === override?.workoutFocusId);
  const focusLabel = override?.focusLabel ?? focus?.label ?? templateDay.focusLabel;
  const isRestDay = override?.isRestDay ?? (!focus && Boolean(templateDay.isRestDay));

  if (isRestDay) {
    return {
      dateKey,
      dayIndex,
      dayName: templateDay.dayName,
      focusLabel,
      isRestDay: true,
      hasDateOverride: Boolean(override),
      estimatedMinutes: 0,
      warmUp: [],
      exercises: [],
      cooldown: [],
    };
  }

  const catalog = getAllAvailableExercises(plan);
  const ownedSet = new Set([
    ...plan.ownedToolIds,
    ...plan.customTools.map((t) => t.id),
  ]);
  const excludedSet = new Set(plan.excludedExerciseIds);
  const byId = new Map(catalog.map((e) => [e.id, e]));

  const setsDelta = plan.difficultyLevel === 'beginner' ? -1 : plan.difficultyLevel === 'expert' ? 1 : 0;

  // Build highest logged weight per exercise for maxHomeWeightKg cap check
  const maxLoggedByEx = new Map<string, number>();
  for (const log of historyLogs) {
    const prev = maxLoggedByEx.get(log.exerciseId) ?? 0;
    if (log.enteredWeightKg > prev) {
      maxLoggedByEx.set(log.exerciseId, log.enteredWeightKg);
    }
  }

  const resolved: ResolvedPlanExercise[] = [];
  for (const rawId of focus?.exerciseIds ?? templateDay.exerciseIds) {
    const manualSwapId = override?.replacedExercises?.[rawId];
    let chosen: { exercise: ExerciseDefinition; swappedReason: string | null } | null = null;

    if (manualSwapId && byId.has(manualSwapId)) {
      chosen = { exercise: byId.get(manualSwapId)!, swappedReason: 'Swapped for today only' };
    } else {
      chosen = pickExerciseForLevelAndGear(
        rawId,
        catalog.filter(ex => !ex.library),
        ownedSet,
        excludedSet,
        plan.difficultyLevel,
      );
    }

    if (!chosen) continue;

    const targetSets = Math.max(2, Math.min(5, chosen.exercise.defaultSets + setsDelta));
    const targetReps =
      plan.difficultyLevel === 'beginner'
        ? chosen.exercise.defaultReps
        : plan.difficultyLevel === 'expert'
          ? chosen.exercise.defaultReps + 2
          : chosen.exercise.defaultReps;

    let progressionTip: string | null = null;
    if (
      plan.maxHomeWeightKg !== null &&
      plan.maxHomeWeightKg > 0 &&
      chosen.exercise.loadMode !== 'bw_tiered'
    ) {
      const heaviest = maxLoggedByEx.get(chosen.exercise.id) ?? 0;
      if (heaviest >= plan.maxHomeWeightKg * 0.95) {
        progressionTip = `Near your ${plan.maxHomeWeightKg} kg home weight cap — progress via unilateral split-stance, slower 3s eccentric tempo, or calisthenics variation.`;
      }
    }

    resolved.push({
      originalId: rawId,
      exercise: chosen.exercise,
      targetSets,
      targetReps,
      restSeconds: chosen.exercise.defaultRestSec,
      swappedReason: chosen.swappedReason,
      progressionTip,
    });
  }

  // Trim accessory sets/items cleanly to honor sessionMinutesCap on base template exercises
  const cap = plan.sessionMinutesCap;
  while (estimateMinutesForItems(resolved) > cap + 3) {
    let trimmed = false;
    for (let i = resolved.length - 1; i >= 0; i--) {
      if (resolved[i].targetSets > 2) {
        resolved[i] = { ...resolved[i], targetSets: resolved[i].targetSets - 1 };
        trimmed = true;
        break;
      }
    }
    if (!trimmed) {
      if (resolved.length > 2) {
        resolved.pop();
      } else {
        break;
      }
    }
  }

  // Append date-only user-added Cardio / HIIT finishers or extra exercises (never trimmed away)
  if (override?.addedExerciseIds && override.addedExerciseIds.length > 0) {
    for (const addedId of override.addedExerciseIds) {
      const ex = byId.get(addedId);
      if (!ex) continue;
      resolved.push({
        originalId: `added_${addedId}`,
        exercise: ex,
        targetSets: ex.defaultSets,
        targetReps: ex.defaultReps,
        restSeconds: ex.defaultRestSec,
        swappedReason: ex.category === 'cardio' || ex.category === 'hiit' ? 'Added Cardio/HIIT finisher (today)' : 'Added extra exercise (today)',
        progressionTip: null,
      });
    }
  }

  // Select tailored Warm-Up & Cooldown stretch routine matching the day's focus & exercises
  const focusLower = focusLabel.toLowerCase();
  const hasCardioPrimary =
    resolved.length > 0 &&
    resolved.filter((r) => r.exercise.category === 'cardio' || r.exercise.category === 'hiit').length >=
      Math.ceil(resolved.length / 2);
  let routineFocus: RoutineFocus = 'full_body';
  if (hasCardioPrimary || /hiit|cardio|jump rope/.test(focusLower)) {
    routineFocus = 'cardio_hiit';
  } else if (/lower|leg/.test(focusLower)) {
    routineFocus = 'lower';
  } else if (/upper|push|pull/.test(focusLower)) {
    routineFocus = 'upper';
  }
  const focuses = new Set(resolved.map(item=>exerciseFocus(item.exercise)));
  if(!focus && focuses.size===1) routineFocus=exerciseFocus(resolved[0].exercise);
  const { warmUp, cooldown } = pickWarmupAndCooldown(routineFocus,rotation,stretching);

  return {
    dateKey,
    dayIndex,
    dayName: templateDay.dayName,
    focusLabel,
    isRestDay: false,
    hasDateOverride: Boolean(override),
    estimatedMinutes: estimateMinutesForItems(resolved),
    warmUp,
    exercises: resolved,
    cooldown,
  };
}
