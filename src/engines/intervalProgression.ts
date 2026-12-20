import { getCircuitMoveMeta } from '../data/circuitPool';
import type { ExerciseDefinition } from '../data/exercises';
import type { WorkoutSetLog } from '../types/domain';
import { round2 } from './workoutPlanner';

export interface IntervalTarget {
  exerciseId: string;
  workSec: number;
  targetReps: number | null;
  targetWeightKg: number | null;
  lastBestReps: number | null;
  lastWeightKg: number | null;
  action: 'baseline' | 'beat_reps' | 'bump_weight' | 'hold_duration';
  headline: string;
  reason: string;
}

export interface WorkoutProgressionBump {
  exerciseId: string;
  exerciseName: string;
  workSec: number;
  achievedReps: number;
  achievedWeightKg: number;
  nextTarget: IntervalTarget;
}

function isHoldExercise(exercise: ExerciseDefinition): boolean {
  return exercise.id === 'plank_interval' || getCircuitMoveMeta(exercise.id)?.trackingMode === 'hold';
}

export function computeIntervalTarget(
  exercise: ExerciseDefinition,
  workSec: number,
  logs: WorkoutSetLog[],
  weightStepKg = 2,
): IntervalTarget {
  if (isHoldExercise(exercise)) {
    return {
      exerciseId: exercise.id,
      workSec,
      targetReps: null,
      targetWeightKg: 0,
      lastBestReps: null,
      lastWeightKg: 0,
      action: 'hold_duration',
      headline: `Hold full ${workSec}s`,
      reason: 'Static hold — focus on steady breathing and clean alignment.',
    };
  }

  const qualifying = logs.filter(
    (l) =>
      l.exerciseId === exercise.id &&
      l.setType !== 'warmup' &&
      l.targetDurationSec === workSec &&
      l.reps > 0 &&
      l.repConfidence !== 'unconfirmed',
  );

  if (qualifying.length === 0) {
    return {
      exerciseId: exercise.id,
      workSec,
      targetReps: null,
      targetWeightKg: null,
      lastBestReps: null,
      lastWeightKg: null,
      action: 'baseline',
      headline: `Set your ${workSec}s baseline`,
      reason: 'No confirmed logs for this interval length yet.',
    };
  }

  const isExternal = exercise.loadMode === 'db_per_hand' || exercise.loadMode === 'bb_total';

  if (!isExternal) {
    const bestReps = Math.max(...qualifying.map((l) => l.reps));
    return {
      exerciseId: exercise.id,
      workSec,
      targetReps: bestReps + 1,
      targetWeightKg: 0,
      lastBestReps: bestReps,
      lastWeightKg: 0,
      action: 'beat_reps',
      headline: `Aim for ${bestReps + 1} reps (+1)`,
      reason: `Best confirmed in ${workSec}s: ${bestReps} reps.`,
    };
  }

  // External load: find latest date, then highest weight used on that date.
  const latestDateKey = qualifying.reduce(
    (max, l) => (l.dateKey > max ? l.dateKey : max),
    qualifying[0].dateKey,
  );
  const latestWeightKg = Math.max(
    ...qualifying.filter((l) => l.dateKey === latestDateKey).map((l) => l.enteredWeightKg),
  );
  const atWeight = qualifying.filter((l) => Math.abs(l.enteredWeightKg - latestWeightKg) < 0.01);
  const bestRepsAtWeight = Math.max(...atWeight.map((l) => l.reps));
  const ceiling = Math.max(12, Math.round(workSec * 0.4));

  const ceilingDates = new Set(atWeight.filter((l) => l.reps >= ceiling).map((l) => l.dateKey));
  const shouldBump = ceilingDates.size >= 2 || bestRepsAtWeight >= ceiling + 2;

  if (shouldBump) {
    const nextWeightKg = round2(latestWeightKg + weightStepKg);
    const resetReps = Math.max(10, ceiling - 4);
    const unit = exercise.loadMode === 'db_per_hand' ? 'kg/hand' : 'kg';
    return {
      exerciseId: exercise.id,
      workSec,
      targetReps: resetReps,
      targetWeightKg: nextWeightKg,
      lastBestReps: bestRepsAtWeight,
      lastWeightKg: latestWeightKg,
      action: 'bump_weight',
      headline: `Try ${nextWeightKg} ${unit} (${resetReps} reps)`,
      reason:
        ceilingDates.size >= 2
          ? `Hit ${ceiling}+ reps at ${latestWeightKg} ${unit} across ${ceilingDates.size} sessions.`
          : `Beat the ${ceiling}-rep ceiling decisively (${bestRepsAtWeight} reps).`,
    };
  }

  const unit = exercise.loadMode === 'db_per_hand' ? 'kg/hand' : 'kg';
  return {
    exerciseId: exercise.id,
    workSec,
    targetReps: bestRepsAtWeight + 1,
    targetWeightKg: latestWeightKg,
    lastBestReps: bestRepsAtWeight,
    lastWeightKg: latestWeightKg,
    action: 'beat_reps',
    headline: `Beat ${bestRepsAtWeight} reps @ ${latestWeightKg} ${unit}`,
    reason: `Hit ${ceiling} reps twice to unlock ${round2(latestWeightKg + weightStepKg)} ${unit}.`,
  };
}

export function computeWorkoutProgressionUpdates(
  sessionLogs: WorkoutSetLog[],
  allLogs: WorkoutSetLog[],
  exercises: ExerciseDefinition[],
  weightStepKg = 2,
): WorkoutProgressionBump[] {
  const exById = new Map(exercises.map((e) => [e.id, e]));
  const bestByKey = new Map<string, WorkoutSetLog>();

  for (const log of sessionLogs) {
    if (log.setType === 'warmup' || !log.targetDurationSec || log.reps <= 0 || log.repConfidence === 'unconfirmed') {
      continue;
    }
    const ex = exById.get(log.exerciseId);
    if (!ex || isHoldExercise(ex)) continue;

    const key = `${log.exerciseId}::${log.targetDurationSec}`;
    const existing = bestByKey.get(key);
    if (
      !existing ||
      log.enteredWeightKg > existing.enteredWeightKg ||
      (log.enteredWeightKg === existing.enteredWeightKg && log.reps > existing.reps)
    ) {
      bestByKey.set(key, log);
    }
  }

  const updates: WorkoutProgressionBump[] = [];
  for (const log of bestByKey.values()) {
    const ex = exById.get(log.exerciseId);
    if (!ex || !log.targetDurationSec) continue;
    const nextTarget = computeIntervalTarget(ex, log.targetDurationSec, allLogs, weightStepKg);
    updates.push({
      exerciseId: ex.id,
      exerciseName: ex.name,
      workSec: log.targetDurationSec,
      achievedReps: log.reps,
      achievedWeightKg: log.enteredWeightKg,
      nextTarget,
    });
  }
  return updates;
}
