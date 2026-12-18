import { EXERCISES } from '../data/exercises';
import { pickWarmupAndCooldown } from '../data/routines';
import type { FormAssessmentResult, PlanState } from '../types/domain';
import type { ResolvedPlanExercise } from './planEngine';

// A small low-impact, no-equipment pilot; uses exact existing guide/tracker IDs.
// Do not infer rep-counting support from a movement's similarity.
export const PILOT_IDS = ['bodyweight_squat', 'bodyweight_hinge', 'pushup', 'plank_interval'] as const;
export const PILOT_WORK_SECONDS = 40;
export const PILOT_REST_SECONDS = 20;

export function buildTimedPilot(plan: Pick<PlanState, 'excludedExerciseIds'>) {
  const items: ResolvedPlanExercise[] = PILOT_IDS.filter(id => !plan.excludedExerciseIds.includes(id)).map(id => {
    const exercise = EXERCISES.find(ex => ex.id === id)!;
    return { originalId: id, exercise, targetSets: 1, targetReps: 0,
      workSeconds: PILOT_WORK_SECONDS, restSeconds: PILOT_REST_SECONDS, swappedReason: null, progressionTip: null };
  });
  const lower = pickWarmupAndCooldown('lower');
  const upper = pickWarmupAndCooldown('upper');
  return { items, warmUp: [lower.warmUp[0], upper.warmUp[0]], cooldown: [lower.cooldown[0], upper.cooldown[0]] };
}

// A zero value on a duration-only log means reps were not recorded, not zero actual reps.
// Only use counts from an entirely reliable completed sequence and sufficient set coverage.
export function timedPilotReps(assessment: FormAssessmentResult | undefined, allCompletedReliable: boolean): number {
  return assessment?.status === 'assessed' && allCompletedReliable && assessment.repsCounted > 0 &&
    assessment.unreliableReps === 0 && assessment.assessedReps === assessment.repsCounted
    ? assessment.repsCounted : 0;
}
