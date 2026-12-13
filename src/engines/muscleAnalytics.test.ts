import { describe, expect, it } from 'vitest';
import { computeMuscleAnalytics } from './muscleAnalytics';
import { ALL_REGIONS, muscleRegions } from './muscleRegions';
import { EXERCISES, type ExerciseDefinition } from '../data/exercises';
import { createDefaultPlanState } from './planEngine';
import type { WorkoutSetLog } from '../types/domain';
import type { EquipmentInventory } from '../types/telemetry';

function makeLog(overrides: Partial<WorkoutSetLog> = {}): WorkoutSetLog {
  return {
    id: 'set_1',
    clientToken: 'tok_1',
    timestampIso: '2026-12-10T09:00:00.000Z',
    dateKey: '2026-12-10',
    exerciseId: 'goblet_squat',
    loadMode: 'db_per_hand',
    enteredWeightKg: 16,
    reps: 10,
    volumeKg: 320,
    estimated1RM: 21.33,
    setType: 'working',
    ...overrides,
  };
}

describe('muscleAnalytics (M2.8)', () => {
  it('exposes all 18 canonical regions and validated stabilizers without double-counting overlapping roles', () => {
    expect(ALL_REGIONS).toHaveLength(18);
    // Goblet squat: primary = quads, glutes; secondary = hamstrings, abs
    const goblet = EXERCISES.find((e) => e.id === 'goblet_squat')!;
    const roles = muscleRegions(goblet);
    expect(roles.primary).toEqual(['quads', 'glutes']);
    expect(roles.secondary).toEqual(['hamstrings', 'abs']);
    expect(Array.isArray(roles.stabilizers)).toBe(true);

    // Pushup validates primary chest + secondary triceps/shoulders/abs
    const logs: WorkoutSetLog[] = [
      makeLog({ id: 's1', clientToken: 't1', exerciseId: 'goblet_squat' }),
    ];

    const customExercises: ExerciseDefinition[] = [
      ...EXERCISES,
      {
        id: 'ext_overlap',
        name: 'Overlap Barbell Row',
        nameId: 'Overlap Barbell Row',
        category: 'strength',
        loadMode: 'bb_total',
        movementPattern: 'row',
        difficulty: null,
        requiredToolIds: ['barbell'],
        progressionFamily: 'row',
        swapFallbackIds: [],
        cameraAngleHint: 'Side View 90°',
        formScoringEnabled: false,
        startPhotoPath: '',
        startPhotoCaption: '',
        cues: [],
        spokenInstructions: { 'en-US': '', 'id-ID': '' },
        defaultSets: 3,
        defaultReps: 10,
        defaultRestSec: 60,
        library: {
          id: 'ext_overlap',
          name: 'Overlap Barbell Row',
          category: 'strength',
          body_part: 'back',
          equipment: 'barbell',
          target: 'lats',
          // lats also in secondary_muscles -> MUST NOT double count (1.0 only, never 1.5!)
          secondary_muscles: ['lats', 'biceps', 'rhomboids'],
          text: '',
          steps: [],
          tier: 'Heavy home gym',
          verified: true,
        },
      },
    ];

    const plan = createDefaultPlanState();
    const res = computeMuscleAnalytics({
      logs: [
        ...logs,
        makeLog({ id: 's2', clientToken: 't2', exerciseId: 'ext_overlap', loadMode: 'bb_total' }),
      ],
      exercises: customExercises,
      plan,
      filter: { scope: 'daily', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
    });

    // goblet_squat (+1 quads, +1 glutes, +0.5 hamstrings, +0.5 abs) + ext_overlap (+1 lats, +0.5 biceps, +0.5 upper back)
    expect(res.regions.quads.workingExposure).toBe(1);
    expect(res.regions.glutes.workingExposure).toBe(1);
    expect(res.regions.hamstrings.workingExposure).toBe(0.5);
    expect(res.regions.abs.workingExposure).toBe(0.5);
    expect(res.regions.lats.workingExposure).toBe(1);
    expect(res.regions['upper back'].workingExposure).toBe(0.5);
    expect(res.regions.biceps.workingExposure).toBe(0.5);
    expect(res.disclaimer).toMatch(/estimated/i);
    expect(res.disclaimer).not.toMatch(/recovery %/i);
  });

  it('applies 0.25 weight for explicitly validated stabilizers and never duplicates across roles', () => {
    const plan = createDefaultPlanState();
    const res = computeMuscleAnalytics({
      logs: [makeLog({ id: 's_stab', exerciseId: 'rdl', loadMode: 'bb_total' })],
      exercises: EXERCISES,
      plan,
      filter: { scope: 'daily', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
      validatedStabilizersByExercise: {
        rdl: ['hamstrings', 'upper back', 'forearms'], // hamstrings is already primary -> stays 1.0; upper back & forearms -> +0.25!
      },
    });

    expect(res.regions.hamstrings.workingExposure).toBe(1);
    expect(res.regions.glutes.workingExposure).toBe(1);
    expect(res.regions['lower back'].workingExposure).toBe(0.5);
    expect(res.regions['upper back'].workingExposure).toBe(0.25);
    expect(res.regions.forearms.workingExposure).toBe(0.25);
  });

  it('separates warm-up sets and cardio/HIIT sets from working strength exposure', () => {
    const plan = createDefaultPlanState();
    const res = computeMuscleAnalytics({
      logs: [
        makeLog({ id: 'w1', clientToken: 't1', exerciseId: 'pushup', setType: 'warmup' }),
        makeLog({ id: 'c1', clientToken: 't2', exerciseId: 'ghost_jump_rope', setType: 'working' }),
        makeLog({ id: 's1', clientToken: 't3', exerciseId: 'pushup', setType: 'working' }),
      ],
      exercises: EXERCISES,
      plan,
      filter: { scope: 'daily', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
    });

    expect(res.totalWorkingSets).toBe(1);
    expect(res.totalWarmupSets).toBe(1);
    expect(res.totalCardioSets).toBe(1);

    expect(res.regions.chest.workingExposure).toBe(1);
    expect(res.regions.chest.warmupExposure).toBe(1);
    expect(res.regions.calves.workingExposure).toBe(0);
    expect(res.regions.calves.cardioExposure).toBe(0.5);
  });

  it('filters accurately by current_exercise, current_workout, daily, weekly, monthly, and custom date ranges', () => {
    const plan = createDefaultPlanState();
    const logs: WorkoutSetLog[] = [
      // Prev month
      makeLog({ id: 'm_prev', clientToken: 'tm0', dateKey: '2026-11-28', exerciseId: 'pushup' }),
      // Same month, previous week (2026-12-07..2026-12-13 is Mon..Sun week of Dec 10; Dec 5 is Sat prior week)
      makeLog({ id: 'w_prev', clientToken: 'tw0', dateKey: '2026-12-05', exerciseId: 'pullup', sessionId: 'sess_old' }),
      // Current week, same session
      makeLog({ id: 'cur_1', clientToken: 'tc1', dateKey: '2026-12-09', exerciseId: 'goblet_squat', sessionId: 'sess_active' }),
      makeLog({ id: 'cur_2', clientToken: 'tc2', dateKey: '2026-12-10', exerciseId: 'pushup', sessionId: 'sess_active' }),
      // Different session today
      makeLog({ id: 'today_other', clientToken: 'tc3', dateKey: '2026-12-10', exerciseId: 'db_row', sessionId: 'sess_other' }),
    ];

    const byExercise = computeMuscleAnalytics({
      logs,
      exercises: EXERCISES,
      plan,
      filter: { scope: 'current_exercise' },
      currentExerciseId: 'pushup',
      nowDateKey: '2026-12-10',
    });
    expect(byExercise.totalWorkingSets).toBe(2);

    const byWorkout = computeMuscleAnalytics({
      logs,
      exercises: EXERCISES,
      plan,
      filter: { scope: 'current_workout' },
      currentSessionId: 'sess_active',
      nowDateKey: '2026-12-10',
    });
    expect(byWorkout.totalWorkingSets).toBe(2);

    const byDaily = computeMuscleAnalytics({
      logs,
      exercises: EXERCISES,
      plan,
      filter: { scope: 'daily', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
    });
    expect(byDaily.totalWorkingSets).toBe(2);

    const byWeekly = computeMuscleAnalytics({
      logs,
      exercises: EXERCISES,
      plan,
      filter: { scope: 'weekly', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
    });
    expect(byWeekly.totalWorkingSets).toBe(3); // Dec 9 + 2x Dec 10

    const byMonthly = computeMuscleAnalytics({
      logs,
      exercises: EXERCISES,
      plan,
      filter: { scope: 'monthly', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
    });
    expect(byMonthly.totalWorkingSets).toBe(4);

    const byCustom = computeMuscleAnalytics({
      logs,
      exercises: EXERCISES,
      plan,
      filter: { scope: 'custom', startDateKey: '2026-12-05', endDateKey: '2026-12-09' },
      nowDateKey: '2026-12-10',
    });
    expect(byCustom.totalWorkingSets).toBe(2);
  });

  it('recommends neglected muscles respecting excludedExerciseIds, owned equipment, and verified imported items', () => {
    const plan = {
      ...createDefaultPlanState(),
      ownedToolIds: ['adjustable_dumbbells'], // NO pullup_bar, NO barbell!
      excludedExerciseIds: ['db_row'], // user excluded db_row
    };
    const equipmentInventory: EquipmentInventory = {
      id: 'default',
      ownerId: 'local',
      items: [
        { key: 'bodyweight', owned: true },
        { key: 'dumbbells', owned: true, availableWeightsKg: [10, 15] },
        { key: 'pullup_bar', owned: false },
        { key: 'barbells', owned: false },
      ],
      createdAtIso: '2026-12-01T00:00:00.000Z',
      updatedAtIso: '2026-12-01T00:00:00.000Z',
      revision: 1,
      deletedAtIso: null,
      schemaVersion: 3,
    };

    const extraExercises: ExerciseDefinition[] = [
      ...EXERCISES,
      {
        id: 'ext_unverified_row',
        name: 'Unverified Cable Row',
        nameId: 'Unverified Cable Row',
        category: 'strength',
        loadMode: 'bw_tiered',
        movementPattern: 'row',
        difficulty: null,
        requiredToolIds: [],
        progressionFamily: 'row',
        swapFallbackIds: [],
        cameraAngleHint: 'Side View 90°',
        formScoringEnabled: false,
        startPhotoPath: '',
        startPhotoCaption: '',
        cues: [],
        spokenInstructions: { 'en-US': '', 'id-ID': '' },
        defaultSets: 3,
        defaultReps: 10,
        defaultRestSec: 60,
        library: {
          id: 'ext_unverified_row',
          name: 'Unverified Cable Row',
          category: 'strength',
          body_part: 'back',
          equipment: 'body weight',
          target: 'lats',
          secondary_muscles: [],
          text: '',
          steps: [],
          tier: 'Minimal home',
          verified: false,
        },
      },
      {
        id: 'ext_verified_db_pullover',
        name: 'Dumbbell Pullover Verified',
        nameId: 'Dumbbell Pullover Verified',
        category: 'strength',
        loadMode: 'db_per_hand',
        movementPattern: 'row',
        difficulty: null,
        requiredToolIds: ['adjustable_dumbbells'],
        progressionFamily: 'row',
        swapFallbackIds: [],
        cameraAngleHint: 'Side View 90°',
        formScoringEnabled: false,
        startPhotoPath: '',
        startPhotoCaption: '',
        cues: [],
        spokenInstructions: { 'en-US': '', 'id-ID': '' },
        defaultSets: 3,
        defaultReps: 10,
        defaultRestSec: 60,
        library: {
          id: 'ext_verified_db_pullover',
          name: 'Dumbbell Pullover Verified',
          category: 'strength',
          body_part: 'back',
          equipment: 'dumbbell',
          target: 'lats',
          secondary_muscles: [],
          text: '',
          steps: [],
          tier: 'Standard home',
          verified: true,
        },
      },
    ];

    // Log 4 sets of quads/chest only -> lats/upper back neglected!
    const logs = [
      makeLog({ id: 'q1', clientToken: 'tq1', exerciseId: 'goblet_squat' }),
      makeLog({ id: 'q2', clientToken: 'tq2', exerciseId: 'goblet_squat' }),
      makeLog({ id: 'c1', clientToken: 'tc1', exerciseId: 'pushup' }),
      makeLog({ id: 'c2', clientToken: 'tc2', exerciseId: 'pushup' }),
    ];

    const res = computeMuscleAnalytics({
      logs,
      exercises: extraExercises,
      plan,
      equipmentInventory,
      filter: { scope: 'weekly', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
    });

    const suggestedIds = res.neglected.flatMap((n) => n.suggestedExercises.map((e) => e.id));
    expect(suggestedIds).not.toContain('pullup'); // requires pullup_bar
    expect(suggestedIds).not.toContain('db_row'); // excludedExerciseIds
    expect(suggestedIds).not.toContain('ext_unverified_row'); // verified: false
    expect(suggestedIds).toContain('ext_verified_db_pullover'); // verified + owns dumbbells
  });

  it('recalculates immediately when workout records are edited or deleted', () => {
    const plan = createDefaultPlanState();
    const initialLogs = [
      makeLog({ id: 's1', clientToken: 't1', exerciseId: 'goblet_squat' }),
      makeLog({ id: 's2', clientToken: 't2', exerciseId: 'pushup' }),
    ];

    const before = computeMuscleAnalytics({
      logs: initialLogs,
      exercises: EXERCISES,
      plan,
      filter: { scope: 'daily', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
    });
    expect(before.regions.chest.workingExposure).toBe(1);

    // Delete set s2
    const afterDelete = computeMuscleAnalytics({
      logs: initialLogs.filter((l) => l.id !== 's2'),
      exercises: EXERCISES,
      plan,
      filter: { scope: 'daily', dateKey: '2026-12-10' },
      nowDateKey: '2026-12-10',
    });
    expect(afterDelete.regions.chest.workingExposure).toBe(0);
    expect(afterDelete.regions.quads.workingExposure).toBe(1);
  });
});
