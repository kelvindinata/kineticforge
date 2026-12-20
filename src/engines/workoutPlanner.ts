import type { ExerciseDefinition } from '../data/exercises';
import type { BodyweightTier, LoadMode, WorkoutSetLog } from '../types/domain';

export interface TierPRRecord {
  setId: string;
  enteredWeightKg: number;
  reps: number;
  volumeKg: number;
}

export interface ExercisePRSummary {
  prSetIds: Set<string>;
  bestVolumeSetId: string | null;
  bestVolumeKg: number;
  best1RMSetId: string | null;
  best1RMKg: number | null;
  bwTierPRs?: Partial<Record<BodyweightTier, TierPRRecord>>;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function parseDecimalWeight(
  raw: string,
  loadMode: LoadMode,
): { ok: true; valueKg: number } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return { ok: true, valueKg: 0 };
  }
  // Support Indonesian comma decimal (e.g., "12,50") and standard dot ("12.50")
  const normalized = trimmed.replace(',', '.');
  if (!/^[+-]?\d+(\.\d+)?$/.test(normalized)) {
    return { ok: false, error: 'Enter a valid numeric weight (e.g. 12.50).' };
  }
  const value = Number(normalized);
  if (!Number.isFinite(value)) {
    return { ok: false, error: 'Weight must be a finite number.' };
  }
  if (value < 0 && loadMode !== 'bw_tiered') {
    return { ok: false, error: 'Negative assistance weight is only allowed for bodyweight/calisthenics exercises.' };
  }
  if (Math.abs(value) > 500) {
    return { ok: false, error: 'Weight exceeds supported range (500 kg).' };
  }
  const rounded = round2(value);
  return { ok: true, valueKg: Object.is(rounded, -0) ? 0 : rounded };
}

export function classifyBodyweightTier(weightKg: number): BodyweightTier {
  if (weightKg < 0) return 'assisted';
  if (weightKg > 0) return 'weighted';
  return 'strict_bw';
}

export function formatWeightKg(weightKg: number, loadMode: LoadMode): string {
  const fixed = Math.abs(weightKg).toFixed(2);
  if (loadMode === 'db_per_hand') {
    return `${weightKg.toFixed(2)} kg / hand`;
  }
  if (loadMode === 'bw_tiered') {
    if (weightKg === 0) return 'BW (0.00 kg)';
    if (weightKg < 0) return `-${fixed} kg assisted`;
    return `+${fixed} kg weighted`;
  }
  return `${weightKg.toFixed(2)} kg total`;
}

export function computeSetMetrics(
  exercise: ExerciseDefinition,
  enteredWeightKg: number,
  reps: number,
): { volumeKg: number; estimated1RM: number | null; bwTier?: BodyweightTier } {
  const safeReps = Math.max(0, Math.round(reps));
  const w = round2(enteredWeightKg);

  if (exercise.loadMode === 'bw_tiered') {
    const bwTier = classifyBodyweightTier(w);
    const volumeKg = bwTier === 'weighted' ? round2(w * safeReps) : 0;
    return { volumeKg, estimated1RM: null, bwTier };
  }

  const effectiveLoad =
    exercise.loadMode === 'db_per_hand' && exercise.bilateralDumbbell ? round2(w * 2) : w;
  const volumeKg = round2(effectiveLoad * safeReps);
  const estimated1RM =
    effectiveLoad > 0 && safeReps > 0
      ? safeReps === 1
        ? effectiveLoad
        : round2(effectiveLoad * (1 + safeReps / 30))
      : null;

  return { volumeKg, estimated1RM };
}

function isBetterAssisted(candidate: WorkoutSetLog, current: TierPRRecord): boolean {
  // Less assistance (closer to 0, i.e., higher negative number like -10 > -15) wins; ties broken by higher reps
  if (candidate.enteredWeightKg > current.enteredWeightKg) return true;
  if (candidate.enteredWeightKg === current.enteredWeightKg && candidate.reps > current.reps) return true;
  return false;
}

function isBetterStrictBW(candidate: WorkoutSetLog, current: TierPRRecord): boolean {
  return candidate.reps > current.reps;
}

function isBetterWeightedBW(candidate: WorkoutSetLog, current: TierPRRecord): boolean {
  if (candidate.volumeKg > current.volumeKg) return true;
  if (candidate.volumeKg === current.volumeKg && candidate.enteredWeightKg > current.enteredWeightKg) return true;
  return false;
}

export function recomputeExercisePRMap(logs: WorkoutSetLog[]): Record<string, ExercisePRSummary> {
  const map: Record<string, ExercisePRSummary> = {};

  for (const log of logs) {
    if (log.trackingMode === 'duration' || log.repConfidence === 'unconfirmed' || log.reps <= 0) continue;
    if (!map[log.exerciseId]) {
      map[log.exerciseId] = {
        prSetIds: new Set<string>(),
        bestVolumeSetId: null,
        bestVolumeKg: -1,
        best1RMSetId: null,
        best1RMKg: null,
        bwTierPRs: log.loadMode === 'bw_tiered' ? {} : undefined,
      };
    }
    const summary = map[log.exerciseId];

    if (log.loadMode === 'bw_tiered') {
      if (!summary.bwTierPRs) summary.bwTierPRs = {};
      const tier = log.bwTier ?? classifyBodyweightTier(log.enteredWeightKg);
      const existing = summary.bwTierPRs[tier];
      const qualifies =
        !existing ||
        (tier === 'assisted' && isBetterAssisted(log, existing)) ||
        (tier === 'strict_bw' && isBetterStrictBW(log, existing)) ||
        (tier === 'weighted' && isBetterWeightedBW(log, existing));
      if (qualifies) {
        summary.bwTierPRs[tier] = {
          setId: log.id,
          enteredWeightKg: log.enteredWeightKg,
          reps: log.reps,
          volumeKg: log.volumeKg,
        };
      }
    } else {
      if (log.volumeKg > summary.bestVolumeKg) {
        summary.bestVolumeKg = log.volumeKg;
        summary.bestVolumeSetId = log.id;
      }
      if (
        log.estimated1RM !== null &&
        (summary.best1RMKg === null || log.estimated1RM > summary.best1RMKg)
      ) {
        summary.best1RMKg = log.estimated1RM;
        summary.best1RMSetId = log.id;
      }
    }
  }

  for (const summary of Object.values(map)) {
    summary.prSetIds.clear();
    if (summary.bestVolumeSetId) summary.prSetIds.add(summary.bestVolumeSetId);
    if (summary.best1RMSetId) summary.prSetIds.add(summary.best1RMSetId);
    if (summary.bwTierPRs) {
      for (const tierRec of Object.values(summary.bwTierPRs)) {
        if (tierRec) summary.prSetIds.add(tierRec.setId);
      }
    }
  }

  return map;
}

export function commitSetLog(
  logs: WorkoutSetLog[],
  candidate: WorkoutSetLog,
): { nextLogs: WorkoutSetLog[]; duplicateIgnored: boolean; isNewPR: boolean; prReason: string | null } {
  if (logs.some((l) => l.clientToken === candidate.clientToken)) {
    return { nextLogs: logs, duplicateIgnored: true, isNewPR: false, prReason: null };
  }

  const prevPRs = recomputeExercisePRMap(logs)[candidate.exerciseId];
  const nextLogs = [...logs, candidate];
  const nextPRs = recomputeExercisePRMap(nextLogs)[candidate.exerciseId];

  const isNewPR = nextPRs?.prSetIds.has(candidate.id) ?? false;
  let prReason: string | null = null;
  if (isNewPR) {
    if (candidate.loadMode === 'bw_tiered') {
      const tier = candidate.bwTier ?? classifyBodyweightTier(candidate.enteredWeightKg);
      prReason =
        tier === 'assisted'
          ? 'New Assisted PR'
          : tier === 'strict_bw'
            ? 'New Strict BW Rep PR'
            : 'New Weighted BW PR';
    } else if (!prevPRs) {
      prReason = 'First Baseline PR';
    } else if (nextPRs.best1RMSetId === candidate.id && nextPRs.bestVolumeSetId === candidate.id) {
      prReason = 'New Volume & Est. 1RM PR';
    } else if (nextPRs.best1RMSetId === candidate.id) {
      prReason = 'New Est. 1RM PR';
    } else {
      prReason = 'New Set Volume PR';
    }
  }

  return { nextLogs, duplicateIgnored: false, isNewPR, prReason };
}

export function updateSetLog(
  logs: WorkoutSetLog[],
  setId: string,
  patch: { enteredWeightKg: number; reps: number },
  exercise: ExerciseDefinition,
): WorkoutSetLog[] {
  return logs.map((item) => {
    if (item.id !== setId) return item;
    const timed = item.trackingMode === 'duration';
    const metrics = timed ? { volumeKg: 0, estimated1RM: null, bwTier: undefined } : computeSetMetrics(exercise, patch.enteredWeightKg, patch.reps);
    return {
      ...item,
      enteredWeightKg: round2(patch.enteredWeightKg),
      reps: Math.max(timed ? 0 : 1, Math.round(patch.reps)),
      volumeKg: metrics.volumeKg,
      estimated1RM: metrics.estimated1RM,
      bwTier: metrics.bwTier,
    };
  });
}

export function deleteSetLog(logs: WorkoutSetLog[], setId: string): WorkoutSetLog[] {
  return logs.filter((item) => item.id !== setId);
}

export function addSavedWeight(saved: number[], weightKg: number): number[] {
  const normalized = round2(weightKg);
  if (saved.some((w) => round2(w) === normalized)) {
    return [...saved].sort((a, b) => a - b);
  }
  return [...saved, normalized].sort((a, b) => a - b);
}

export function removeSavedWeight(saved: number[], weightKg: number): number[] {
  const target = round2(weightKg);
  return saved.filter((w) => round2(w) !== target);
}
