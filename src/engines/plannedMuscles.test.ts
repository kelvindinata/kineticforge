import { describe, it, expect } from 'vitest';
import { getExerciseById } from '../data/exercises';
import { createDefaultPlanState, resolveDayPlan } from './planEngine';
import { summarizePlannedMuscles } from './plannedMuscles';

const item = (id: string, targetSets: number) => ({ exercise: getExerciseById(id)!, targetSets });

describe('planned muscle targets', () => {
  it('counts primary and supporting roles separately without double-counting total compound sets', () => {
    const out = summarizePlannedMuscles([item('bodyweight_squat',3), item('db_rdl',2), item('pushup',4)]);
    expect(out.strengthSets).toBe(9);
    expect(out.conditioningRounds).toBe(0);
    const region = (name: string) => out.regions.find(r => r.region === name);
    expect(region('glutes')).toMatchObject({primarySets:5,supportingSets:0});
    expect(region('hamstrings')).toMatchObject({primarySets:2,supportingSets:3});
    expect(region('chest')).toMatchObject({primarySets:4});
    expect(region('triceps')).toMatchObject({primarySets:0,supportingSets:4});
  });
  it('separates cardio rounds and does not invent anatomy for custom exercises', () => {
    const unknown = { ...getExerciseById('pushup')!, id:'custom', name:'Custom unknown movement' };
    const out = summarizePlannedMuscles([item('ghost_jump_rope',3),{exercise:unknown,targetSets:2}]);
    expect(out.conditioningRounds).toBe(3);
    const plank=summarizePlannedMuscles([item('plank_interval',3)]);
    expect(plank.regions.find(r=>r.region==='abs')).toMatchObject({primarySets:3});
    expect(plank.conditioningRounds).toBe(0);
    expect(out.strengthSets).toBe(2);
    expect(out.regions).toEqual([expect.objectContaining({region:'calves',primarySets:0,supportingSets:0,conditioningRounds:3})]);
    expect(out.unmapped).toEqual(['Custom unknown movement']);
    expect(summarizePlannedMuscles([])).toEqual({regions:[],strengthSets:0,conditioningRounds:0,unmapped:[]});
  });
  it('reflects the actual date override, substituted movements, and time cap', () => {
    const plan = createDefaultPlanState();
    const thu='2026-12-17';
    const lower=summarizePlannedMuscles(resolveDayPlan(plan,thu,[]).exercises);
    expect(lower.regions.find(r=>r.region==='chest')?.primarySets ?? 0).toBe(0);
    const override={...plan,dateOverrides:{[thu]:{workoutFocusId:'full_body'}}};
    const changed=resolveDayPlan(override,thu,[]);
    const full=summarizePlannedMuscles(changed.exercises);
    expect(full.regions.find(r=>r.region==='chest')?.primarySets).toBeGreaterThan(0);
    expect(full.strengthSets).toBe(changed.exercises.reduce((n,ex)=>n+ex.targetSets,0));
    const shorter=resolveDayPlan({...override,sessionMinutesCap:20},thu,[]);
    expect(summarizePlannedMuscles(shorter.exercises).strengthSets).toBeLessThanOrEqual(full.strengthSets);
    expect(summarizePlannedMuscles(resolveDayPlan(override,'2026-12-24',[]).exercises)).toEqual(lower);
  });
});
