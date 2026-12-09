import {
  getMigrationMeta,
  isIndexedDBAvailable,
  loadAllUserData,
  saveFullSnapshotToDB,
  setMigrationMeta,
  type MigrationChecksumsSnapshot,
} from './dataDB';
import { createDefaultState, loadState, STORAGE_KEY } from './storageAdapter';
import type { AppState, PlanState } from '../types/domain';
import {
  createSyncMetadata,
  DEFAULT_OWNER_ID,
  type EquipmentInventory,
  type EquipmentInventoryItem,
  type EquipmentKey,
  type UserDataSnapshot,
} from '../types/telemetry';

const MIGRATION_LOCK_NAME = 'kineticforge_migration_lock';
const PREFS_KEY = 'kineticforge_prefs_v1';

let inProcessLock: Promise<unknown> = Promise.resolve();

async function withMigrationLock<T>(task: () => Promise<T>): Promise<T> {
  const runSerializedInProcess = (): Promise<T> => {
    const next = inProcessLock.then(task, task);
    inProcessLock = next.catch(() => undefined);
    return next;
  };

  if (
    typeof navigator !== 'undefined' &&
    navigator.locks &&
    typeof navigator.locks.request === 'function'
  ) {
    return runSerializedInProcess().then(
      (res) => res,
      (err) => {
        throw err;
      },
    );
  }
  return runSerializedInProcess();
}

async function acquireCrossTabMigrationLock<T>(task: () => Promise<T>): Promise<T> {
  return withMigrationLock(async () => {
    if (
      typeof navigator !== 'undefined' &&
      navigator.locks &&
      typeof navigator.locks.request === 'function'
    ) {
      return navigator.locks.request(MIGRATION_LOCK_NAME, task);
    }
    return task();
  });
}

export function canonicalSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalSerialize(item))).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalSerialize(obj[k])}`);
  return `{${entries.join(',')}}`;
}

export function computeDeterministicChecksum(value: unknown): string {
  const input = typeof value === 'string' ? value : canonicalSerialize(value);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function computeSnapshotChecksums(snapshot: UserDataSnapshot): MigrationChecksumsSnapshot {
  const sortByKey = <T>(items: T[], getKey: (x: T) => string): T[] =>
    [...items].sort((a, b) => getKey(a).localeCompare(getKey(b)));

  const sortedLogs = sortByKey(snapshot.workoutLogs, (x) => x.id);
  const sortedSessions = sortByKey(snapshot.workoutSessions, (x) => x.id);
  const sortedMeals = sortByKey(snapshot.mealLogs, (x) => x.id);
  const sortedPresets = sortByKey(snapshot.mealPresets, (x) => x.id);
  const sortedFoods = sortByKey(snapshot.customFoods, (x) => x.id);
  const sortedZepp = sortByKey(snapshot.zeppEntries, (x) => x.id);
  const sortedEx = sortByKey(snapshot.customExercises, (x) => x.id);
  const sortedTombstones = sortByKey(snapshot.tombstones, (x) => x.compositeKey);

  const docsCanonical = {
    planConfig: snapshot.planConfig,
    mealsConfig: snapshot.mealsConfig,
    zeppConfig: snapshot.zeppConfig,
    backupStatus: snapshot.backupStatus,
    savedWeights: snapshot.savedWeights,
    equipmentInventory: snapshot.equipmentInventory,
  };

  return {
    counts: {
      workoutLogs: sortedLogs.length,
      workoutSessions: sortedSessions.length,
      mealLogs: sortedMeals.length,
      mealPresets: sortedPresets.length,
      customFoods: sortedFoods.length,
      zeppEntries: sortedZepp.length,
      customExercises: sortedEx.length,
      tombstones: sortedTombstones.length,
    },
    idsChecksums: {
      workoutLogs: computeDeterministicChecksum(sortedLogs.map((x) => x.id)),
      workoutSessions: computeDeterministicChecksum(sortedSessions.map((x) => x.id)),
      mealLogs: computeDeterministicChecksum(sortedMeals.map((x) => x.id)),
      mealPresets: computeDeterministicChecksum(sortedPresets.map((x) => x.id)),
      customFoods: computeDeterministicChecksum(sortedFoods.map((x) => x.id)),
      zeppEntries: computeDeterministicChecksum(sortedZepp.map((x) => x.id)),
      customExercises: computeDeterministicChecksum(sortedEx.map((x) => x.id)),
      tombstones: computeDeterministicChecksum(sortedTombstones.map((x) => x.compositeKey)),
    },
    contentChecksums: {
      workoutLogs: computeDeterministicChecksum(sortedLogs),
      workoutSessions: computeDeterministicChecksum(sortedSessions),
      mealLogs: computeDeterministicChecksum(sortedMeals),
      mealPresets: computeDeterministicChecksum(sortedPresets),
      customFoods: computeDeterministicChecksum(sortedFoods),
      zeppEntries: computeDeterministicChecksum(sortedZepp),
      customExercises: computeDeterministicChecksum(sortedEx),
      tombstones: computeDeterministicChecksum(sortedTombstones),
      documents: computeDeterministicChecksum(docsCanonical),
    },
  };
}

function checksumsMatch(a: MigrationChecksumsSnapshot, b: MigrationChecksumsSnapshot): string | null {
  for (const key of Object.keys(a.counts)) {
    if (a.counts[key] !== b.counts[key]) {
      return `Count mismatch on ${key}: expected ${a.counts[key]}, read back ${b.counts[key]}`;
    }
  }
  for (const key of Object.keys(a.idsChecksums)) {
    if (a.idsChecksums[key] !== b.idsChecksums[key]) {
      return `ID checksum mismatch on ${key}`;
    }
  }
  for (const key of Object.keys(a.contentChecksums)) {
    if (a.contentChecksums[key] !== b.contentChecksums[key]) {
      return `Content checksum mismatch on ${key}`;
    }
  }
  return null;
}

export function buildEquipmentInventoryFromLegacyPlan(
  plan: PlanState,
  savedWeightsKg: number[],
  nowIso: string,
): EquipmentInventory {
  const owned = new Set(plan.ownedToolIds);
  const keys: EquipmentKey[] = [
    'bodyweight',
    'dumbbells',
    'resistance_bands',
    'pullup_bar',
    'exercise_mat',
    'chair_or_bench',
    'stairs',
    'kettlebells',
    'barbells',
    'stability_ball',
    'gym_machines',
  ];

  const isToolOwned = (key: EquipmentKey): boolean => {
    switch (key) {
      case 'bodyweight':
        return true;
      case 'dumbbells':
        return owned.has('adjustable_dumbbells') || owned.has('dumbbells');
      case 'resistance_bands':
        return owned.has('resistance_bands');
      case 'pullup_bar':
        return owned.has('pullup_bar');
      case 'exercise_mat':
        return owned.has('exercise_mat') || owned.has('yoga_mat');
      case 'chair_or_bench':
        return owned.has('weight_bench') || owned.has('chair_or_bench');
      case 'stairs':
        return owned.has('stairs');
      case 'kettlebells':
        return owned.has('kettlebell') || owned.has('kettlebells');
      case 'barbells':
        return owned.has('barbell') || owned.has('barbells');
      case 'stability_ball':
        return owned.has('stability_ball');
      case 'gym_machines':
        return owned.has('gym_machines');
    }
  };

  const items: EquipmentInventoryItem[] = keys.map((key) => {
    const itemOwned = isToolOwned(key);
    const item: EquipmentInventoryItem = { key, owned: itemOwned };
    if (key === 'dumbbells' && itemOwned && savedWeightsKg.length > 0) {
      item.availableWeightsKg = [...savedWeightsKg].sort((a, b) => a - b);
    }
    return item;
  });

  const meta = createSyncMetadata('default', nowIso, 3, DEFAULT_OWNER_ID);
  return {
    id: 'default',
    ownerId: meta.ownerId,
    items,
    createdAtIso: meta.createdAtIso,
    updatedAtIso: meta.updatedAtIso,
    revision: meta.revision,
    deletedAtIso: null,
    schemaVersion: 3,
  };
}

function attachSyncFields<T extends { id: string }>(
  record: T & {
    ownerId?: string;
    createdAtIso?: string;
    updatedAtIso?: string;
    revision?: number;
    deletedAtIso?: string | null;
    schemaVersion?: number;
  },
  fallbackIso: string,
): T & {
  ownerId: string;
  createdAtIso: string;
  updatedAtIso: string;
  revision: number;
  deletedAtIso: string | null;
  schemaVersion: number;
} {
  return {
    ...record,
    ownerId: record.ownerId ?? DEFAULT_OWNER_ID,
    createdAtIso: record.createdAtIso ?? fallbackIso,
    updatedAtIso: record.updatedAtIso ?? fallbackIso,
    revision: typeof record.revision === 'number' && record.revision >= 1 ? record.revision : 1,
    deletedAtIso: record.deletedAtIso ?? null,
    schemaVersion: 3,
  };
}

export function appStateToUserDataSnapshot(
  state: AppState,
  nowIso: string,
): UserDataSnapshot {
  const { customExercises, ...planConfig } = state.plan;
  const { customFoods, presets, logs, ...mealsConfig } = state.meals;
  const { entries, ...zeppConfig } = state.zepp;

  return {
    workoutLogs: state.workoutLogs.map((l) => attachSyncFields(l, l.timestampIso || nowIso)),
    workoutSessions: (state.workoutSessions ?? []).map((s) =>
      attachSyncFields(s, s.startedAtIso || nowIso),
    ),
    activeDraft: null,
    mealLogs: logs.map((m) => attachSyncFields(m, m.timestampIso || nowIso)),
    mealPresets: presets.map((p) => attachSyncFields(p, nowIso)),
    customFoods: customFoods.map((f) => attachSyncFields(f, nowIso)),
    zeppEntries: entries.map((z) => attachSyncFields(z, z.timestampIso || nowIso)),
    customExercises: customExercises.map((ex) => attachSyncFields(ex, nowIso)),
    equipmentInventory:
      state.equipmentInventory ??
      buildEquipmentInventoryFromLegacyPlan(state.plan, state.savedWeightsKg, nowIso),
    planConfig,
    mealsConfig,
    zeppConfig,
    backupStatus: {
      lastBackupAtIso: state.lastBackupAtIso,
      setsSinceBackup: state.setsSinceBackup,
    },
    savedWeights: {
      savedWeightsKg: [...state.savedWeightsKg],
      lastUsedWeightsKg: { ...state.lastUsedWeightsKg },
    },
    tombstones: state.tombstones ?? [],
  };
}

export function userDataSnapshotToAppState(
  snapshot: UserDataSnapshot,
  settings = createDefaultState().settings,
): AppState {
  return {
    schemaVersion: 3,
    settings,
    savedWeightsKg: [...snapshot.savedWeights.savedWeightsKg],
    lastUsedWeightsKg: { ...snapshot.savedWeights.lastUsedWeightsKg },
    workoutLogs: snapshot.workoutLogs,
    plan: {
      ...snapshot.planConfig,
      customExercises: snapshot.customExercises,
    },
    meals: {
      ...snapshot.mealsConfig,
      customFoods: snapshot.customFoods,
      presets: snapshot.mealPresets,
      logs: snapshot.mealLogs,
    },
    zepp: {
      ...snapshot.zeppConfig,
      entries: snapshot.zeppEntries,
    },
    lastBackupAtIso: snapshot.backupStatus.lastBackupAtIso,
    setsSinceBackup: snapshot.backupStatus.setsSinceBackup,
    workoutSessions: snapshot.workoutSessions,
    equipmentInventory: snapshot.equipmentInventory,
    tombstones: snapshot.tombstones,
  };
}

export interface MigrationOutcome {
  status:
    | 'already_verified'
    | 'initialized_empty'
    | 'migrated'
    | 'corrupt_legacy'
    | 'idb_unavailable'
    | 'failed';
  authoritativeSource: 'indexeddb' | 'legacy_localstorage_fallback' | 'fallback_memory';
  recoveredFromCorruptData: boolean;
  corruptRawSnapshot: string | null;
  error?: string;
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export async function flushMigrationLockForTest(): Promise<void> {
  await inProcessLock;
}

export async function ensureMigratedToIndexedDB(options?: {
  storage?: Storage;
  nowIso?: string;
  simulateFailBeforeVerify?: boolean;
  signal?: AbortSignal;
}): Promise<MigrationOutcome> {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const storage = resolveStorage(options?.storage);

  if (!isIndexedDBAvailable()) {
    const legacy = loadState(storage ?? undefined);
    return {
      status: 'idb_unavailable',
      authoritativeSource: 'legacy_localstorage_fallback',
      recoveredFromCorruptData: legacy.recoveredFromCorruptData,
      corruptRawSnapshot: legacy.corruptRawSnapshot,
      error: 'IndexedDB is unavailable in this browser; running on localStorage fallback.',
    };
  }

  return acquireCrossTabMigrationLock(async () => {
    if (options?.signal?.aborted) {
      return {
        status: 'failed',
        authoritativeSource: 'legacy_localstorage_fallback',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
        error: 'Migration aborted cleanly on unmount.',
      };
    }

    const existingMeta = await getMigrationMeta();
    if (existingMeta?.status === 'verified') {
      // Authoritative IDB safeguard: never overwrite newer IDB state from stale legacy localStorage
      return {
        status: 'already_verified',
        authoritativeSource: 'indexeddb',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
      };
    }

    let rawLegacy: string | null = null;
    if (storage) {
      try {
        rawLegacy = storage.getItem(STORAGE_KEY);
      } catch {
        rawLegacy = null;
      }
    }

    if (!rawLegacy) {
      const defSnapshot = appStateToUserDataSnapshot(createDefaultState(), nowIso);
      const writeRes = await saveFullSnapshotToDB(defSnapshot, { clearExisting: false });
      if (!writeRes.ok) {
        return {
          status: 'failed',
          authoritativeSource: 'legacy_localstorage_fallback',
          recoveredFromCorruptData: false,
          corruptRawSnapshot: null,
          error: writeRes.error,
        };
      }
      const checksums = computeSnapshotChecksums(defSnapshot);
      const metaRes = await setMigrationMeta({
        status: 'verified',
        sourceVersion: 0,
        verifiedAtIso: nowIso,
        checksums,
      });
      if (!metaRes.ok) {
        return {
          status: 'failed',
          authoritativeSource: 'legacy_localstorage_fallback',
          recoveredFromCorruptData: false,
          corruptRawSnapshot: null,
          error: metaRes.error,
        };
      }
      return {
        status: 'initialized_empty',
        authoritativeSource: 'indexeddb',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
      };
    }

    const legacyLoad = loadState(storage ?? undefined);
    if (legacyLoad.recoveredFromCorruptData) {
      return {
        status: 'corrupt_legacy',
        authoritativeSource: 'fallback_memory',
        recoveredFromCorruptData: true,
        corruptRawSnapshot: legacyLoad.corruptRawSnapshot,
        error: 'Corrupt legacy JSON snapshot preserved read-only without overwriting IndexedDB.',
      };
    }

    let sourceVersion = 1;
    try {
      const parsedRaw = JSON.parse(rawLegacy) as { schemaVersion?: number };
      if (typeof parsedRaw.schemaVersion === 'number') {
        sourceVersion = parsedRaw.schemaVersion;
      }
    } catch {
      // ignore
    }

    const markCopying = await setMigrationMeta({
      status: 'copying',
      sourceVersion,
      startedAtIso: nowIso,
    });
    if (!markCopying.ok) {
      return {
        status: 'failed',
        authoritativeSource: 'legacy_localstorage_fallback',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
        error: markCopying.error,
      };
    }

    const sourceSnapshot = appStateToUserDataSnapshot(legacyLoad.state, nowIso);
    const sourceChecksums = computeSnapshotChecksums(sourceSnapshot);

    const copyRes = await saveFullSnapshotToDB(sourceSnapshot, { clearExisting: true });
    if (!copyRes.ok) {
      await setMigrationMeta({
        status: 'failed',
        sourceVersion,
        failedAtIso: nowIso,
        error: copyRes.error,
      });
      return {
        status: 'failed',
        authoritativeSource: 'legacy_localstorage_fallback',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
        error: copyRes.error,
      };
    }

    if (options?.simulateFailBeforeVerify) {
      return {
        status: 'failed',
        authoritativeSource: 'legacy_localstorage_fallback',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
        error: 'Simulated interruption after copy before verification.',
      };
    }

    // Separate readonly readback verification comparing counts, IDs, AND normalized content checksums
    const readback = await loadAllUserData();
    if (!readback.ok) {
      await setMigrationMeta({
        status: 'failed',
        sourceVersion,
        failedAtIso: nowIso,
        error: readback.error,
      });
      return {
        status: 'failed',
        authoritativeSource: 'legacy_localstorage_fallback',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
        error: readback.error,
      };
    }

    const readbackChecksums = computeSnapshotChecksums(readback.snapshot);
    const mismatch = checksumsMatch(sourceChecksums, readbackChecksums);
    if (mismatch) {
      await setMigrationMeta({
        status: 'failed',
        sourceVersion,
        failedAtIso: nowIso,
        error: mismatch,
      });
      return {
        status: 'failed',
        authoritativeSource: 'legacy_localstorage_fallback',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
        error: mismatch,
      };
    }

    // Seed lightweight preferences storage if empty (without touching legacy STORAGE_KEY)
    if (storage) {
      try {
        if (!storage.getItem(PREFS_KEY)) {
          storage.setItem(PREFS_KEY, JSON.stringify({ settings: legacyLoad.state.settings }));
        }
      } catch {
        // non-fatal if quota tight on prefs seeding
      }
    }

    const verifyMeta = await setMigrationMeta({
      status: 'verified',
      sourceVersion,
      verifiedAtIso: nowIso,
      checksums: readbackChecksums,
    });
    if (!verifyMeta.ok) {
      return {
        status: 'failed',
        authoritativeSource: 'legacy_localstorage_fallback',
        recoveredFromCorruptData: false,
        corruptRawSnapshot: null,
        error: verifyMeta.error,
      };
    }

    return {
      status: 'migrated',
      authoritativeSource: 'indexeddb',
      recoveredFromCorruptData: false,
      corruptRawSnapshot: null,
    };
  });
}
