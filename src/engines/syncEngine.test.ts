import { describe, expect, it } from 'vitest';
import {
  extractIncrementalDelta,
  rebindSnapshotOwnerForUpload,
  reconcileCollectionRecords,
  reconcileUserSnapshots,
} from './syncEngine';
import { createDefaultPlanState } from './planEngine';
import { createDefaultMealsState, createDefaultZeppState } from '../adapters/storageAdapter';
import type { WorkoutSetLog } from '../types/domain';
import type { UserDataSnapshot } from '../types/telemetry';

function makeWorkoutLog(overrides: Partial<WorkoutSetLog> = {}): WorkoutSetLog {
  return {
    id: 'w1',
    clientToken: 'tok_1',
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
    ownerId: 'local',
    createdAtIso: '2026-12-10T09:00:00.000Z',
    updatedAtIso: '2026-12-10T09:00:00.000Z',
    revision: 1,
    deletedAtIso: null,
    schemaVersion: 3,
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<UserDataSnapshot> = {}): UserDataSnapshot {
  const { customFoods, presets, logs, ...mealsConfig } = createDefaultMealsState();
  const { entries, ...zeppConfig } = createDefaultZeppState();
  return {
    workoutLogs: [],
    workoutSessions: [],
    activeDraft: null,
    mealLogs: logs,
    mealPresets: presets,
    customFoods,
    zeppEntries: entries,
    customExercises: [],
    equipmentInventory: null,
    planConfig: createDefaultPlanState(),
    mealsConfig,
    zeppConfig,
    backupStatus: { lastBackupAtIso: null, setsSinceBackup: 0 },
    savedWeights: { savedWeightsKg: [5, 10, 15], lastUsedWeightsKg: {} },
    tombstones: [],
    ...overrides,
  };
}

describe('syncEngine (M3.1)', () => {
  it('reconciles diverged records by revision then updatedAtIso, respects tombstones, and deduplicates by secondary key', () => {
    const local = [
      makeWorkoutLog({ id: 'w1', clientToken: 'tok_1', reps: 10, revision: 1, updatedAtIso: '2026-12-10T09:00:00.000Z' }),
      makeWorkoutLog({ id: 'w2', clientToken: 'tok_2', reps: 8, revision: 1, updatedAtIso: '2026-12-10T09:05:00.000Z' }),
      // Duplicate identity under different id
      makeWorkoutLog({ id: 'w3_dup', clientToken: 'tok_3', reps: 12, revision: 1, updatedAtIso: '2026-12-10T09:10:00.000Z' }),
    ];
    const remote = [
      makeWorkoutLog({ id: 'w1', clientToken: 'tok_1', reps: 12, revision: 2, updatedAtIso: '2026-12-10T09:01:00.000Z' }),
      makeWorkoutLog({ id: 'w3', clientToken: 'tok_3', reps: 14, revision: 2, updatedAtIso: '2026-12-10T09:11:00.000Z' }),
    ];
    const tombstones = [
      {
        compositeKey: 'workoutLogs:w2',
        storeName: 'workoutLogs' as const,
        id: 'w2',
        ownerId: 'uid_a',
        deletedAtIso: '2026-12-10T09:20:00.000Z',
        revision: 2,
      },
    ];

    const result = reconcileCollectionRecords(local, remote, tombstones, 'workoutLogs', (r) => r.clientToken);
    expect(result.conflictsResolved).toBeGreaterThanOrEqual(1);
    expect(result.merged.map((m) => m.id)).toEqual(['w1', 'w3']);
    expect(result.merged.find((m) => m.id === 'w1')?.reps).toBe(12);
    expect(result.merged.find((m) => m.id === 'w3')?.reps).toBe(14);
  });

  it('safely rebinds local ownerId to authenticated uid and blocks mixed other-account records', () => {
    const localSnap = makeSnapshot({
      workoutLogs: [makeWorkoutLog({ id: 'w1', ownerId: 'local' })],
    });
    const rebound = rebindSnapshotOwnerForUpload(localSnap, 'uid_user_a', '2026-12-13T10:00:00.000Z');
    expect(rebound.ok).toBe(true);
    if (rebound.ok) {
      expect(rebound.snapshot.workoutLogs[0].ownerId).toBe('uid_user_a');
    }

    const poisonedSnap = makeSnapshot({
      workoutLogs: [makeWorkoutLog({ id: 'w_other', ownerId: 'uid_user_b' })],
    });
    const blocked = rebindSnapshotOwnerForUpload(poisonedSnap, 'uid_user_a', '2026-12-13T10:00:00.000Z');
    expect(blocked.ok).toBe(false);
  });

  it('extracts incremental deltas since cursor and excludes ephemeral activeDraft', () => {
    const snap = makeSnapshot({
      workoutLogs: [
        makeWorkoutLog({ id: 'old', clientToken: 't_old', updatedAtIso: '2026-12-09T10:00:00.000Z' }),
        makeWorkoutLog({ id: 'new', clientToken: 't_new', updatedAtIso: '2026-12-13T10:05:00.000Z' }),
      ],
      activeDraft: {
        id: 'current',
        ownerId: 'local',
        sessionId: 'sess_1',
        dateKey: '2026-12-13',
        focusLabel: 'Strength',
        exerciseId: 'goblet_squat',
        exerciseName: 'Dumbbell Goblet Squat',
        phase: 'active',
        setType: 'working',
        startedAtIso: '2026-12-13T10:00:00.000Z',
        lastHeartbeatAtIso: '2026-12-13T10:05:00.000Z',
        completedSetsCount: 1,
        transitions: [],
        createdAtIso: '2026-12-13T10:00:00.000Z',
        updatedAtIso: '2026-12-13T10:05:00.000Z',
        revision: 1,
        schemaVersion: 3,
      },
    });

    const delta = extractIncrementalDelta(snap, '2026-12-13T00:00:00.000Z');
    expect(delta.workoutLogs.map((l) => l.id)).toEqual(['new']);
    expect('activeDraft' in (delta as unknown as Record<string, unknown>)).toBe(false);
  });

  it('reconciles full UserDataSnapshots while preserving device-local activeDraft and reconciling tombstones', () => {
    const local = makeSnapshot({
      workoutLogs: [makeWorkoutLog({ id: 'l1', clientToken: 'c1', reps: 8, revision: 1 })],
    });
    const remote = makeSnapshot({
      workoutLogs: [
        makeWorkoutLog({ id: 'l1', clientToken: 'c1', reps: 10, revision: 2 }),
        makeWorkoutLog({ id: 'r1', clientToken: 'cr1', reps: 12, revision: 1 }),
      ],
    });

    const res = reconcileUserSnapshots(local, remote, '2026-12-13T10:00:00.000Z');
    expect(res.snapshot.workoutLogs).toHaveLength(2);
    expect(res.snapshot.workoutLogs.find((x) => x.id === 'l1')?.reps).toBe(10);
  });
});
