import { describe, it, expect } from 'vitest';
import { buildTimedPilot, timedPilotReps } from './timedPilot';
import { recomputeExercisePRMap } from './workoutPlanner';
import { hasAnatomyGuide } from '../data/anatomyGuides';
import type { FormAssessmentResult, WorkoutSetLog } from '../types/domain';

describe('timed pilot', () => {
  it('uses exact no-equipment exercises and a real hold, and respects exclusions', () => {
    const pilot = buildTimedPilot({ excludedExerciseIds: [] });
    expect(pilot.items.map(x=>x.exercise.id)).toEqual(['bodyweight_squat','bodyweight_hinge','pushup','plank_interval']);
    expect(pilot.items.map(x=>x.exercise.formTrackKind)).toEqual(['squat','hinge','pushup',undefined]);
    expect(pilot.items.every(x=>x.workSeconds===40 && x.restSeconds===20 && !x.exercise.requiredToolIds.length && hasAnatomyGuide(x.exercise.id))).toBe(true);
    expect(buildTimedPilot({excludedExerciseIds:['pushup']}).items.some(x=>x.exercise.id==='pushup')).toBe(false);
  });
  it('saves only all-reliable camera counts; zero means unrecorded', () => {
    const assessment: FormAssessmentResult = {status:'assessed',score:85,repsCounted:12,assessedReps:12,unreliableReps:0,praise:'',correction:'',metricsSummary:{avgDepthAngleDeg:90,avgTorsoLeanDeg:15}};
    expect(timedPilotReps(assessment,true)).toBe(12);
    expect(timedPilotReps(assessment,false)).toBe(0);
    expect(timedPilotReps({...assessment,assessedReps:11,unreliableReps:1},true)).toBe(0);
    expect(timedPilotReps(undefined,true)).toBe(0);
  });
  it('does not award strength PRs for duration intervals even with camera reps', () => {
    const timed = {id:'pilot',clientToken:'token',dateKey:'2026-12-18',timestampIso:'2026-12-18T04:00:00Z',exerciseId:'pushup',loadMode:'bw_tiered',enteredWeightKg:0,reps:12,volumeKg:0,estimated1RM:null,trackingMode:'duration'} satisfies WorkoutSetLog;
    expect(recomputeExercisePRMap([timed])).toEqual({});
  });
});
