import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearDataDBForTest, getMigrationMeta, loadAllUserData, putWorkoutLog } from './dataDB';
import { createDefaultState, STORAGE_KEY } from './storageAdapter';
import {
  buildEquipmentInventoryFromLegacyPlan,
  computeDeterministicChecksum,
  computeSnapshotChecksums,
  ensureMigratedToIndexedDB,
} from './storageMigration';
import type { AppState } from '../types/domain';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

describe('storageMigration (v1/v2 -> v3 IndexedDB)', () => {
  beforeEach(async () => {
    await clearDataDBForTest();
  });

  it('never treats a denied legacy read as a fresh install', async () => {
    const storage = createMemoryStorage();
    storage.getItem = () => { throw new Error('denied'); };
    expect((await ensureMigratedToIndexedDB({ storage })).status).toBe('failed');
    expect(await getMigrationMeta()).toBeNull();
  });

  it('migrates v2 localStorage data with content checksum verification, keeps legacy snapshot intact, and preserves vaultClipId', async () => {
    const legacyState: AppState = {
      ...createDefaultState(),
      schemaVersion: 2,
      savedWeightsKg: [5, 10, 20],
      lastUsedWeightsKg: { dumbbell_goblet_squat: 15 },
      workoutLogs: [
        {
          id: 'set_legacy_1',
          clientToken: 'tok_legacy_1',
          timestampIso: '2026-12-08T10:00:00.000Z',
          dateKey: '2026-12-08',
          exerciseId: 'dumbbell_goblet_squat',
          loadMode: 'bb_total',
          enteredWeightKg: 15,
          reps: 10,
          volumeKg: 150,
          estimated1RM: 20,
          vaultClipId: 'vault_clip_99',
        },
      ],
      lastBackupAtIso: '2026-12-08T09:00:00.000Z',
      setsSinceBackup: 1,
    };

    const rawLegacy = JSON.stringify(legacyState);
    const storage = createMemoryStorage({ [STORAGE_KEY]: rawLegacy });

    const outcome = await ensureMigratedToIndexedDB({
      storage,
      nowIso: '2026-12-09T00:00:00.000Z',
    });

    expect(outcome.status).toBe('migrated');
    expect(outcome.authoritativeSource).toBe('indexeddb');
    expect(outcome.recoveredFromCorruptData).toBe(false);

    // Non-destructive safeguard: legacy localStorage MUST stay intact
    expect(storage.getItem(STORAGE_KEY)).toBe(rawLegacy);

    const meta = await getMigrationMeta();
    expect(meta?.status).toBe('verified');
    expect(meta?.checksums?.counts.workoutLogs).toBe(1);
    expect(meta?.checksums?.contentChecksums.workoutLogs).toBeTruthy();

    const loaded = await loadAllUserData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs).toHaveLength(1);
      expect(loaded.snapshot.workoutLogs[0].vaultClipId).toBe('vault_clip_99');
      expect(loaded.snapshot.workoutLogs[0].ownerId).toBe('local');
      expect(loaded.snapshot.workoutLogs[0].revision).toBe(1);
      expect(loaded.snapshot.equipmentInventory?.id).toBe('default');
    }
  });

  it('recovers cleanly after simulated mid-migration crash without creating duplicates', async () => {
    const legacyState: AppState = {
      ...createDefaultState(),
      schemaVersion: 2,
      workoutLogs: [
        {
          id: 'set_crash_1',
          clientToken: 'tok_crash_1',
          timestampIso: '2026-12-08T10:00:00.000Z',
          dateKey: '2026-12-08',
          exerciseId: 'barbell_squat',
          loadMode: 'bb_total',
          enteredWeightKg: 60,
          reps: 5,
          volumeKg: 300,
          estimated1RM: 70,
        },
      ],
    };
    const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(legacyState) });

    // Crash after copying, before verification completes
    const firstAttempt = await ensureMigratedToIndexedDB({
      storage,
      nowIso: '2026-12-09T00:00:00.000Z',
      simulateFailBeforeVerify: true,
    });
    expect(firstAttempt.status).toBe('failed');
    expect((await getMigrationMeta())?.status).toBe('copying');

    // Second launch completes idempotently and verifies cleanly
    const retry = await ensureMigratedToIndexedDB({
      storage,
      nowIso: '2026-12-09T00:01:00.000Z',
    });
    expect(retry.status).toBe('migrated');
    expect((await getMigrationMeta())?.status).toBe('verified');

    const loaded = await loadAllUserData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs).toHaveLength(1);
      expect(loaded.snapshot.workoutLogs[0].id).toBe('set_crash_1');
    }
  });

  it('treats IndexedDB as authoritative once verified so stale legacy localStorage never overwrites newer IDB records', async () => {
    const legacyState: AppState = {
      ...createDefaultState(),
      schemaVersion: 2,
      workoutLogs: [
        {
          id: 'set_1',
          clientToken: 'tok_1',
          timestampIso: '2026-12-08T10:00:00.000Z',
          dateKey: '2026-12-08',
          exerciseId: 'barbell_squat',
          loadMode: 'bb_total',
          enteredWeightKg: 60,
          reps: 5,
          volumeKg: 300,
          estimated1RM: 70,
        },
      ],
    };
    const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(legacyState) });

    await ensureMigratedToIndexedDB({ storage, nowIso: '2026-12-09T00:00:00.000Z' });

    // User logs a newer set in IndexedDB (while stale legacy localStorage still has only set_1)
    await putWorkoutLog({
      id: 'set_newer_2',
      clientToken: 'tok_newer_2',
      timestampIso: '2026-12-09T01:00:00.000Z',
      dateKey: '2026-12-09',
      exerciseId: 'barbell_squat',
      loadMode: 'bb_total',
      enteredWeightKg: 65,
      reps: 5,
      volumeKg: 325,
      estimated1RM: 75.83,
      ownerId: 'local',
      createdAtIso: '2026-12-09T01:00:00.000Z',
      updatedAtIso: '2026-12-09T01:00:00.000Z',
      revision: 1,
      deletedAtIso: null,
      schemaVersion: 3,
    });

    // Subsequent boot MUST NOT overwrite IndexedDB with stale legacy localStorage
    const rebootOutcome = await ensureMigratedToIndexedDB({
      storage,
      nowIso: '2026-12-09T02:00:00.000Z',
    });
    expect(rebootOutcome.status).toBe('already_verified');

    const loaded = await loadAllUserData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs).toHaveLength(2);
      expect(loaded.snapshot.workoutLogs.some((l) => l.id === 'set_newer_2')).toBe(true);
    }
  });

  it('serializes concurrent simultaneous migration calls safely (multi-tab guard)', async () => {
    const legacyState: AppState = {
      ...createDefaultState(),
      schemaVersion: 2,
      workoutLogs: [
        {
          id: 'set_conc_1',
          clientToken: 'tok_conc_1',
          timestampIso: '2026-12-08T10:00:00.000Z',
          dateKey: '2026-12-08',
          exerciseId: 'pushup',
          loadMode: 'bw_tiered',
          enteredWeightKg: 0,
          reps: 15,
          volumeKg: 0,
          estimated1RM: null,
        },
      ],
    };
    const storage = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(legacyState) });

    const [a, b, c] = await Promise.all([
      ensureMigratedToIndexedDB({ storage, nowIso: '2026-12-09T00:00:00.000Z' }),
      ensureMigratedToIndexedDB({ storage, nowIso: '2026-12-09T00:00:01.000Z' }),
      ensureMigratedToIndexedDB({ storage, nowIso: '2026-12-09T00:00:02.000Z' }),
    ]);

    expect([a.status, b.status, c.status]).toContain('migrated');
    expect(
      [a.status, b.status, c.status].every((s) => s === 'migrated' || s === 'already_verified'),
    ).toBe(true);

    const loaded = await loadAllUserData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.snapshot.workoutLogs).toHaveLength(1);
    }
  });

  it('detects content mutation even when record count and IDs remain unchanged', () => {
    const baseState = createDefaultState();
    const baseSnap = {
      workoutLogs: [
        {
          id: 's1',
          clientToken: 't1',
          timestampIso: '2026-12-09T00:00:00.000Z',
          dateKey: '2026-12-09',
          exerciseId: 'barbell_squat',
          loadMode: 'bb_total' as const,
          enteredWeightKg: 60,
          reps: 8,
          volumeKg: 480,
          estimated1RM: 76,
        },
      ],
      workoutSessions: [],
      activeDraft: null,
      mealLogs: [],
      mealPresets: baseState.meals.presets,
      customFoods: [],
      zeppEntries: [],
      customExercises: [],
      equipmentInventory: null,
      planConfig: baseState.plan,
      mealsConfig: {
        goal: baseState.meals.goal,
        activityMultiplier: baseState.meals.activityMultiplier,
        physioAge: baseState.meals.physioAge,
        physioSex: baseState.meals.physioSex,
        manualTargets: baseState.meals.manualTargets,
      },
      zeppConfig: {
        heightCm: baseState.zepp.heightCm,
        baselineEntryId: baseState.zepp.baselineEntryId,
      },
      backupStatus: { lastBackupAtIso: null, setsSinceBackup: 0 },
      savedWeights: { savedWeightsKg: [5, 10], lastUsedWeightsKg: {} },
      tombstones: [],
    };

    const c1 = computeSnapshotChecksums(baseSnap);
    const mutatedSnap = {
      ...baseSnap,
      workoutLogs: [{ ...baseSnap.workoutLogs[0], reps: 9 }],
    };
    const c2 = computeSnapshotChecksums(mutatedSnap);

    expect(c1.counts.workoutLogs).toBe(c2.counts.workoutLogs);
    expect(c1.idsChecksums.workoutLogs).toBe(c2.idsChecksums.workoutLogs);
    expect(c1.contentChecksums.workoutLogs).not.toBe(c2.contentChecksums.workoutLogs);
    expect(computeDeterministicChecksum({ b: 2, a: 1 })).toBe(
      computeDeterministicChecksum({ a: 1, b: 2 }),
    );
  });

  it('refuses to migrate corrupt legacy JSON and preserves raw snapshot untouched', async () => {
    const rawCorrupt = '{"schemaVersion":2, broken';
    const storage = createMemoryStorage({ [STORAGE_KEY]: rawCorrupt });

    const outcome = await ensureMigratedToIndexedDB({ storage });
    expect(outcome.status).toBe('corrupt_legacy');
    expect(outcome.recoveredFromCorruptData).toBe(true);
    expect(outcome.corruptRawSnapshot).toBe(rawCorrupt);
    expect(storage.getItem(STORAGE_KEY)).toBe(rawCorrupt);
    expect(await getMigrationMeta()).toBeNull();
  });

  it('maps legacy ownedToolIds and savedWeightsKg into EquipmentInventory', () => {
    const plan = {
      ...createDefaultState().plan,
      ownedToolIds: ['adjustable_dumbbells', 'pullup_bar', 'weight_bench', 'resistance_bands'],
    };
    const inv = buildEquipmentInventoryFromLegacyPlan(
      plan,
      [5, 10, 15],
      '2026-12-09T00:00:00.000Z',
    );
    expect(inv.id).toBe('default');
    expect(inv.items.find((i) => i.key === 'bodyweight')?.owned).toBe(true);
    expect(inv.items.find((i) => i.key === 'dumbbells')).toMatchObject({
      owned: true,
      availableWeightsKg: [5, 10, 15],
    });
    expect(inv.items.find((i) => i.key === 'pullup_bar')?.owned).toBe(true);
    expect(inv.items.find((i) => i.key === 'chair_or_bench')?.owned).toBe(true);
    expect(inv.items.find((i) => i.key === 'resistance_bands')?.owned).toBe(true);
    expect(inv.items.find((i) => i.key === 'barbells')?.owned).toBe(false);
  });
});
