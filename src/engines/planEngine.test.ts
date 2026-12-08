import { describe, it, expect } from 'vitest';
import { EXERCISES } from '../data/exercises';
import {
  createDefaultPlanState,
  resolveDayPlan,
  getAllAvailableExercises,
} from './planEngine';
import type { PlanState, WorkoutSetLog } from '../types/domain';

describe('planEngine', () => {
  it('adapts exercises automatically when owned tools change (Full Home -> Bodyweight Only)', () => {
    const fullHome: PlanState = createDefaultPlanState();
    // Monday 2026-12-07 is dayIndex 0 (Lower Body Strength: barbell_squat, rdl, db_lunge, plank_interval)
    const fullPlan = resolveDayPlan(fullHome, '2026-12-07', []);
    expect(fullPlan.exercises.map((e) => e.exercise.id)).toContain('barbell_squat');

    const bwOnly: PlanState = { ...fullHome, ownedToolIds: [] };
    const bwPlan = resolveDayPlan(bwOnly, '2026-12-07', []);
    // None of the resolved exercises may require unowned equipment
    for (const item of bwPlan.exercises) {
      expect(item.exercise.requiredToolIds).toEqual([]);
    }
    expect(bwPlan.exercises.some((e) => e.exercise.movementPattern === 'squat')).toBe(true);
    expect(bwPlan.exercises.some((e) => e.exercise.movementPattern === 'hinge')).toBe(true);
  });

  it('scales progression exercises and target volume by difficulty level (beginner / intermediate / expert)', () => {
    const base = { ...createDefaultPlanState(), selectedSplitId: 'calisthenics_4', ownedToolIds: ['pullup_bar'] };
    const beg = resolveDayPlan({ ...base, difficultyLevel: 'beginner' }, '2026-12-07', []);
    const inter = resolveDayPlan({ ...base, difficultyLevel: 'intermediate' }, '2026-12-07', []);
    const exp = resolveDayPlan({ ...base, difficultyLevel: 'expert' }, '2026-12-07', []);

    expect(beg.exercises[0].exercise.id).toBe('incline_pushup');
    expect(inter.exercises[0].exercise.id).toBe('pushup');
    expect(exp.exercises[0].exercise.id).toBe('archer_pushup');
    expect(exp.exercises[0].targetSets).toBeGreaterThanOrEqual(beg.exercises[0].targetSets);

    // Beginner, Intermediate, and Expert progressions MUST each display a distinct photo
    expect(
      new Set([
        beg.exercises[0].exercise.startPhotoPath,
        inter.exercises[0].exercise.startPhotoPath,
        exp.exercises[0].exercise.startPhotoPath,
      ]).size,
    ).toBe(3);

    // Every built-in exercise across the catalog must have a unique startPhotoPath
    const uniquePhotos = new Set(EXERCISES.map((e) => e.startPhotoPath));
    expect(uniquePhotos.size).toBe(EXERCISES.length);
  });

  it('trims accessory volume to respect sessionMinutesCap (20 min vs 60 min)', () => {
    const plan60 = resolveDayPlan({ ...createDefaultPlanState(), sessionMinutesCap: 60 }, '2026-12-07', []);
    const plan20 = resolveDayPlan({ ...createDefaultPlanState(), sessionMinutesCap: 20 }, '2026-12-07', []);

    const sets60 = plan60.exercises.reduce((s, e) => s + e.targetSets, 0);
    const sets20 = plan20.exercises.reduce((s, e) => s + e.targetSets, 0);
    expect(sets20).toBeLessThan(sets60);
    expect(plan20.estimatedMinutes).toBeLessThanOrEqual(25);
  });

  it('excludes disliked/painful exercises and auto-substitutes compatible alternatives', () => {
    const plan = resolveDayPlan(
      { ...createDefaultPlanState(), excludedExerciseIds: ['barbell_squat'] },
      '2026-12-07',
      [],
    );
    expect(plan.exercises.some((e) => e.exercise.id === 'barbell_squat')).toBe(false);
    expect(plan.exercises.some((e) => e.exercise.id === 'goblet_squat')).toBe(true);
  });

  it('applies YYYY-MM-DD date-only overrides without affecting the following week', () => {
    const state: PlanState = {
      ...createDefaultPlanState(),
      dateOverrides: {
        '2026-12-07': {
          focusLabel: 'Light Recovery Swap',
          replacedExercises: { barbell_squat: 'bodyweight_squat' },
        },
      },
    };

    const dec7 = resolveDayPlan(state, '2026-12-07', []);
    expect(dec7.focusLabel).toBe('Light Recovery Swap');
    expect(dec7.exercises[0].exercise.id).toBe('bodyweight_squat');

    // Next Monday (2026-12-14) automatically reverts to base template
    const dec14 = resolveDayPlan(state, '2026-12-14', []);
    expect(dec14.focusLabel).toBe('Lower Body Strength');
    expect(dec14.exercises[0].exercise.id).toBe('barbell_squat');
  });

  it('supports user-added custom tools and custom exercises, and flags max home weight cap progression tips', () => {
    const state: PlanState = {
      ...createDefaultPlanState(),
      maxHomeWeightKg: 20,
      customTools: [{ id: 'custom_sandbag', name: '25 kg Sandbag', category: 'weighted' }],
      customExercises: [
        {
          id: 'custom_sandbag_carry',
          name: 'Sandbag Bearhug Squat',
          category: 'strength',
          loadMode: 'bb_total',
          movementPattern: 'squat',
          requiredToolIds: ['custom_sandbag'],
          difficulty: 'intermediate',
          cues: ['Hug tight to chest'],
        },
      ],
    };

    const all = getAllAvailableExercises(state);
    expect(all.some((e) => e.id === 'custom_sandbag_carry')).toBe(true);

    const highLog: WorkoutSetLog[] = [
      {
        id: 'l1',
        clientToken: 't1',
        timestampIso: '2026-12-07T01:00:00Z',
        dateKey: '2026-12-07',
        exerciseId: 'barbell_squat',
        loadMode: 'bb_total',
        enteredWeightKg: 20,
        reps: 12,
        volumeKg: 240,
        estimated1RM: 28,
      },
    ];

    const resolved = resolveDayPlan(state, '2026-12-07', highLog);
    const squatItem = resolved.exercises.find((e) => e.exercise.id === 'barbell_squat');
    expect(squatItem?.progressionTip).toMatch(/cap|unilateral|tempo/i);
  });

  it('populates tailored Warm-Up and Cooldown stretches for training days and allows adding Cardio/HIIT finishers per date', () => {
    const state: PlanState = {
      ...createDefaultPlanState(),
      dateOverrides: {
        '2026-12-07': {
          addedExerciseIds: ['ghost_jump_rope', 'mountain_climbers'],
        },
      },
    };

    const monday = resolveDayPlan(state, '2026-12-07', []);
    expect(monday.warmUp.length).toBeGreaterThanOrEqual(4);
    expect(monday.cooldown.length).toBeGreaterThanOrEqual(4);
    expect(monday.exercises.some((e) => e.exercise.id === 'ghost_jump_rope')).toBe(true);
    expect(monday.exercises.some((e) => e.exercise.id === 'mountain_climbers')).toBe(true);

    // Next Monday should NOT carry over today's added cardio finisher
    const nextMonday = resolveDayPlan(state, '2026-12-14', []);
    expect(nextMonday.exercises.some((e) => e.exercise.id === 'ghost_jump_rope')).toBe(false);

    // Rest day (Wednesday 2026-12-09 in Upper/Lower) has empty warmUp/cooldown
    const wednesday = resolveDayPlan(state, '2026-12-09', []);
    expect(wednesday.isRestDay).toBe(true);
    expect(wednesday.warmUp).toEqual([]);
    expect(wednesday.cooldown).toEqual([]);
  });
});
