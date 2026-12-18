import { describe, expect, it } from 'vitest';
import {
  computeProgressionSummary,
  createDefaultProgressionState,
  resolveGoalTargetsForDate,
  resolveLevelFromXp,
  upsertGoalSnapshot,
  XP_RULE_VERSION,
  xpRequiredForLevel,
} from './progressionEngine';
import { EXERCISES } from '../data/exercises';
import { createDefaultPlanState } from './planEngine';
import type { WorkoutSetLog } from '../types/domain';
import type { WorkoutSessionRecord } from '../types/telemetry';
import type { RecoverySessionLog } from '../types/progression';

function makeSet(overrides: Partial<WorkoutSetLog> = {}): WorkoutSetLog {
  return {
    id: `set_${Math.random().toString(36).slice(2, 7)}`,
    clientToken: `tok_${Math.random().toString(36).slice(2, 7)}`,
    timestampIso: '2026-12-10T09:00:00.000Z',
    dateKey: '2026-12-10',
    exerciseId: 'goblet_squat',
    loadMode: 'db_per_hand',
    enteredWeightKg: 14,
    reps: 10,
    volumeKg: 280,
    estimated1RM: 18.67,
    setType: 'working',
    trackingMode: 'manual_reps_weight',
    ...overrides,
  };
}

describe('progressionEngine (M3.0)', () => {
  it('computes exact cumulative level XP thresholds: 25 * (L - 1) * (L + 4)', () => {
    expect(xpRequiredForLevel(1)).toBe(0);
    expect(xpRequiredForLevel(5)).toBe(900);
    expect(xpRequiredForLevel(10)).toBe(3150);
    expect(xpRequiredForLevel(20)).toBe(11400);
    expect(xpRequiredForLevel(35)).toBe(33150);

    const lvl = resolveLevelFromXp(950);
    expect(lvl.level).toBe(5);
    expect(lvl.currentLevelXp).toBe(900);
    expect(lvl.nextLevelXp).toBe(1250); // 25 * 5 * 10
    expect(lvl.xpIntoLevel).toBe(50);
    expect(lvl.xpToNextLevel).toBe(300);
  });

  it('caps daily working sets at 16/day, excludes warm-ups, and awards equal XP for manual, timed, and Pose AI sets', () => {
    const sets: WorkoutSetLog[] = [];
    // Log 20 working sets on same day across Pose AI, manual, and duration modalities -> cap = 16 * 5 = 80 XP
    for (let i = 0; i < 20; i += 1) {
      sets.push(
        makeSet({
          id: `s_${i}`,
          clientToken: `t_${i}`,
          timestampIso: `2026-12-10T09:${String(i).padStart(2, '0')}:00.000Z`,
          exerciseId: i % 3 === 0 ? 'plank_interval' : i % 2 === 0 ? 'goblet_squat' : 'pushup',
          loadMode: i % 3 === 0 || i % 2 !== 0 ? 'bw_tiered' : 'db_per_hand',
          enteredWeightKg: i % 2 === 0 && i % 3 !== 0 ? 10 : 0, // constant weight -> only 1st PR per exercise!
          reps: 10,
          volumeKg: i % 2 === 0 && i % 3 !== 0 ? 200 : 0,
          estimated1RM: i % 2 === 0 && i % 3 !== 0 ? 13.33 : null,
          trackingMode:
            i % 3 === 0 ? 'duration' : i % 2 === 0 ? 'pose_ai' : 'manual_reps_weight',
          formAssessment:
            i % 2 === 0
              ? {
                  status: 'assessed',
                  score: 52, // Low form score MUST NOT affect XP!
                  repsCounted: 10,
                  assessedReps: 10,
                  unreliableReps: 0,
                  praise: 'OK',
                  correction: 'Depth',
                  metricsSummary: { avgDepthAngleDeg: 88, avgTorsoLeanDeg: 25 },
                }
              : undefined,
        }),
      );
    }
    // Add 3 warm-up sets -> MUST earn 0 set XP and NOT count toward daily working goal
    for (let w = 0; w < 3; w += 1) {
      sets.push(
        makeSet({
          id: `wu_${w}`,
          clientToken: `twu_${w}`,
          timestampIso: `2026-12-10T08:5${w}:00.000Z`,
          setType: 'warmup',
        }),
      );
    }

    const summary = computeProgressionSummary({
      logs: sets,
      sessions: [],
      recoverySessions: [],
      progression: createDefaultProgressionState('2026-12-01'),
      exercises: EXERCISES,
      plan: createDefaultPlanState(),
    });

    expect(summary.xpRuleVersion).toBe(XP_RULE_VERSION);
    const setEntries = summary.ledger.filter((e) => e.category === 'working_set');
    expect(setEntries[0].xp).toBe(80); // 16 * 5 = 80 XP (capped!)

    // Manual workout >= 2 working sets -> +50 XP
    const workoutEntries = summary.ledger.filter((e) => e.category === 'workout_completed');
    expect(workoutEntries).toHaveLength(1);
    expect(workoutEntries[0].xp).toBe(50);

    // Default daily goal (4 working sets) -> +15 XP
    const dailyGoalEntries = summary.ledger.filter((e) => e.category === 'daily_goal');
    expect(dailyGoalEntries).toHaveLength(1);
    expect(dailyGoalEntries[0].xp).toBe(15);

    // Only the two rep-based exercises earn a strength PR; duration is not a strength PR.
    const prEntries = summary.ledger.filter((e) => e.category === 'personal_record');
    expect(prEntries.reduce((s, e) => s + e.xp, 0)).toBe(40);
  });

  it('protects historical goal XP when the user edits today or future goals', () => {
    const initial = createDefaultProgressionState('2026-12-01'); // default daily = 4, weekly = 3
    // Yesterday (Dec 9): 4 working sets completed -> meets daily goal (4) -> 15 XP
    const logs: WorkoutSetLog[] = [0, 1, 2, 3].map((i) =>
      makeSet({
        id: `d9_${i}`,
        clientToken: `td9_${i}`,
        dateKey: '2026-12-09',
        timestampIso: `2026-12-09T09:0${i}:00.000Z`,
      }),
    );

    // Today (Dec 10): user raises daily target from 4 -> 10 sets
    const updatedSnapshots = upsertGoalSnapshot(
      initial.goalSnapshots,
      '2026-12-10',
      { dailyWorkingSetsTarget: 10, weeklyWorkoutDaysTarget: 4 },
      '2026-12-10T08:00:00.000Z',
    );
    expect(resolveGoalTargetsForDate(updatedSnapshots, '2026-12-09').dailyWorkingSetsTarget).toBe(4);
    expect(resolveGoalTargetsForDate(updatedSnapshots, '2026-12-10').dailyWorkingSetsTarget).toBe(10);

    const summary = computeProgressionSummary({
      logs,
      sessions: [],
      recoverySessions: [],
      progression: { ...initial, goalSnapshots: updatedSnapshots },
      exercises: EXERCISES,
      plan: createDefaultPlanState(),
    });

    const dec9Goal = summary.ledger.find(
      (e) => e.category === 'daily_goal' && e.dateKey === '2026-12-09',
    );
    expect(dec9Goal?.xp).toBe(15);
  });

  it('awards planned and recovery bonuses and keeps weekly consistency rest-day friendly', () => {
    // 3 training days in ISO week 2026-12-07..13 (Mon, Wed, Fri — rest days Tue/Thu/Sat/Sun!)
    const trainingDates = ['2026-12-07', '2026-12-09', '2026-12-11'];
    const logs: WorkoutSetLog[] = trainingDates.flatMap((dk, di) =>
      [0, 1].map((si) =>
        makeSet({
          id: `w_${di}_${si}`,
          clientToken: `tw_${di}_${si}`,
          sessionId: `sess_${di}`,
          dateKey: dk,
          timestampIso: `${dk}T09:0${si}:00.000Z`,
          enteredWeightKg: 14 + di * 2, // increasing weight only once per day
        }),
      ),
    );
    const sessions: WorkoutSessionRecord[] = trainingDates.map((dk, di) => ({
      id: `sess_${di}`,
      ownerId: 'local',
      dateKey: dk,
      focusLabel: 'Strength',
      startedAtIso: `${dk}T09:00:00.000Z`,
      endedAtIso: `${dk}T09:20:00.000Z`,
      status: 'completed',
      source: 'planned',
      workingSetIds: [`w_${di}_0`, `w_${di}_1`],
      warmupSetIds: [],
      setupDurationSec: 5,
      activeDurationSec: 40,
      restDurationSec: 90,
      pausedDurationSec: 0,
      interruptedDurationSec: 0,
      unknownElapsedSec: 0,
      createdAtIso: `${dk}T09:20:00.000Z`,
      updatedAtIso: `${dk}T09:20:00.000Z`,
      revision: 1,
      deletedAtIso: null,
      schemaVersion: 3,
    }));
    const recoverySessions: RecoverySessionLog[] = [
      { id: 'rec_1', dateKey: '2026-12-08', timestampIso: '2026-12-08T10:00:00.000Z', kind: 'cooldown' },
      // Duplicate same-day recovery MUST NOT farm extra XP
      { id: 'rec_2', dateKey: '2026-12-08', timestampIso: '2026-12-08T18:00:00.000Z', kind: 'mobility' },
    ];

    const summary = computeProgressionSummary({
      logs,
      sessions,
      recoverySessions,
      progression: createDefaultProgressionState('2026-12-01'),
      exercises: EXERCISES,
      plan: createDefaultPlanState(),
      nowDateKey: '2026-12-11',
    });

    expect(summary.weeklyGoalCompletedCount).toBe(1);
    expect(summary.currentWeeklyStreak).toBe(1);
    expect(summary.ledger.some((e) => e.category === 'weekly_goal' && e.xp === 50)).toBe(true);
    const recXp = summary.ledger
      .filter((e) => e.category === 'recovery_session')
      .reduce((s, e) => s + e.xp, 0);
    expect(recXp).toBe(15);

    // Idempotent recomputation check & delete reconciliation check
    const recomputed = computeProgressionSummary({
      logs,
      sessions,
      recoverySessions,
      progression: createDefaultProgressionState('2026-12-01'),
      exercises: EXERCISES,
      plan: createDefaultPlanState(),
      nowDateKey: '2026-12-11',
    });
    expect(recomputed.totalXp).toBe(summary.totalXp);

    const afterDelete = computeProgressionSummary({
      logs: logs.slice(0, 4), // removes Dec 11 sets -> only 2 days this week!
      sessions: sessions.slice(0, 2),
      recoverySessions,
      progression: createDefaultProgressionState('2026-12-01'),
      exercises: EXERCISES,
      plan: createDefaultPlanState(),
      nowDateKey: '2026-12-11',
    });
    expect(afterDelete.weeklyGoalCompletedCount).toBe(0);
    expect(afterDelete.totalXp).toBeLessThan(summary.totalXp);
  });
});
