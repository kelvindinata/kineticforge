import { describe, it, expect } from 'vitest';
import {
  parseDecimalWeight,
  formatWeightKg,
  computeSetMetrics,
  recomputeExercisePRMap,
  commitSetLog,
  updateSetLog,
  deleteSetLog,
  addSavedWeight,
  removeSavedWeight,
} from './workoutPlanner';
import { getExerciseById } from '../data/exercises';
import type { WorkoutSetLog } from '../types/domain';

describe('workoutPlanner', () => {
  it('parses 2-decimal weights with dot or comma, and allows negative assistance only for bw_tiered', () => {
    expect(parseDecimalWeight('12,55', 'db_per_hand')).toEqual({ ok: true, valueKg: 12.55 });
    expect(parseDecimalWeight('2.256', 'bb_total')).toEqual({ ok: true, valueKg: 2.26 });
    expect(parseDecimalWeight('', 'bw_tiered')).toEqual({ ok: true, valueKg: 0 });
    expect(parseDecimalWeight('-15,5', 'bw_tiered')).toEqual({ ok: true, valueKg: -15.5 });
    expect(parseDecimalWeight('-5', 'db_per_hand').ok).toBe(false);
    expect(parseDecimalWeight('abc', 'bb_total').ok).toBe(false);
  });

  it('computes bilateral dumbbell per-hand doubling, barbell total, and bodyweight tiers accurately', () => {
    const dbPress = getExerciseById('db_overhead_press')!;
    const bbSquat = getExerciseById('barbell_squat')!;
    const pullup = getExerciseById('pullup')!;

    // 10.00 kg per hand * 2 hands * 10 reps = 200 kg total volume
    const dbMetrics = computeSetMetrics(dbPress, 10, 10);
    expect(dbMetrics.volumeKg).toBe(200);
    expect(dbMetrics.estimated1RM).toBeCloseTo(26.67, 2);

    // 60.00 kg total barbell * 5 reps = 300 kg
    const bbMetrics = computeSetMetrics(bbSquat, 60, 5);
    expect(bbMetrics.volumeKg).toBe(300);
    expect(bbMetrics.estimated1RM).toBeCloseTo(70, 2);

    // Bodyweight tiers: assisted (-15), strict_bw (0), weighted (+10)
    expect(computeSetMetrics(pullup, -15, 10).bwTier).toBe('assisted');
    expect(computeSetMetrics(pullup, 0, 8).bwTier).toBe('strict_bw');
    expect(computeSetMetrics(pullup, 10, 6).bwTier).toBe('weighted');

    expect(formatWeightKg(12.5, 'db_per_hand')).toBe('12.50 kg / hand');
    expect(formatWeightKg(0, 'bw_tiered')).toBe('BW (0.00 kg)');
    expect(formatWeightKg(-15, 'bw_tiered')).toBe('-15.00 kg assisted');
    expect(formatWeightKg(10.25, 'bw_tiered')).toBe('+10.25 kg weighted');
  });

  it('ignores duplicate set submissions sharing the same clientToken', () => {
    const squat = getExerciseById('barbell_squat')!;
    const metrics = computeSetMetrics(squat, 50, 8);
    const set1: WorkoutSetLog = {
      id: 'set-1',
      clientToken: 'tok-abc',
      timestampIso: '2026-12-08T01:00:00.000Z',
      dateKey: '2026-12-08',
      exerciseId: squat.id,
      loadMode: squat.loadMode,
      enteredWeightKg: 50,
      reps: 8,
      ...metrics,
    };

    const first = commitSetLog([], set1);
    expect(first.duplicateIgnored).toBe(false);
    expect(first.isNewPR).toBe(true);
    expect(first.nextLogs).toHaveLength(1);

    const dup = commitSetLog(first.nextLogs, { ...set1, id: 'set-2' });
    expect(dup.duplicateIgnored).toBe(true);
    expect(dup.nextLogs).toHaveLength(1);
  });

  it('compares bodyweight/calisthenics PRs strictly within the same tier (assisted never beats strict or weighted)', () => {
    const pullup = getExerciseById('pullup')!;
    const strictSet: WorkoutSetLog = {
      id: 'strict-1',
      clientToken: 't-strict',
      timestampIso: '2026-12-08T01:00:00.000Z',
      dateKey: '2026-12-08',
      exerciseId: pullup.id,
      loadMode: 'bw_tiered',
      enteredWeightKg: 0,
      reps: 8,
      ...computeSetMetrics(pullup, 0, 8),
    };
    const assistedSet: WorkoutSetLog = {
      id: 'assist-1',
      clientToken: 't-assist',
      timestampIso: '2026-12-08T01:05:00.000Z',
      dateKey: '2026-12-08',
      exerciseId: pullup.id,
      loadMode: 'bw_tiered',
      enteredWeightKg: -15,
      reps: 15,
      ...computeSetMetrics(pullup, -15, 15),
    };
    const weightedSet: WorkoutSetLog = {
      id: 'weight-1',
      clientToken: 't-weight',
      timestampIso: '2026-12-08T01:10:00.000Z',
      dateKey: '2026-12-08',
      exerciseId: pullup.id,
      loadMode: 'bw_tiered',
      enteredWeightKg: 10,
      reps: 5,
      ...computeSetMetrics(pullup, 10, 5),
    };

    const prMap = recomputeExercisePRMap([strictSet, assistedSet, weightedSet]);
    const summary = prMap[pullup.id];
    expect(summary.bwTierPRs?.strict_bw?.setId).toBe('strict-1');
    expect(summary.bwTierPRs?.assisted?.setId).toBe('assist-1');
    expect(summary.bwTierPRs?.weighted?.setId).toBe('weight-1');
  });

  it('recomputes PRs accurately when a PR set is edited downward or deleted', () => {
    const squat = getExerciseById('barbell_squat')!;
    const s1: WorkoutSetLog = {
      id: 's1',
      clientToken: 't1',
      timestampIso: '2026-12-08T01:00:00.000Z',
      dateKey: '2026-12-08',
      exerciseId: squat.id,
      loadMode: 'bb_total',
      enteredWeightKg: 60,
      reps: 8,
      ...computeSetMetrics(squat, 60, 8),
    };
    const s2: WorkoutSetLog = {
      id: 's2',
      clientToken: 't2',
      timestampIso: '2026-12-08T01:10:00.000Z',
      dateKey: '2026-12-08',
      exerciseId: squat.id,
      loadMode: 'bb_total',
      enteredWeightKg: 70,
      reps: 8,
      ...computeSetMetrics(squat, 70, 8),
    };

    let logs = [s1, s2];
    expect(recomputeExercisePRMap(logs)[squat.id].prSetIds.has('s2')).toBe(true);
    expect(recomputeExercisePRMap(logs)[squat.id].prSetIds.has('s1')).toBe(false);

    // Edit s2 downward -> s1 becomes PR again
    logs = updateSetLog(logs, 's2', { enteredWeightKg: 50, reps: 5 }, squat);
    expect(recomputeExercisePRMap(logs)[squat.id].prSetIds.has('s1')).toBe(true);
    expect(recomputeExercisePRMap(logs)[squat.id].prSetIds.has('s2')).toBe(false);

    // Delete s1 -> s2 becomes the sole remaining PR
    logs = deleteSetLog(logs, 's1');
    expect(recomputeExercisePRMap(logs)[squat.id].prSetIds.has('s2')).toBe(true);
  });

  it('deduplicates, rounds to 2 decimals, sorts, and removes saved weights', () => {
    let saved = [5, 10];
    saved = addSavedWeight(saved, 2.254);
    saved = addSavedWeight(saved, 10.0);
    saved = addSavedWeight(saved, 12.5);
    expect(saved).toEqual([2.25, 5, 10, 12.5]);
    saved = removeSavedWeight(saved, 5);
    expect(saved).toEqual([2.25, 10, 12.5]);
  });

  it('excludes unconfirmed repConfidence logs from PR calculation', () => {
    const pushup = getExerciseById('pushup')!;
    const unconfirmed: WorkoutSetLog = {
      id: 'uc-1',
      clientToken: 't-uc',
      timestampIso: '2026-12-21T01:00:00.000Z',
      dateKey: '2026-12-21',
      exerciseId: pushup.id,
      loadMode: 'bw_tiered',
      enteredWeightKg: 0,
      reps: 18,
      volumeKg: 0,
      estimated1RM: null,
      trackingMode: 'manual_reps_weight',
      repConfidence: 'unconfirmed',
    };
    const prMap = recomputeExercisePRMap([unconfirmed]);
    expect(prMap[pushup.id]).toBeUndefined();
  });
});
