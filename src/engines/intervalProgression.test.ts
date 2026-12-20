import { describe, expect, it } from 'vitest';
import { EXERCISES } from '../data/exercises';
import { computeIntervalTarget, computeWorkoutProgressionUpdates } from './intervalProgression';
import type { WorkoutSetLog } from '../types/domain';

const pushup = EXERCISES.find((e) => e.id === 'pushup')!;
const goblet = EXERCISES.find((e) => e.id === 'goblet_squat')!;
const plank = EXERCISES.find((e) => e.id === 'plank_interval')!;

function makeLog(overrides: Partial<WorkoutSetLog>): WorkoutSetLog {
  return {
    id: 'l1',
    clientToken: 't1',
    timestampIso: '2026-12-20T10:00:00.000Z',
    dateKey: '2026-12-20',
    exerciseId: 'pushup',
    loadMode: 'bw_tiered',
    enteredWeightKg: 0,
    reps: 15,
    volumeKg: 0,
    estimated1RM: null,
    setType: 'working',
    targetDurationSec: 40,
    repConfidence: 'confirmed',
    ...overrides,
  };
}

describe('intervalProgression', () => {
  it('returns hold_duration target for static holds like plank', () => {
    const target = computeIntervalTarget(plank, 40, []);
    expect(target.action).toBe('hold_duration');
    expect(target.targetReps).toBeNull();
    expect(target.headline).toContain('40s');
  });

  it('suggests +1 rep on bodyweight moves from best matching workSec interval', () => {
    const target = computeIntervalTarget(pushup, 40, [makeLog({ reps: 15, targetDurationSec: 40 })]);
    expect(target.action).toBe('beat_reps');
    expect(target.targetReps).toBe(16);
    expect(target.lastBestReps).toBe(15);
  });

  it('suggests bumping dumbbell weight by weightStepKg once reps hit ceiling (>=16 in 40s) twice', () => {
    const logs = [
      makeLog({ id: 'g1', clientToken: 'g1', dateKey: '2026-12-18', exerciseId: 'goblet_squat', loadMode: 'bb_total', enteredWeightKg: 10, reps: 16, targetDurationSec: 40 }),
      makeLog({ id: 'g2', clientToken: 'g2', dateKey: '2026-12-20', exerciseId: 'goblet_squat', loadMode: 'bb_total', enteredWeightKg: 10, reps: 17, targetDurationSec: 40 }),
    ];
    const target = computeIntervalTarget(goblet, 40, logs, 2);
    expect(target.action).toBe('bump_weight');
    expect(target.targetWeightKg).toBe(12);
    expect(target.targetReps).toBe(12);
  });

  it('ignores unconfirmed, zero-rep, and mismatched-duration or pre-v3 logs (Review Focus #5)', () => {
    const noisyLogs = [
      makeLog({ id: 'a', clientToken: 'a', reps: 0, repConfidence: 'unconfirmed', targetDurationSec: 40 }),
      makeLog({ id: 'b', clientToken: 'b', reps: 25, targetDurationSec: undefined }),
      makeLog({ id: 'c', clientToken: 'c', reps: 22, targetDurationSec: 60 }),
    ];
    const target = computeIntervalTarget(pushup, 40, noisyLogs);
    expect(target.action).toBe('baseline');
    expect(target.lastBestReps).toBeNull();
  });

  it('summarizes next-session progression bumps for completed session logs', () => {
    const sessionLogs = [makeLog({ id: 's1', clientToken: 's1', dateKey: '2026-12-21', reps: 18, targetDurationSec: 40 })];
    const updates = computeWorkoutProgressionUpdates(sessionLogs, sessionLogs, EXERCISES);
    expect(updates).toHaveLength(1);
    expect(updates[0].nextTarget.targetReps).toBe(19);
  });
});
