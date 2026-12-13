import type { ExerciseDefinition } from '../data/exercises';
import { getSplitTemplateById } from '../data/splits';
import type { PlanState, WorkoutSetLog } from '../types/domain';
import type { EquipmentInventory } from '../types/telemetry';
import {
  ALL_REGIONS,
  muscleRegions,
  REGION_LABELS,
  resolveMuscleRoles,
  type Region,
} from './muscleRegions';

export const PRIMARY_WEIGHT = 1.0;
export const SECONDARY_WEIGHT = 0.5;
export const STABILIZER_WEIGHT = 0.25;

export const EXPOSURE_DISCLAIMER =
  'Estimated weighted set exposure based on logged sets — not measured muscle activation, hypertrophy, or recovery.';

export type MuscleAnalyticsScope =
  | 'current_exercise'
  | 'current_workout'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'custom';

export interface MuscleAnalyticsFilter {
  scope: MuscleAnalyticsScope;
  dateKey?: string;
  startDateKey?: string;
  endDateKey?: string;
}

export interface RegionExerciseContribution {
  exerciseId: string;
  exerciseName: string;
  role: 'primary' | 'secondary' | 'stabilizer';
  workingSets: number;
  warmupSets: number;
  cardioSets: number;
  weightedWorkingExposure: number;
}

export interface RegionExposureSummary {
  region: Region;
  label: string;
  workingExposure: number;
  warmupExposure: number;
  cardioExposure: number;
  workingSetCount: number;
  warmupSetCount: number;
  cardioSetCount: number;
  intensityTier: 0 | 1 | 2 | 3 | 4;
  exercises: RegionExerciseContribution[];
  recentLogs: WorkoutSetLog[];
}

export interface NeglectedMuscleRecommendation {
  region: Region;
  label: string;
  workingExposure: number;
  splitExpected: boolean;
  reason: string;
  suggestedExercises: ExerciseDefinition[];
}

export interface MuscleAnalyticsResult {
  regions: Record<Region, RegionExposureSummary>;
  sortedRegions: RegionExposureSummary[];
  maxWorkingExposure: number;
  totalWorkingSets: number;
  totalWarmupSets: number;
  totalCardioSets: number;
  hasLegacyUnknownSetTypes: boolean;
  unmappedExerciseCount: number;
  neglected: NeglectedMuscleRecommendation[];
  disclaimer: string;
}

export interface ComputeMuscleAnalyticsInput {
  logs: WorkoutSetLog[];
  exercises: ExerciseDefinition[];
  plan: PlanState;
  equipmentInventory?: EquipmentInventory | null;
  filter: MuscleAnalyticsFilter;
  nowDateKey?: string;
  currentExerciseId?: string;
  currentSessionId?: string;
  /** Optional explicit list of validated stabilizers per exercise ID (0.25 weight when not already primary/secondary). */
  validatedStabilizersByExercise?: Record<string, Region[]>;
}

function localTodayKey(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateKeyMs(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
}

/**
 * Computes Monday–Sunday calendar week bounds (`YYYY-MM-DD`) around a reference dateKey.
 */
export function getIsoWeekBounds(dateKey: string): { startKey: string; endKey: string } {
  const baseMs = parseDateKeyMs(dateKey);
  const baseDate = new Date(baseMs);
  const utcDay = baseDate.getUTCDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const diffFromMon = utcDay === 0 ? 6 : utcDay - 1;
  const monMs = baseMs - diffFromMon * 86_400_000;
  const sunMs = monMs + 6 * 86_400_000;
  const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { startKey: fmt(monMs), endKey: fmt(sunMs) };
}

export function filterLogsForMuscleScope(
  logs: WorkoutSetLog[],
  filter: MuscleAnalyticsFilter,
  nowDateKey: string,
  currentExerciseId?: string,
  currentSessionId?: string,
): WorkoutSetLog[] {
  const active = logs.filter((l) => !l.deletedAtIso);
  switch (filter.scope) {
    case 'current_exercise':
      return currentExerciseId ? active.filter((l) => l.exerciseId === currentExerciseId) : [];
    case 'current_workout':
      if (currentSessionId) {
        return active.filter((l) => l.sessionId === currentSessionId);
      }
      return active.filter((l) => l.dateKey === (filter.dateKey ?? nowDateKey));
    case 'daily': {
      const target = filter.dateKey ?? nowDateKey;
      return active.filter((l) => l.dateKey === target);
    }
    case 'weekly': {
      const ref = filter.dateKey ?? nowDateKey;
      const { startKey, endKey } = getIsoWeekBounds(ref);
      return active.filter((l) => l.dateKey >= startKey && l.dateKey <= endKey);
    }
    case 'monthly': {
      const monthPrefix = (filter.dateKey ?? nowDateKey).slice(0, 7);
      return active.filter((l) => l.dateKey.startsWith(monthPrefix));
    }
    case 'custom': {
      const start = filter.startDateKey || '0000-01-01';
      const end = filter.endDateKey || '9999-12-31';
      const lo = start <= end ? start : end;
      const hi = start <= end ? end : start;
      return active.filter((l) => l.dateKey >= lo && l.dateKey <= hi);
    }
  }
}

function isConditioningCategory(ex: ExerciseDefinition | undefined): boolean {
  if (!ex) return false;
  return ex.category === 'cardio' || ex.category === 'hiit' || ex.category === 'conditioning';
}

function resolveOwnedToolSet(
  plan: PlanState,
  inventory?: EquipmentInventory | null,
): Set<string> {
  const owned = new Set<string>(plan.ownedToolIds);
  if (!inventory) return owned;

  const toolKeyToPlanTools: Record<string, string[]> = {
    dumbbells: ['adjustable_dumbbells', 'dumbbells'],
    resistance_bands: ['resistance_bands'],
    pullup_bar: ['pullup_bar'],
    exercise_mat: ['exercise_mat', 'yoga_mat'],
    chair_or_bench: ['weight_bench', 'chair', 'chair_or_bench'],
    stairs: ['stairs'],
    kettlebells: ['kettlebell', 'kettlebells'],
    barbells: ['barbell', 'barbells', 'olympic_bar'],
    stability_ball: ['stability_ball'],
    gym_machines: ['gym_machines'],
  };

  for (const item of inventory.items) {
    const mapped = toolKeyToPlanTools[item.key] ?? [];
    for (const id of mapped) {
      if (item.owned) owned.add(id);
      else owned.delete(id);
    }
  }
  return owned;
}

function isExerciseCompatibleWithEquipment(
  ex: ExerciseDefinition,
  ownedTools: Set<string>,
  plan: PlanState,
): boolean {
  if (plan.excludedExerciseIds.includes(ex.id)) return false;
  if (ex.library && !ex.library.verified) return false;
  if (isConditioningCategory(ex)) return false;
  return ex.requiredToolIds.every((req) => ownedTools.has(req));
}

function computeTier(value: number, maxValue: number): 0 | 1 | 2 | 3 | 4 {
  if (value <= 0 || maxValue <= 0) return 0;
  const ratio = value / maxValue;
  if (ratio >= 0.8) return 4;
  if (ratio >= 0.5) return 3;
  if (ratio >= 0.25) return 2;
  return 1;
}

function roundExposure(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeNeglectedMuscles(input: {
  regions: Record<Region, RegionExposureSummary>;
  exercises: ExerciseDefinition[];
  plan: PlanState;
  equipmentInventory?: EquipmentInventory | null;
  totalWorkingSets: number;
  validatedStabilizersByExercise?: Record<string, Region[]>;
}): NeglectedMuscleRecommendation[] {
  const { regions, exercises, plan, equipmentInventory, totalWorkingSets } = input;
  if (totalWorkingSets === 0) return [];

  const ownedTools = resolveOwnedToolSet(plan, equipmentInventory);
  const exerciseMap = new Map(exercises.map((e) => [e.id, e]));

  // Identify muscles prioritized by the user's current active split
  const split = getSplitTemplateById(plan.selectedSplitId);
  const splitExpectedRegions = new Set<Region>();
  for (const day of split.days) {
    if (day.isRestDay) continue;
    for (const exId of day.exerciseIds) {
      const ex = exerciseMap.get(exId);
      if (!ex) continue;
      const resolved = resolveMuscleRoles(ex, input.validatedStabilizersByExercise?.[ex.id] ?? []);
      for (const r of resolved.primary) splitExpectedRegions.add(r);
    }
  }

  const activeExposures = ALL_REGIONS.map((r) => regions[r].workingExposure)
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const medianActive =
    activeExposures.length > 0 ? activeExposures[Math.floor(activeExposures.length / 2)] : 0;
  const lowThreshold = medianActive * 0.35;

  const compatibleExercises = exercises.filter((ex) =>
    isExerciseCompatibleWithEquipment(ex, ownedTools, plan),
  );

  // Curated exercises prioritized cleanly before large imported catalog fallback
  compatibleExercises.sort((a, b) => {
    const aLib = a.library ? 1 : 0;
    const bLib = b.library ? 1 : 0;
    return aLib - bLib;
  });

  const candidateRegions = ALL_REGIONS.filter((region) => {
    const summary = regions[region];
    if (summary.workingExposure === 0) {
      return splitExpectedRegions.has(region) || ALL_REGIONS.includes(region);
    }
    return summary.workingExposure < lowThreshold;
  });

  candidateRegions.sort((a, b) => {
    const aSplit = splitExpectedRegions.has(a) ? 0 : 1;
    const bSplit = splitExpectedRegions.has(b) ? 0 : 1;
    if (aSplit !== bSplit) return aSplit - bSplit;
    return regions[a].workingExposure - regions[b].workingExposure;
  });

  const results: NeglectedMuscleRecommendation[] = [];
  for (const region of candidateRegions) {
    const matching = compatibleExercises.filter((ex) => muscleRegions(ex).primary.includes(region));
    if (matching.length === 0) continue;

    const exp = regions[region].workingExposure;
    const splitExpected = splitExpectedRegions.has(region);
    results.push({
      region,
      label: REGION_LABELS[region],
      workingExposure: exp,
      splitExpected,
      reason:
        exp === 0
          ? splitExpected
            ? 'Included in your active split, with 0 working sets logged in this period.'
            : '0 working strength sets logged in this period.'
          : `Low relative working exposure (${exp} vs ${medianActive} median across trained muscles).`,
      suggestedExercises: matching.slice(0, 2),
    });

    if (results.length >= 4) break;
  }

  return results;
}

export function computeMuscleAnalytics(
  input: ComputeMuscleAnalyticsInput,
): MuscleAnalyticsResult {
  const nowKey = input.nowDateKey ?? localTodayKey();
  const scopedLogs = filterLogsForMuscleScope(
    input.logs,
    input.filter,
    nowKey,
    input.currentExerciseId,
    input.currentSessionId,
  );

  const exerciseMap = new Map(input.exercises.map((e) => [e.id, e]));
  const unmappedExerciseIds = new Set<string>();

  const accMap = new Map<
    Region,
    {
      workingExposure: number;
      warmupExposure: number;
      cardioExposure: number;
      workingSetCount: number;
      warmupSetCount: number;
      cardioSetCount: number;
      byExercise: Map<string, RegionExerciseContribution>;
      recentLogs: WorkoutSetLog[];
    }
  >();

  for (const region of ALL_REGIONS) {
    accMap.set(region, {
      workingExposure: 0,
      warmupExposure: 0,
      cardioExposure: 0,
      workingSetCount: 0,
      warmupSetCount: 0,
      cardioSetCount: 0,
      byExercise: new Map(),
      recentLogs: [],
    });
  }

  let totalWorkingSets = 0;
  let totalWarmupSets = 0;
  let totalCardioSets = 0;
  let hasLegacyUnknownSetTypes = false;

  const sortedLogs = [...scopedLogs].sort((a, b) =>
    b.timestampIso.localeCompare(a.timestampIso),
  );

  for (const log of sortedLogs) {
    if (log.setType === undefined) {
      hasLegacyUnknownSetTypes = true;
    }

    const ex = exerciseMap.get(log.exerciseId);
    const resolved = ex
      ? resolveMuscleRoles(ex, input.validatedStabilizersByExercise?.[ex.id] ?? [])
      : null;

    if (!resolved || (resolved.primary.length === 0 && resolved.secondary.length === 0 && !resolved.cardio)) {
      unmappedExerciseIds.add(log.exerciseId);
    }

    const isWarmup = log.setType === 'warmup';
    const isCardio = !isWarmup && (isConditioningCategory(ex) || resolved?.cardio === true);

    if (isWarmup) totalWarmupSets += 1;
    else if (isCardio) totalCardioSets += 1;
    else totalWorkingSets += 1;

    if (!resolved) continue;

    // Deduplicate across all three roles per set: highest precedence wins
    const assignedRoles = new Map<Region, { role: 'primary' | 'secondary' | 'stabilizer'; weight: number }>();
    for (const r of resolved.primary) {
      assignedRoles.set(r, { role: 'primary', weight: PRIMARY_WEIGHT });
    }
    for (const r of resolved.secondary) {
      if (!assignedRoles.has(r)) {
        assignedRoles.set(r, { role: 'secondary', weight: SECONDARY_WEIGHT });
      }
    }
    for (const r of resolved.stabilizers) {
      if (!assignedRoles.has(r)) {
        assignedRoles.set(r, { role: 'stabilizer', weight: STABILIZER_WEIGHT });
      }
    }

    for (const [region, { role, weight }] of assignedRoles.entries()) {
      const bucket = accMap.get(region)!;
      if (isWarmup) {
        bucket.warmupExposure += weight;
        bucket.warmupSetCount += 1;
      } else if (isCardio) {
        bucket.cardioExposure += weight;
        bucket.cardioSetCount += 1;
      } else {
        bucket.workingExposure += weight;
        bucket.workingSetCount += 1;
      }

      bucket.recentLogs.push(log);

      const exKey = `${log.exerciseId}:${role}`;
      const existing = bucket.byExercise.get(exKey) ?? {
        exerciseId: log.exerciseId,
        exerciseName: ex?.name ?? log.exerciseId,
        role,
        workingSets: 0,
        warmupSets: 0,
        cardioSets: 0,
        weightedWorkingExposure: 0,
      };
      if (isWarmup) existing.warmupSets += 1;
      else if (isCardio) existing.cardioSets += 1;
      else {
        existing.workingSets += 1;
        existing.weightedWorkingExposure = roundExposure(
          existing.weightedWorkingExposure + weight,
        );
      }
      bucket.byExercise.set(exKey, existing);
    }
  }

  let maxWorkingExposure = 0;
  for (const acc of accMap.values()) {
    const val = roundExposure(acc.workingExposure);
    if (val > maxWorkingExposure) maxWorkingExposure = val;
  }

  const regions = {} as Record<Region, RegionExposureSummary>;
  for (const region of ALL_REGIONS) {
    const acc = accMap.get(region)!;
    const workingExposure = roundExposure(acc.workingExposure);
    regions[region] = {
      region,
      label: REGION_LABELS[region],
      workingExposure,
      warmupExposure: roundExposure(acc.warmupExposure),
      cardioExposure: roundExposure(acc.cardioExposure),
      workingSetCount: acc.workingSetCount,
      warmupSetCount: acc.warmupSetCount,
      cardioSetCount: acc.cardioSetCount,
      intensityTier: computeTier(workingExposure, maxWorkingExposure),
      exercises: Array.from(acc.byExercise.values()).sort(
        (a, b) => b.weightedWorkingExposure - a.weightedWorkingExposure,
      ),
      recentLogs: acc.recentLogs,
    };
  }

  const sortedRegions = ALL_REGIONS.map((r) => regions[r]).sort(
    (a, b) => b.workingExposure - a.workingExposure || a.label.localeCompare(b.label),
  );

  const neglected = computeNeglectedMuscles({
    regions,
    exercises: input.exercises,
    plan: input.plan,
    equipmentInventory: input.equipmentInventory,
    totalWorkingSets,
    validatedStabilizersByExercise: input.validatedStabilizersByExercise,
  });

  return {
    regions,
    sortedRegions,
    maxWorkingExposure,
    totalWorkingSets,
    totalWarmupSets,
    totalCardioSets,
    hasLegacyUnknownSetTypes,
    unmappedExerciseCount: unmappedExerciseIds.size,
    neglected,
    disclaimer: EXPOSURE_DISCLAIMER,
  };
}
