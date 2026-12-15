import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearDataDBForTest,
  commitWorkoutLog,
  DATA_STORES,
  DOC_KEYS,
  deleteMealLogWithTombstone,
  deleteWorkoutLogWithTombstone,
  getMigrationMeta,
  loadActiveSessionDraft,
  loadAllUserData,
  openDataDB,
  putMealLog,
  putWorkoutLog,
  saveActiveSessionDraft,
  saveFullSnapshotToDB,
  setMigrationMeta,
} from './dataDB';
import { saveVaultClip, listVaultClips, clearAllVaultClipsForTest } from './vaultDB';
import { createDefaultPlanState } from '../engines/planEngine';
import { createDefaultMealsState, createDefaultZeppState } from './storageAdapter';
import type { WorkoutSetLog } from '../types/domain';
import type { ActiveSessionDraft, UserDataSnapshot } from '../types/telemetry';

function makeWorkoutLog(overrides: Partial<WorkoutSetLog> = {}): WorkoutSetLog {
  return {
    id: 'set_1',
    clientToken: 'tok_1',
    timestampIso: '2026-12-09T01:00:00.000Z',
    dateKey: '2026-12-09',
    exerciseId: 'barbell_squat',
    loadMode: 'bb_total',
    enteredWeightKg: 60,
    reps: 8,
    volumeKg: 480,
    estimated1RM: 76,
    ownerId: 'local',
    createdAtIso: '2026-12-09T01:00:00.000Z',
    updatedAtIso: '2026-12-09T01:00:00.000Z',
    revision: 1,
    deletedAtIso: null,
    schemaVersion: 3,
    ...overrides,
  };
}

describe('dataDB (kineticforge_data_v1)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await clearDataDBForTest();
    await clearAllVaultClipsForTest();
  });

  it('protects existing history when metadata is absent', async () => {
    await putWorkoutLog(makeWorkoutLog());
    const { ensureMigratedToIndexedDB } = await import('./storageMigration');
    const { STORAGE_KEY, createDefaultState } = await import('./storageAdapter');
    localStorage.setItem(STORAGE_KEY, JSON.stringify(createDefaultState()));
    try {
      expect((await ensureMigratedToIndexedDB()).status).toBe('failed');
      const read = await loadAllUserData();
      expect(read.ok && read.snapshot.workoutLogs[0].id).toBe('set_1');
    } finally { localStorage.removeItem(STORAGE_KEY); }
  });

  it('retains the original tombstone across a repeated delete', async () => {
    await putWorkoutLog(makeWorkoutLog({ revision: 6 }));
    await deleteWorkoutLogWithTombstone('set_1', '2026-12-09T01:00:00Z');
    await deleteWorkoutLogWithTombstone('set_1', '2026-12-09T02:00:00Z');
    const read = await loadAllUserData();
    expect(read.ok && read.snapshot.tombstones[0].revision).toBe(7);
  });

  it('treats duplicate clientToken upserts in workoutLogs idempotently without ConstraintError', async () => {
    const first = await putWorkoutLog(makeWorkoutLog({ id: 'set_1', clientToken: 'tok_dup' }));
    expect(first).toEqual({ ok: true });

    // Re-putting same clientToken under a second candidate ID must NOT fail or duplicate
    const dup = await putWorkoutLog(
      makeWorkoutLog({ id: 'set_2_retry', clientToken: 'tok_dup', reps: 9 }),
    );
    expect(dup).toEqual({ ok: true });

    const loaded = await loadAllUserData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs).toHaveLength(1);
      expect(loaded.snapshot.workoutLogs[0].clientToken).toBe('tok_dup');
      expect(loaded.snapshot.workoutLogs[0].id).toBe('set_1');
    }
  });

  const commitDefaults = {
    savedWeights: { savedWeightsKg: [10], lastUsedWeightsKg: {} },
    backupStatus: { lastBackupAtIso: null, setsSinceBackup: 0 },
  };

  it('reconciles a session after deletion and preserves measured rest', async () => {
    const sessionId = 'session';
    await commitWorkoutLog(makeWorkoutLog({ sessionId, activeDurationSec: 12 }), commitDefaults);
    await commitWorkoutLog(makeWorkoutLog({ sessionId, id: 'second', clientToken: 'two', activeDurationSec: 25, restDurationSec: 8 }), commitDefaults);
    await deleteWorkoutLogWithTombstone('set_1', '2026-12-09T02:00:00Z');
    const data = await loadAllUserData();
    expect(data.ok && data.snapshot.workoutSessions[0]).toMatchObject({
      workingSetIds: ['second'], activeDurationSec: 25, restDurationSec: 8, revision: 3,
    });
  });

  it('rolls back a replacement when the staged records fail verification', async () => {
    await putWorkoutLog(makeWorkoutLog());
    const data = await loadAllUserData();
    if (!data.ok) throw new Error(data.error);
    const result = await saveFullSnapshotToDB({ ...data.snapshot, workoutLogs: [] },
      { clearExisting: true, verify: () => false });
    expect(result.ok).toBe(false);
    const read = await loadAllUserData();
    expect(read.ok && read.snapshot.workoutLogs).toHaveLength(1);
  });

  it('commits set bookkeeping atomically and returns the canonical row on retry', async () => {
    const first = await commitWorkoutLog(makeWorkoutLog(), commitDefaults);
    expect(first.ok).toBe(true);
    const retry = await commitWorkoutLog(
      makeWorkoutLog({ id: 'retry_id', reps: 12 }), commitDefaults,
    );
    expect(retry.ok).toBe(true);
    if (retry.ok) {
      expect(retry.duplicateIgnored).toBe(true);
      expect(retry.record.id).toBe('set_1');
      expect(retry.record.reps).toBe(8);
      expect(retry.backupStatus.setsSinceBackup).toBe(1);
    }
    const loaded = await loadAllUserData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs).toHaveLength(1);
      expect(loaded.snapshot.savedWeights.lastUsedWeightsKg.barbell_squat).toBe(60);
      expect(loaded.snapshot.backupStatus.setsSinceBackup).toBe(1);
    }
  });

  it('rolls back the entire workout transaction when a bookkeeping request fails', async () => {
    const original = IDBObjectStore.prototype.put;
    const spy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      const request = original.call(this, value, key);
      if (this.name === DATA_STORES.documents &&
          (value as { key?: string })?.key === DOC_KEYS.backupStatus) {
        request.addEventListener('success', () => this.transaction.abort(), { once: true });
      }
      return request;
    });
    try {
      const failed = await commitWorkoutLog(makeWorkoutLog(), commitDefaults);
      expect(failed.ok).toBe(false);
    } finally {
      spy.mockRestore();
    }
    const loaded = await loadAllUserData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs).toHaveLength(0);
      expect(loaded.snapshot.backupStatus.setsSinceBackup).toBe(0);
    }
    const retry = await commitWorkoutLog(makeWorkoutLog(), commitDefaults);
    expect(retry.ok).toBe(true);
  });

  it('deletes a workout log and persists a tombstone with revision and deletedAtIso', async () => {
    await putWorkoutLog(makeWorkoutLog({ id: 'set_del_1', clientToken: 'tok_del_1', revision: 2 }));

    const delRes = await deleteWorkoutLogWithTombstone('set_del_1', '2026-12-09T02:00:00.000Z');
    expect(delRes).toEqual({ ok: true });

    const loaded = await loadAllUserData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs).toHaveLength(0);
      expect(loaded.snapshot.tombstones).toHaveLength(1);
      expect(loaded.snapshot.tombstones[0]).toMatchObject({
        compositeKey: 'workoutLogs:set_del_1',
        id: 'set_del_1',
        storeName: 'workoutLogs',
        ownerId: 'local',
        revision: 3,
        deletedAtIso: '2026-12-09T02:00:00.000Z',
      });
    }
  });

  it('persists, reloads, and clears ActiveSessionDraft cleanly', async () => {
    const draft: ActiveSessionDraft = {
      id: 'current',
      ownerId: 'local',
      sessionId: 'sess_1',
      dateKey: '2026-12-09',
      focusLabel: 'Lower Body Strength',
      exerciseId: 'barbell_squat',
      exerciseName: 'Barbell Squat',
      phase: 'paused',
      setType: 'working',
      startedAtIso: '2026-12-09T01:00:00.000Z',
      lastHeartbeatAtIso: '2026-12-09T01:03:00.000Z',
      completedSetsCount: 2,
      transitions: [
        { atMs: 1_000, from: 'idle', to: 'active', reason: 'user' },
        { atMs: 26_000, from: 'active', to: 'paused', reason: 'user' },
      ],
      createdAtIso: '2026-12-09T01:00:00.000Z',
      updatedAtIso: '2026-12-09T01:03:00.000Z',
      revision: 1,
      schemaVersion: 3,
    };

    const saveRes = await saveActiveSessionDraft(draft);
    expect(saveRes).toEqual({ ok: true });

    const restored = await loadActiveSessionDraft();
    expect(restored).toEqual(draft);

    const clearRes = await saveActiveSessionDraft(null);
    expect(clearRes).toEqual({ ok: true });
    expect(await loadActiveSessionDraft()).toBeNull();
  });

  it('preserves Video Vault clips in kineticforge_vault_v1 and vaultClipId links in workoutLogs', async () => {
    const clipRes = await saveVaultClip({
      id: 'clip_keep_1',
      exerciseId: 'barbell_squat',
      exerciseName: 'Barbell Squat',
      createdAtMs: Date.now(),
      pinned: false,
      mimeType: 'video/webm',
      durationMs: 4200,
      blob: new Blob([new Uint8Array([1, 2, 3])], { type: 'video/webm' }),
    });
    expect(clipRes.ok).toBe(true);

    await putWorkoutLog(
      makeWorkoutLog({
        id: 'set_with_clip',
        clientToken: 'tok_with_clip',
        vaultClipId: 'clip_keep_1',
      }),
    );

    const loaded = await loadAllUserData();
    const vaultClips = await listVaultClips();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs[0].vaultClipId).toBe('clip_keep_1');
    }
    expect(vaultClips).toHaveLength(1);
    expect(vaultClips[0].id).toBe('clip_keep_1');
  });

  it('surfaces QuotaExceededError gracefully without throwing', async () => {
    const txSpy = vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementationOnce(() => {
      const err = new Error('Storage quota exhausted');
      err.name = 'QuotaExceededError';
      throw err;
    });

    const res = await putWorkoutLog(makeWorkoutLog({ id: 'set_quota', clientToken: 'tok_quota' }));
    txSpy.mockRestore();

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.isQuotaError).toBe(true);
      expect(res.error).toMatch(/quota|storage/i);
    }
  });

  it('surfaces isUnavailable: true when IndexedDB is missing', async () => {
    const originalIdb = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', {
      value: undefined,
      configurable: true,
    });

    try {
      const loadRes = await loadAllUserData();
      const writeRes = await putWorkoutLog(makeWorkoutLog());
      expect(loadRes.ok).toBe(false);
      if (!loadRes.ok) {
        expect(loadRes.isUnavailable).toBe(true);
      }
      expect(writeRes.ok).toBe(false);
      if (!writeRes.ok) {
        expect(writeRes.isUnavailable).toBe(true);
      }
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', {
        value: originalIdb,
        configurable: true,
      });
    }
  });

  it('surfaces isBlocked: true when database upgrade is blocked by another open connection', async () => {
    const fakeReq = {} as IDBOpenDBRequest;
    const openSpy = vi.spyOn(globalThis.indexedDB, 'open').mockImplementationOnce(() => {
      queueMicrotask(() => {
        fakeReq.onblocked?.(new Event('blocked') as IDBVersionChangeEvent);
      });
      return fakeReq;
    });

    try {
      await expect(openDataDB({ blockedTimeoutMs: 25 })).rejects.toMatchObject({
        isBlocked: true,
      });
    } finally {
      openSpy.mockRestore();
    }
  });

  it('writes full snapshot atomically, deletes meal logs with tombstone, and persists migration meta', async () => {
    const mealsDef = createDefaultMealsState();
    const zeppDef = createDefaultZeppState();
    const planDef = createDefaultPlanState();
    const { customExercises, ...planConfig } = planDef;
    const { customFoods, presets, logs, ...mealsConfig } = mealsDef;
    const { entries, ...zeppConfig } = zeppDef;

    const snapshot: UserDataSnapshot = {
      workoutLogs: [makeWorkoutLog()],
      workoutSessions: [],
      activeDraft: null,
      mealLogs: [
        ...logs,
        {
          id: 'meal_1',
          dateKey: '2026-12-09',
          timestampIso: '2026-12-09T05:00:00.000Z',
          label: 'Chicken Rice',
          source: 'manual',
          macros: { calories: 550, proteinG: 42, carbsG: 60, fatG: 14 },
        },
      ],
      mealPresets: presets,
      customFoods,
      zeppEntries: entries,
      customExercises,
      equipmentInventory: null,
      planConfig,
      mealsConfig,
      zeppConfig,
      backupStatus: { lastBackupAtIso: null, setsSinceBackup: 1 },
      savedWeights: { savedWeightsKg: [5, 10], lastUsedWeightsKg: { barbell_squat: 60 } },
      tombstones: [],
    };

    const writeRes = await saveFullSnapshotToDB(snapshot, { clearExisting: true });
    expect(writeRes).toEqual({ ok: true });

    await putMealLog({
      id: 'meal_2',
      dateKey: '2026-12-09',
      timestampIso: '2026-12-09T06:00:00.000Z',
      label: 'Whey Shake',
      source: 'preset',
      macros: { calories: 140, proteinG: 26, carbsG: 4, fatG: 2 },
    });
    await deleteMealLogWithTombstone('meal_1', '2026-12-09T06:05:00.000Z');
    await setMigrationMeta({
      status: 'verified',
      sourceVersion: 2,
      verifiedAtIso: '2026-12-09T06:10:00.000Z',
    });

    const loaded = await loadAllUserData();
    const meta = await getMigrationMeta();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.mealLogs.map((m) => m.id)).toEqual(['meal_2']);
      expect(loaded.snapshot.tombstones.some((t) => t.compositeKey === 'mealLogs:meal_1')).toBe(true);
    }
    expect(meta?.status).toBe('verified');
  });
});
