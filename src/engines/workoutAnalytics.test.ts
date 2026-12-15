import { describe, expect, it } from 'vitest';
import {
  buildAllSessionSummaries,
  computeHistoricalProgressSeries,
  computeSessionAnalytics,
} from './workoutAnalytics';
import { EXERCISES } from '../data/exercises';
import { recomputeExercisePRMap } from './workoutPlanner';
import type { WorkoutSetLog } from '../types/domain';
import type { WorkoutSessionRecord } from '../types/telemetry';

function makeV3Log(overrides: Partial<WorkoutSetLog> = {}): WorkoutSetLog {
  return {
    id: 'set_1',
    clientToken: 'tok_1',
    timestampIso: '2026-12-10T09:05:00.000Z',
    dateKey: '2026-12-10',
    exerciseId: 'barbell_squat',
    loadMode: 'bb_total',
    enteredWeightKg: 60,
    reps: 10,
    volumeKg: 600,
    estimated1RM: 80,
    sessionId: 'sess_1',
    setType: 'working',
    trackingMode: 'pose_ai',
    startedAtIso: '2026-12-10T09:04:00.000Z',
    endedAtIso: '2026-12-10T09:04:30.000Z',
    setupDurationSec: 5,
    activeDurationSec: 30,
    pausedDurationSec: 0,
    restDurationSec: 60,
    interruptedDurationSec: 0,
    unknownElapsedSec: 0,
    ...overrides,
  };
}

describe('workoutAnalytics (M2.9)', () => {
  it('returns null instead of fabricated zeroes for legacy pre-v3 sets lacking timestamps and setType', () => {
    const legacyLogs: WorkoutSetLog[] = [
      {
        id: 'leg_1',
        clientToken: 'tok_leg_1',
        timestampIso: '2026-12-01T10:00:00.000Z',
        dateKey: '2026-12-01',
        exerciseId: 'barbell_squat',
        loadMode: 'bb_total',
        enteredWeightKg: 50,
        reps: 8,
        volumeKg: 400,
        estimated1RM: 63.33,
      },
      {
        id: 'leg_2',
        clientToken: 'tok_leg_2',
        timestampIso: '2026-12-01T10:05:00.000Z',
        dateKey: '2026-12-01',
        exerciseId: 'pushup',
        loadMode: 'bw_tiered',
        bwTier: 'strict_bw',
        enteredWeightKg: 0,
        reps: 15,
        volumeKg: 0,
        estimated1RM: null,
      },
    ];

    const summary = computeSessionAnalytics({
      sessionId: 'legacy:2026-12-01',
      sets: legacyLogs,
      exercises: EXERCISES,
      prMap: recomputeExercisePRMap(legacyLogs),
    });

    expect(summary.isLegacyGrouped).toBe(true);
    expect(summary.totalDurationSec).toBeNull();
    expect(summary.warmupSetsCount).toBeNull();
    expect(summary.activeDurationSec).toBeNull();
    expect(summary.restDurationSec).toBeNull();
    expect(summary.pausedDurationSec).toBeNull();
    expect(summary.averageSetDurationSec).toBeNull();
    expect(summary.activeExercisePct).toBeNull();
    expect(summary.workingSetsPer10Min).toBeNull();
    expect(summary.externalLoadVolumeKgPerMin).toBeNull();

    expect(summary.workingSetsCount).toBe(2);
    expect(summary.exercisesCompletedCount).toBe(2);
    expect(summary.externalLoadSetsCount).toBe(1);
    expect(summary.externalLoadVolumeKg).toBe(400);
    expect(summary.bodyweightSetsCount).toBe(1);
    expect(summary.bodyweightTotalReps).toBe(15);
  });

  it('uses only timed sets in averageSetDurationSec denominator and excludes interrupted time from density metrics', () => {
    const sets: WorkoutSetLog[] = [
      // Set 1: timed 40s active, 60s rest, 15s pause, 10s setup, 300s interrupted
      makeV3Log({
        id: 's1',
        clientToken: 't1',
        volumeKg: 300,
        activeDurationSec: 40,
        restDurationSec: 60,
        pausedDurationSec: 15,
        setupDurationSec: 10,
        interruptedDurationSec: 300,
      }),
      // Set 2: timed 20s active, 30s rest, 15s pause, 10s setup
      makeV3Log({
        id: 's2',
        clientToken: 't2',
        volumeKg: 300,
        activeDurationSec: 20,
        restDurationSec: 30,
        pausedDurationSec: 15,
        setupDurationSec: 10,
        interruptedDurationSec: 0,
      }),
      // Set 3: untimed manual set in same session (must NOT inflate denominator for avg set duration!)
      makeV3Log({
        id: 's3',
        clientToken: 't3',
        volumeKg: 300,
        trackingMode: 'manual_reps_weight',
        startedAtIso: undefined,
        endedAtIso: undefined,
        activeDurationSec: undefined,
        restDurationSec: undefined,
        pausedDurationSec: undefined,
        setupDurationSec: undefined,
        interruptedDurationSec: undefined,
      }),
      // Warmup set: must NOT count as working set or inflate external working volume
      makeV3Log({
        id: 'wu1',
        clientToken: 'twu1',
        setType: 'warmup',
        volumeKg: 100,
        activeDurationSec: undefined,
        restDurationSec: undefined,
        pausedDurationSec: undefined,
        setupDurationSec: undefined,
        interruptedDurationSec: undefined,
      }),
    ];

    // Effective elapsed across sets: active=60, rest=90, paused=30, setup=20 -> sum = 200s
    // workingSetsCount = 3, externalLoadVolumeKg = 900
    const summary = computeSessionAnalytics({
      sessionId: 'sess_1',
      sets,
      exercises: EXERCISES,
      prMap: recomputeExercisePRMap(sets),
    });

    expect(summary.workingSetsCount).toBe(3);
    expect(summary.warmupSetsCount).toBe(1);
    expect(summary.externalLoadVolumeKg).toBe(900);
    expect(summary.interruptedDurationSec).toBe(300);
    // Average across the 2 timed sets only: (40 + 20) / 2 = 30
    expect(summary.averageSetDurationSec).toBe(30);
    // Active % = 60 / 200 * 100 = 30%
    expect(summary.activeExercisePct).toBe(30);
    // Working sets / 10 min = 3 / (200 / 600) = 9
    expect(summary.workingSetsPer10Min).toBe(9);
    // External volume / min = 900 / (200 / 60) = 270
    expect(summary.externalLoadVolumeKgPerMin).toBe(270);
  });

  it('keeps external-load, bodyweight, and duration-based sets statistically separate', () => {
    const sets: WorkoutSetLog[] = [
      makeV3Log({
        id: 'ext_1',
        clientToken: 'te1',
        exerciseId: 'goblet_squat',
        loadMode: 'db_per_hand',
        enteredWeightKg: 16,
        reps: 10,
        volumeKg: 320,
        formAssessment: {
          status: 'assessed',
          score: 90,
          repsCounted: 10,
          assessedReps: 10,
          unreliableReps: 0,
          praise: 'Good',
          correction: 'Hold',
          metricsSummary: { avgDepthAngleDeg: 55, avgTorsoLeanDeg: 25 },
        },
      }),
      makeV3Log({
        id: 'bw_1',
        clientToken: 'tb1',
        exerciseId: 'pushup',
        loadMode: 'bw_tiered',
        bwTier: 'strict_bw',
        enteredWeightKg: 0,
        reps: 15,
        volumeKg: 0,
        estimated1RM: null,
        formAssessment: {
          status: 'unable_to_assess',
          repsCounted: 15,
          reason: 'Framing lost',
          positioningTip: 'Step back',
        },
      }),
      makeV3Log({
        id: 'weighted_bw_1',
        clientToken: 'twb1',
        exerciseId: 'pullup',
        loadMode: 'bw_tiered',
        bwTier: 'weighted',
        enteredWeightKg: 10,
        reps: 6,
        volumeKg: 60,
        estimated1RM: 12,
        formAssessment: undefined,
      }),
      makeV3Log({
        id: 'dur_1',
        clientToken: 'td1',
        exerciseId: 'plank_interval',
        loadMode: 'bw_tiered',
        bwTier: 'strict_bw',
        trackingMode: 'duration',
        enteredWeightKg: 0,
        reps: 1, // placeholder rep on timed set must not pollute rep sum
        volumeKg: 0,
        estimated1RM: null,
        targetDurationSec: 60,
        activeDurationSec: 55,
      }),
    ];

    const summary = computeSessionAnalytics({
      sessionId: 'sess_mix',
      sets,
      exercises: EXERCISES,
      prMap: recomputeExercisePRMap(sets),
    });

    expect(summary.externalLoadSetsCount).toBe(2); // goblet_squat + weighted pullup
    expect(summary.externalLoadVolumeKg).toBe(380); // 320 + 60
    expect(summary.bodyweightSetsCount).toBe(1); // pushup
    expect(summary.bodyweightTotalReps).toBe(15);
    expect(summary.timedSetsCount).toBe(1);
    expect(summary.timedTotalDurationSec).toBe(55);
    expect(summary.totalWorkingReps).toBe(10 + 15 + 6); // 31 rep-based reps (plank placeholder excluded)

    expect(summary.averageFormScore).toBe(90);
    expect(summary.poseAssessedCount).toBe(1);
    expect(summary.poseUnableCount).toBe(1);
    expect(summary.poseCoveragePct).toBe(50); // (1 assessed + 1 unable) / 4 sets
  });

  it('builds chronological sessions, historical progress series, and reconciles live on edit/delete', () => {
    const sessions: WorkoutSessionRecord[] = [
      {
        id: 'sess_day1',
        ownerId: 'local',
        dateKey: '2026-12-08',
        focusLabel: 'Lower Body',
        startedAtIso: '2026-12-08T09:00:00.000Z',
        endedAtIso: '2026-12-08T09:20:00.000Z',
        status: 'completed',
        workingSetIds: ['d1_1'],
        warmupSetIds: [],
        setupDurationSec: 5,
        activeDurationSec: 30,
        restDurationSec: 90,
        pausedDurationSec: 0,
        interruptedDurationSec: 0,
        unknownElapsedSec: 0,
        createdAtIso: '2026-12-08T09:20:00.000Z',
        updatedAtIso: '2026-12-08T09:20:00.000Z',
        revision: 1,
        deletedAtIso: null,
        schemaVersion: 3,
      },
      {
        id: 'sess_day2',
        ownerId: 'local',
        dateKey: '2026-12-10',
        focusLabel: 'Upper Push',
        startedAtIso: '2026-12-10T09:00:00.000Z',
        endedAtIso: '2026-12-10T09:25:00.000Z',
        status: 'completed',
        workingSetIds: ['d2_1', 'd2_2'],
        warmupSetIds: [],
        setupDurationSec: 10,
        activeDurationSec: 60,
        restDurationSec: 120,
        pausedDurationSec: 0,
        interruptedDurationSec: 0,
        unknownElapsedSec: 0,
        createdAtIso: '2026-12-10T09:25:00.000Z',
        updatedAtIso: '2026-12-10T09:25:00.000Z',
        revision: 1,
        deletedAtIso: null,
        schemaVersion: 3,
      },
    ];

    const logs: WorkoutSetLog[] = [
      makeV3Log({
        id: 'd1_1',
        clientToken: 'td1_1',
        sessionId: 'sess_day1',
        dateKey: '2026-12-08',
        timestampIso: '2026-12-08T09:05:00.000Z',
        exerciseId: 'barbell_squat',
        enteredWeightKg: 60,
        reps: 8,
        volumeKg: 480,
        estimated1RM: 76,
      }),
      makeV3Log({
        id: 'd2_1',
        clientToken: 'td2_1',
        sessionId: 'sess_day2',
        dateKey: '2026-12-10',
        timestampIso: '2026-12-10T09:05:00.000Z',
        exerciseId: 'barbell_squat',
        enteredWeightKg: 70,
        reps: 8,
        volumeKg: 560,
        estimated1RM: 88.67,
      }),
      makeV3Log({
        id: 'd2_2',
        clientToken: 'td2_2',
        sessionId: 'sess_day2',
        dateKey: '2026-12-10',
        timestampIso: '2026-12-10T09:10:00.000Z',
        exerciseId: 'pushup',
        loadMode: 'bw_tiered',
        bwTier: 'strict_bw',
        enteredWeightKg: 0,
        reps: 15,
        volumeKg: 0,
        estimated1RM: null,
      }),
    ];

    const prMap = recomputeExercisePRMap(logs);
    const summaries = buildAllSessionSummaries({
      logs,
      sessionRecords: sessions,
      exercises: EXERCISES,
      prMap,
    });
    expect(summaries).toHaveLength(2);
    expect(summaries[0].id).toBe('sess_day2'); // newest first

    const series = computeHistoricalProgressSeries(
      summaries,
      logs,
      EXERCISES,
      'barbell_squat',
    );
    expect(series.sessionTrend).toHaveLength(2);
    expect(series.sessionTrend[0].externalLoadVolumeKg).toBe(480);
    expect(series.sessionTrend[1].externalLoadVolumeKg).toBe(560);
    expect(series.exerciseTrend).toHaveLength(2);
    expect(series.exerciseTrend[1].bestEst1RM).toBe(88.67);

    // Delete set d2_1 and verify reconciliation
    const trimmedLogs = logs.filter((l) => l.id !== 'd2_1');
    const trimmedSummaries = buildAllSessionSummaries({
      logs: trimmedLogs,
      sessionRecords: sessions,
      exercises: EXERCISES,
      prMap: recomputeExercisePRMap(trimmedLogs),
    });
    expect(trimmedSummaries[0].externalLoadVolumeKg).toBe(0);
    expect(trimmedSummaries[0].workingSetsCount).toBe(1);
  });
});
