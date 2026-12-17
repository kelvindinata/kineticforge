import { guidedPrepSeconds } from './guidedPrep';
import { VOICE_CLIPS } from '../data/voiceManifest';
import { describe, expect, it } from 'vitest';
import { createDefaultPlanState, resolveDayPlan } from './planEngine';
import { demoFrame } from './demoPoses';
import { EXERCISES } from '../data/exercises';
import { pickWarmupAndCooldown } from '../data/routines';
import { clips, pose } from './motionRig';
import { getLiveFormCue } from './liveFormCue';

describe('follow-along coverage', () => {
  it('replaces one Thursday without altering the split, adjacent dates or the next Thursday', () => {
    const plan = createDefaultPlanState();
    const dates = ['2026-12-16','2026-12-17','2026-12-18','2026-12-24'];
    const before = dates.map(date => resolveDayPlan(plan,date,[]));
    const updated = { ...plan, dateOverrides: { [dates[1]]: { workoutFocusId: 'full_body' } } };
    const after = dates.map(date => resolveDayPlan(updated,date,[]));
    expect(after[1].focusLabel).toBe('Full Body Strength');
    expect(after[1].exercises.map(x => x.originalId)).toEqual(expect.arrayContaining(['goblet_squat','pushup','db_row']));
    expect(after[1].warmUp[0].id).toBe('wu_fb_jump');
    expect([after[0], after[2], after[3]]).toEqual([before[0], before[2], before[3]]);
    const restOverride = { ...plan, dateOverrides: { [dates[0]]: { workoutFocusId: 'upper' } } };
    expect(resolveDayPlan(restOverride, dates[0], []).isRestDay).toBe(false);
  });

  it('has a finite, changing demo for every built-in exercise and routine rotation', () => {
    const frames = new Set<string>();
    for (const exercise of EXERCISES) {
      const clip = clips.get(exercise.id);
      if (clip) {
        const a = pose(clip, .1), b = pose(clip, .5);
        expect(JSON.stringify(a)).not.toContain('null');
        expect(JSON.stringify(b)).not.toContain('null');
        expect(a).not.toEqual(b);
      } else frames.add(exercise.id);
    }
    for (const focus of ['upper','lower','full_body','cardio_hiit'] as const) {
      for (let i=0;i<12;i++) {
        const plan = pickWarmupAndCooldown(focus,i,true);
        for (const step of [...plan.warmUp, ...plan.cooldown]) {
          frames.add(step.id);
          const clip = VOICE_CLIPS['routine_' + step.id];
          expect(clip?.bytes,step.id).toBeGreaterThan(512);
          expect(guidedPrepSeconds(clip.text,true,clip.bytes)).toBeGreaterThanOrEqual(clip.bytes/6000+3);
        }
      }
    }
    expect(frames.size).toBeGreaterThan(33);
    for (const id of frames) {
      const steps = [0,.13,.27,.49,.62,.78].map(phase=>demoFrame(id,phase));
      expect(steps.every(step => step?.flat().every(Number.isFinite)),id).toBe(true);
      expect(new Set(steps.map(step=>JSON.stringify(step))).size,id).toBeGreaterThan(1);
    }
  });

  it('gives movement-specific tips only from a reliable rep', () => {
    const rep = { minKneeAngleDeg:110, maxTorsoLeanDeg:25, bottomPhaseReliable:true };
    expect(getLiveFormCue('squat',rep)?.id).toBe('squat_depth');
    expect(getLiveFormCue('pushup',rep)?.id).toBe('pushup_line');
    expect(getLiveFormCue('hinge',{...rep,maxTorsoLeanDeg:128})?.id).toBe('hinge_knees');
    expect(getLiveFormCue('press',rep)?.id).toBe('press_balance');
    expect(getLiveFormCue('press',{...rep,bottomPhaseReliable:false})).toBeNull();
  });
});
