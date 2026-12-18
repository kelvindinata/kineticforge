import type { ResolvedPlanExercise } from './planEngine';
import { ALL_REGIONS, REGION_LABELS, resolveMuscleRoles, type Region } from './muscleRegions';

export interface PlannedRegion {
  region: Region;
  label: string;
  primarySets: number;
  supportingSets: number;
  conditioningRounds: number;
}
export interface PlannedMuscleSummary {
  regions: PlannedRegion[];
  strengthSets: number;
  conditioningRounds: number;
  unmapped: string[];
}

/** Read the resolved queue, not the weekly template or completed workout logs.
 * Set counts are planned exposure; a compound set can appear in multiple groups.
 */
export function summarizePlannedMuscles(items: readonly Pick<ResolvedPlanExercise, 'exercise' | 'targetSets'>[]): PlannedMuscleSummary {
  const tally = Object.fromEntries(ALL_REGIONS.map(region => [region, {
    region, label: REGION_LABELS[region], primarySets: 0, supportingSets: 0, conditioningRounds: 0,
  }])) as Record<Region, PlannedRegion>;
  const unknown = new Set<string>();
  let strengthSets = 0, conditioningRounds = 0;
  for (const { exercise, targetSets } of items) {
    const sets = Number.isFinite(targetSets) ? Math.max(0, Math.trunc(targetSets)) : 0;
    if (sets === 0) continue;
    const { primary, secondary, cardio, unmapped } = resolveMuscleRoles(exercise);
    // Timed core holds (e.g. plank) still have primary muscle targets.
    const conditioning = cardio || exercise.category === 'cardio' || exercise.category === 'hiit' ||
      (exercise.category === 'conditioning' && primary.length === 0);
    if (conditioning) {
      conditioningRounds += sets;
      for (const region of new Set([...primary, ...secondary])) tally[region].conditioningRounds += sets;
    } else {
      strengthSets += sets;
      for (const region of primary) tally[region].primarySets += sets;
      for (const region of secondary) tally[region].supportingSets += sets;
    }
    // Imported/custom movements may have partial or missing anatomical metadata.
    if ((!primary.length && !secondary.length && !cardio) || unmapped.length) unknown.add(exercise.name);
  }
  const regions = Object.values(tally)
    .filter(r => r.primarySets || r.supportingSets || r.conditioningRounds)
    .sort((a, b) => b.primarySets - a.primarySets || b.supportingSets - a.supportingSets ||
      b.conditioningRounds - a.conditioningRounds || a.label.localeCompare(b.label));
  return { regions, strengthSets, conditioningRounds, unmapped: [...unknown] };
}
