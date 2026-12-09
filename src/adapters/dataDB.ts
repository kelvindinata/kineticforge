import { createDefaultPlanState } from '../engines/planEngine';
import { createDefaultMealsState, createDefaultZeppState } from './storageAdapter';
import type {
  BodyMetricEntry,
  CustomExercise,
  FoodEntry,
  MealLogEntry,
  MealPreset,
  WorkoutSetLog,
} from '../types/domain';
import {
  DEFAULT_OWNER_ID,
  type ActiveSessionDraft,
  type BackupStatusDoc,
  type EquipmentInventory,
  type MealsConfigDoc,
  type PlanConfigDoc,
  type SavedWeightsDoc,
  type SyncTombstone,
  type UserDataSnapshot,
  type WorkoutSessionRecord,
  type ZeppConfigDoc,
} from '../types/telemetry';

export const DATA_DB_NAME = 'kineticforge_data_v1';
export const DATA_DB_VERSION = 1;

export const DATA_STORES = {
  workoutLogs: 'workoutLogs',
  workoutSessions: 'workoutSessions',
  activeDrafts: 'activeDrafts',
  mealLogs: 'mealLogs',
  mealPresets: 'mealPresets',
  customFoods: 'customFoods',
  zeppEntries: 'zeppEntries',
  customExercises: 'customExercises',
  equipmentInventory: 'equipmentInventory',
  documents: 'documents',
  tombstones: 'tombstones',
  meta: 'meta',
} as const;

export const DOC_KEYS = {
  planConfig: 'planConfig',
  mealsConfig: 'mealsConfig',
  zeppConfig: 'zeppConfig',
  backupStatus: 'backupStatus',
  savedWeights: 'savedWeights',
} as const;

export interface MigrationChecksumsSnapshot {
  counts: Record<string, number>;
  idsChecksums: Record<string, string>;
  contentChecksums: Record<string, string>;
}

export interface MigrationMeta {
  status: 'copying' | 'verified' | 'failed';
  sourceVersion: number;
  startedAtIso?: string;
  verifiedAtIso?: string;
  failedAtIso?: string;
  error?: string;
  checksums?: MigrationChecksumsSnapshot;
}

export type DBWriteResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      isQuotaError?: boolean;
      isUnavailable?: boolean;
      isBlocked?: boolean;
    };

export type DataDBLoadResult =
  | { ok: true; snapshot: UserDataSnapshot }
  | {
      ok: false;
      error: string;
      isUnavailable?: boolean;
      isBlocked?: boolean;
    };

class DatabaseUnavailableError extends Error {
  readonly isUnavailable = true;
  constructor(message = 'IndexedDB is unavailable in this browser environment.') {
    super(message);
    this.name = 'DatabaseUnavailableError';
  }
}

class DatabaseBlockedError extends Error {
  readonly isBlocked = true;
  constructor(
    message = 'Database upgrade is blocked by another open KineticForge tab. Close extra tabs and retry.',
  ) {
    super(message);
    this.name = 'DatabaseBlockedError';
  }
}

export function isIndexedDBAvailable(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function classifyDBError(err: unknown): {
  error: string;
  isQuotaError: boolean;
  isUnavailable: boolean;
  isBlocked: boolean;
} {
  const name = err instanceof Error ? err.name : '';
  const message = err instanceof Error ? err.message : String(err);
  const isUnavailable =
    err instanceof DatabaseUnavailableError ||
    name === 'DatabaseUnavailableError' ||
    /indexeddb.*unavailable/i.test(message);
  const isBlocked = err instanceof DatabaseBlockedError || name === 'DatabaseBlockedError';
  const isQuotaError = name === 'QuotaExceededError' || /quota/i.test(message);
  return {
    error: isQuotaError
      ? 'Device storage quota exceeded while saving workout data.'
      : isBlocked
        ? 'Database upgrade blocked by another tab.'
        : isUnavailable
          ? 'IndexedDB storage is unavailable (private mode or restricted browser).'
          : message,
    isQuotaError,
    isUnavailable,
    isBlocked,
  };
}

function createEmptySnapshot(): UserDataSnapshot {
  const planDef = createDefaultPlanState();
  const mealsDef = createDefaultMealsState();
  const zeppDef = createDefaultZeppState();
  const { customExercises, ...planConfig } = planDef;
  const { customFoods, presets, logs, ...mealsConfig } = mealsDef;
  const { entries, ...zeppConfig } = zeppDef;

  return {
    workoutLogs: [],
    workoutSessions: [],
    activeDraft: null,
    mealLogs: logs,
    mealPresets: presets,
    customFoods,
    zeppEntries: entries,
    customExercises,
    equipmentInventory: null,
    planConfig,
    mealsConfig,
    zeppConfig,
    backupStatus: { lastBackupAtIso: null, setsSinceBackup: 0 },
    savedWeights: { savedWeightsKg: [2, 5, 10, 15, 20], lastUsedWeightsKg: {} },
    tombstones: [],
  };
}

export function openDataDB(options?: { blockedTimeoutMs?: number }): Promise<IDBDatabase> {
  const blockedTimeoutMs = options?.blockedTimeoutMs ?? 3000;
  return new Promise((resolve, reject) => {
    if (!isIndexedDBAvailable()) {
      reject(new DatabaseUnavailableError());
      return;
    }

    let settled = false;
    let blockedTimer: ReturnType<typeof setTimeout> | null = null;
    const clearBlockedTimer = () => {
      if (blockedTimer !== null) {
        clearTimeout(blockedTimer);
        blockedTimer = null;
      }
    };

    const req = indexedDB.open(DATA_DB_NAME, DATA_DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DATA_STORES.workoutLogs)) {
        const s = db.createObjectStore(DATA_STORES.workoutLogs, { keyPath: 'id' });
        s.createIndex('dateKey', 'dateKey', { unique: false });
        s.createIndex('sessionId', 'sessionId', { unique: false });
        s.createIndex('updatedAtIso', 'updatedAtIso', { unique: false });
        s.createIndex('clientToken', 'clientToken', { unique: true });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.workoutSessions)) {
        const s = db.createObjectStore(DATA_STORES.workoutSessions, { keyPath: 'id' });
        s.createIndex('dateKey', 'dateKey', { unique: false });
        s.createIndex('startedAtIso', 'startedAtIso', { unique: false });
        s.createIndex('updatedAtIso', 'updatedAtIso', { unique: false });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.activeDrafts)) {
        db.createObjectStore(DATA_STORES.activeDrafts, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.mealLogs)) {
        const s = db.createObjectStore(DATA_STORES.mealLogs, { keyPath: 'id' });
        s.createIndex('dateKey', 'dateKey', { unique: false });
        s.createIndex('updatedAtIso', 'updatedAtIso', { unique: false });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.mealPresets)) {
        const s = db.createObjectStore(DATA_STORES.mealPresets, { keyPath: 'id' });
        s.createIndex('updatedAtIso', 'updatedAtIso', { unique: false });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.customFoods)) {
        const s = db.createObjectStore(DATA_STORES.customFoods, { keyPath: 'id' });
        s.createIndex('updatedAtIso', 'updatedAtIso', { unique: false });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.zeppEntries)) {
        const s = db.createObjectStore(DATA_STORES.zeppEntries, { keyPath: 'id' });
        s.createIndex('dateKey', 'dateKey', { unique: false });
        s.createIndex('updatedAtIso', 'updatedAtIso', { unique: false });
        s.createIndex('recordKey', 'recordKey', { unique: true });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.customExercises)) {
        const s = db.createObjectStore(DATA_STORES.customExercises, { keyPath: 'id' });
        s.createIndex('updatedAtIso', 'updatedAtIso', { unique: false });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.equipmentInventory)) {
        db.createObjectStore(DATA_STORES.equipmentInventory, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.documents)) {
        db.createObjectStore(DATA_STORES.documents, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.tombstones)) {
        const s = db.createObjectStore(DATA_STORES.tombstones, { keyPath: 'compositeKey' });
        s.createIndex('deletedAtIso', 'deletedAtIso', { unique: false });
        s.createIndex('storeName', 'storeName', { unique: false });
      }
      if (!db.objectStoreNames.contains(DATA_STORES.meta)) {
        db.createObjectStore(DATA_STORES.meta, { keyPath: 'key' });
      }
    };

    req.onblocked = () => {
      if (settled) return;
      blockedTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new DatabaseBlockedError());
      }, blockedTimeoutMs);
    };

    req.onsuccess = () => {
      clearBlockedTimer();
      const db = req.result;
      db.onversionchange = () => {
        try {
          db.close();
        } catch {
          // ignore
        }
      };
      if (settled) {
        try {
          db.close();
        } catch {
          // ignore
        }
        return;
      }
      settled = true;
      resolve(db);
    };

    req.onerror = () => {
      clearBlockedTimer();
      if (settled) return;
      settled = true;
      reject(req.error ?? new Error('Failed to open kineticforge_data_v1 IndexedDB.'));
    };
  });
}

function requestToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

function awaitTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

async function runWriteTx(
  storeNames: string | string[],
  fn: (tx: IDBTransaction) => void | Promise<void>,
): Promise<DBWriteResult> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDataDB();
    try {
      await navigator.storage?.persist?.();
    } catch {
      // ignore non-critical storage.persist failures
    }
    const tx = db.transaction(storeNames, 'readwrite');
    const completion = awaitTx(tx);
    // Observe completion immediately, including aborts during synchronous setup.
    void completion.catch(() => undefined);
    try {
      await fn(tx);
    } catch (err) {
      try { tx.abort(); } catch { /* already finished */ }
      await completion.catch(() => undefined);
      throw err;
    }
    await completion;
    return { ok: true };
  } catch (err) {
    return { ok: false, ...classifyDBError(err) };
  } finally {
    db?.close();
  }
}

export async function loadAllUserData(): Promise<DataDBLoadResult> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDataDB();
    const storeList = [
      DATA_STORES.workoutLogs,
      DATA_STORES.workoutSessions,
      DATA_STORES.activeDrafts,
      DATA_STORES.mealLogs,
      DATA_STORES.mealPresets,
      DATA_STORES.customFoods,
      DATA_STORES.zeppEntries,
      DATA_STORES.customExercises,
      DATA_STORES.equipmentInventory,
      DATA_STORES.documents,
      DATA_STORES.tombstones,
    ];
    const tx = db.transaction(storeList, 'readonly');

    const [
      workoutLogs,
      workoutSessions,
      drafts,
      mealLogs,
      mealPresets,
      customFoods,
      zeppEntries,
      customExercises,
      equipmentList,
      documentsList,
      tombstones,
    ] = await Promise.all([
      requestToPromise(tx.objectStore(DATA_STORES.workoutLogs).getAll() as IDBRequest<WorkoutSetLog[]>),
      requestToPromise(
        tx.objectStore(DATA_STORES.workoutSessions).getAll() as IDBRequest<WorkoutSessionRecord[]>,
      ),
      requestToPromise(
        tx.objectStore(DATA_STORES.activeDrafts).getAll() as IDBRequest<ActiveSessionDraft[]>,
      ),
      requestToPromise(tx.objectStore(DATA_STORES.mealLogs).getAll() as IDBRequest<MealLogEntry[]>),
      requestToPromise(tx.objectStore(DATA_STORES.mealPresets).getAll() as IDBRequest<MealPreset[]>),
      requestToPromise(tx.objectStore(DATA_STORES.customFoods).getAll() as IDBRequest<FoodEntry[]>),
      requestToPromise(
        tx.objectStore(DATA_STORES.zeppEntries).getAll() as IDBRequest<BodyMetricEntry[]>,
      ),
      requestToPromise(
        tx.objectStore(DATA_STORES.customExercises).getAll() as IDBRequest<CustomExercise[]>,
      ),
      requestToPromise(
        tx.objectStore(DATA_STORES.equipmentInventory).getAll() as IDBRequest<EquipmentInventory[]>,
      ),
      requestToPromise(
        tx.objectStore(DATA_STORES.documents).getAll() as IDBRequest<
          Array<{ key: string; value: unknown }>
        >,
      ),
      requestToPromise(tx.objectStore(DATA_STORES.tombstones).getAll() as IDBRequest<SyncTombstone[]>),
    ]);

    await awaitTx(tx);

    const defaults = createEmptySnapshot();
    const docMap = new Map(documentsList.map((d) => [d.key, d.value]));

    workoutLogs.sort((a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso));
    workoutSessions.sort((a, b) => Date.parse(b.startedAtIso) - Date.parse(a.startedAtIso));
    mealLogs.sort((a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso));
    zeppEntries.sort((a, b) => Date.parse(b.timestampIso) - Date.parse(a.timestampIso));

    const snapshot: UserDataSnapshot = {
      workoutLogs,
      workoutSessions,
      activeDraft: drafts.find((d) => d.id === 'current') ?? null,
      mealLogs,
      mealPresets: mealPresets.length > 0 ? mealPresets : defaults.mealPresets,
      customFoods,
      zeppEntries,
      customExercises,
      equipmentInventory: equipmentList.find((e) => e.id === 'default') ?? null,
      planConfig: (docMap.get(DOC_KEYS.planConfig) as PlanConfigDoc | undefined) ?? defaults.planConfig,
      mealsConfig:
        (docMap.get(DOC_KEYS.mealsConfig) as MealsConfigDoc | undefined) ?? defaults.mealsConfig,
      zeppConfig: (docMap.get(DOC_KEYS.zeppConfig) as ZeppConfigDoc | undefined) ?? defaults.zeppConfig,
      backupStatus:
        (docMap.get(DOC_KEYS.backupStatus) as BackupStatusDoc | undefined) ?? defaults.backupStatus,
      savedWeights:
        (docMap.get(DOC_KEYS.savedWeights) as SavedWeightsDoc | undefined) ?? defaults.savedWeights,
      tombstones,
    };

    return { ok: true, snapshot };
  } catch (err) {
    const info = classifyDBError(err);
    return {
      ok: false,
      error: info.error,
      isUnavailable: info.isUnavailable,
      isBlocked: info.isBlocked,
    };
  } finally {
    db?.close();
  }
}

export async function saveFullSnapshotToDB(
  snapshot: UserDataSnapshot,
  options?: { clearExisting?: boolean },
): Promise<DBWriteResult> {
  const clearExisting = options?.clearExisting ?? false;
  const stores = [
    DATA_STORES.workoutLogs,
    DATA_STORES.workoutSessions,
    DATA_STORES.activeDrafts,
    DATA_STORES.mealLogs,
    DATA_STORES.mealPresets,
    DATA_STORES.customFoods,
    DATA_STORES.zeppEntries,
    DATA_STORES.customExercises,
    DATA_STORES.equipmentInventory,
    DATA_STORES.documents,
    DATA_STORES.tombstones,
  ];

  return runWriteTx(stores, (tx) => {
    if (clearExisting) {
      for (const name of stores) {
        tx.objectStore(name).clear();
      }
    }

    const logStore = tx.objectStore(DATA_STORES.workoutLogs);
    const seenTokens = new Set<string>();
    for (const log of snapshot.workoutLogs) {
      if (seenTokens.has(log.clientToken)) continue;
      seenTokens.add(log.clientToken);
      logStore.put(log);
    }

    const sessStore = tx.objectStore(DATA_STORES.workoutSessions);
    for (const sess of snapshot.workoutSessions) {
      sessStore.put(sess);
    }

    const draftStore = tx.objectStore(DATA_STORES.activeDrafts);
    if (snapshot.activeDraft) {
      draftStore.put(snapshot.activeDraft);
    }

    const mealLogStore = tx.objectStore(DATA_STORES.mealLogs);
    for (const m of snapshot.mealLogs) mealLogStore.put(m);

    const presetStore = tx.objectStore(DATA_STORES.mealPresets);
    for (const p of snapshot.mealPresets) presetStore.put(p);

    const foodStore = tx.objectStore(DATA_STORES.customFoods);
    for (const f of snapshot.customFoods) foodStore.put(f);

    const zeppStore = tx.objectStore(DATA_STORES.zeppEntries);
    const seenRecordKeys = new Set<string>();
    for (const z of snapshot.zeppEntries) {
      if (seenRecordKeys.has(z.recordKey)) continue;
      seenRecordKeys.add(z.recordKey);
      zeppStore.put(z);
    }

    const customExStore = tx.objectStore(DATA_STORES.customExercises);
    for (const ex of snapshot.customExercises) customExStore.put(ex);

    if (snapshot.equipmentInventory) {
      tx.objectStore(DATA_STORES.equipmentInventory).put(snapshot.equipmentInventory);
    }

    const docStore = tx.objectStore(DATA_STORES.documents);
    docStore.put({ key: DOC_KEYS.planConfig, value: snapshot.planConfig });
    docStore.put({ key: DOC_KEYS.mealsConfig, value: snapshot.mealsConfig });
    docStore.put({ key: DOC_KEYS.zeppConfig, value: snapshot.zeppConfig });
    docStore.put({ key: DOC_KEYS.backupStatus, value: snapshot.backupStatus });
    docStore.put({ key: DOC_KEYS.savedWeights, value: snapshot.savedWeights });

    const tombStore = tx.objectStore(DATA_STORES.tombstones);
    for (const t of snapshot.tombstones) tombStore.put(t);
  });
}

/**
 * Upserts a workout set log idempotently by `clientToken`.
 * If `clientToken` already exists under another ID (e.g., retry after a partial crash),
 * preserves the canonical existing row instead of failing with a unique index ConstraintError.
 */
export type WorkoutCommitResult =
  | { ok: true; record: WorkoutSetLog; duplicateIgnored: boolean; savedWeights: SavedWeightsDoc; backupStatus: BackupStatusDoc }
  | Extract<DBWriteResult, { ok: false }>;

/** Commit a new set and its bookkeeping together. Retries return the stored canonical row. */
export async function commitWorkoutLog(
  log: WorkoutSetLog,
  defaults: { savedWeights: SavedWeightsDoc; backupStatus: BackupStatusDoc },
): Promise<WorkoutCommitResult> {
  let record = log;
  let duplicateIgnored = false;
  let savedWeights = defaults.savedWeights;
  let backupStatus = defaults.backupStatus;
  const result = await runWriteTx([DATA_STORES.workoutLogs, DATA_STORES.documents], (tx) => {
    const logs = tx.objectStore(DATA_STORES.workoutLogs);
    const docs = tx.objectStore(DATA_STORES.documents);
    const lookup = logs.index('clientToken').get(log.clientToken);
    const weights = docs.get(DOC_KEYS.savedWeights);
    const backup = docs.get(DOC_KEYS.backupStatus);
    let pending = 3;
    const finish = () => {
      if (--pending !== 0) return;
      const existing = lookup.result as WorkoutSetLog | undefined;
      savedWeights = (weights.result?.value as SavedWeightsDoc | undefined) ?? defaults.savedWeights;
      backupStatus = (backup.result?.value as BackupStatusDoc | undefined) ?? defaults.backupStatus;
      if (existing) {
        record = existing;
        duplicateIgnored = true;
        return;
      }
      savedWeights = {
        ...savedWeights,
        lastUsedWeightsKg: { ...savedWeights.lastUsedWeightsKg, [log.exerciseId]: log.enteredWeightKg },
      };
      backupStatus = { ...backupStatus, setsSinceBackup: backupStatus.setsSinceBackup + 1 };
      // add rather than put: an unrelated ID collision must abort rather than overwrite.
      logs.add(log);
      docs.put({ key: DOC_KEYS.savedWeights, value: savedWeights });
      docs.put({ key: DOC_KEYS.backupStatus, value: backupStatus });
    };
    lookup.onsuccess = finish;
    weights.onsuccess = finish;
    backup.onsuccess = finish;
  });
  if (!result.ok) return result;
  return { ok: true, record, duplicateIgnored, savedWeights, backupStatus };
}

export async function putWorkoutLog(log: WorkoutSetLog): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.workoutLogs, (tx) => {
    const store = tx.objectStore(DATA_STORES.workoutLogs);
    const tokenIndex = store.index('clientToken');
    const lookup = tokenIndex.get(log.clientToken);
    lookup.onsuccess = () => {
      const existingByToken = lookup.result as WorkoutSetLog | undefined;
      if (existingByToken && existingByToken.id !== log.id) {
        return; // Idempotent no-op for duplicate clientToken retry
      }
      store.put(log);
    };
  });
}

async function deleteWithTombstone(
  storeName: string,
  id: string,
  nowIso: string,
): Promise<DBWriteResult> {
  return runWriteTx([storeName, DATA_STORES.tombstones], (tx) => {
    const store = tx.objectStore(storeName);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const existing = getReq.result as { ownerId?: string; revision?: number } | undefined;
      const nextRevision =
        typeof existing?.revision === 'number' && existing.revision >= 1 ? existing.revision + 1 : 1;
      store.delete(id);
      const tombstone: SyncTombstone = {
        compositeKey: `${storeName}:${id}`,
        id,
        storeName,
        ownerId: existing?.ownerId ?? DEFAULT_OWNER_ID,
        revision: nextRevision,
        deletedAtIso: nowIso,
      };
      tx.objectStore(DATA_STORES.tombstones).put(tombstone);
    };
  });
}

export function deleteWorkoutLogWithTombstone(id: string, nowIso: string): Promise<DBWriteResult> {
  return deleteWithTombstone(DATA_STORES.workoutLogs, id, nowIso);
}

export async function putWorkoutSession(session: WorkoutSessionRecord): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.workoutSessions, (tx) => {
    tx.objectStore(DATA_STORES.workoutSessions).put(session);
  });
}

export async function saveActiveSessionDraft(
  draft: ActiveSessionDraft | null,
): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.activeDrafts, (tx) => {
    const store = tx.objectStore(DATA_STORES.activeDrafts);
    if (draft) {
      store.put({ ...draft, id: 'current' });
    } else {
      store.delete('current');
    }
  });
}

export async function loadActiveSessionDraft(): Promise<ActiveSessionDraft | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDataDB();
    const tx = db.transaction(DATA_STORES.activeDrafts, 'readonly');
    const draft = (await requestToPromise(
      tx.objectStore(DATA_STORES.activeDrafts).get('current'),
    )) as ActiveSessionDraft | undefined;
    await awaitTx(tx);
    return draft ?? null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function putMealLog(entry: MealLogEntry): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.mealLogs, (tx) => {
    tx.objectStore(DATA_STORES.mealLogs).put(entry);
  });
}

export function deleteMealLogWithTombstone(id: string, nowIso: string): Promise<DBWriteResult> {
  return deleteWithTombstone(DATA_STORES.mealLogs, id, nowIso);
}

export async function putMealPreset(preset: MealPreset): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.mealPresets, (tx) => {
    tx.objectStore(DATA_STORES.mealPresets).put(preset);
  });
}

export function deleteMealPresetWithTombstone(id: string, nowIso: string): Promise<DBWriteResult> {
  return deleteWithTombstone(DATA_STORES.mealPresets, id, nowIso);
}

export async function putCustomFood(food: FoodEntry): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.customFoods, (tx) => {
    tx.objectStore(DATA_STORES.customFoods).put(food);
  });
}

export async function upsertBodyMetrics(entries: BodyMetricEntry[]): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.zeppEntries, (tx) => {
    const store = tx.objectStore(DATA_STORES.zeppEntries);
    const keyIndex = store.index('recordKey');
    for (const entry of entries) {
      const req = keyIndex.get(entry.recordKey);
      req.onsuccess = () => {
        if (!req.result) {
          store.put(entry);
        }
      };
    }
  });
}

export async function putCustomExercise(ex: CustomExercise): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.customExercises, (tx) => {
    tx.objectStore(DATA_STORES.customExercises).put(ex);
  });
}

export async function saveEquipmentInventory(inv: EquipmentInventory): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.equipmentInventory, (tx) => {
    tx.objectStore(DATA_STORES.equipmentInventory).put(inv);
  });
}

export async function saveDocuments(
  docs: Partial<{
    planConfig: PlanConfigDoc;
    mealsConfig: MealsConfigDoc;
    zeppConfig: ZeppConfigDoc;
    backupStatus: BackupStatusDoc;
    savedWeights: SavedWeightsDoc;
  }>,
  extra?: {
    customExercises?: CustomExercise[];
    mealPresets?: MealPreset[];
    customFoods?: FoodEntry[];
    mealLogs?: MealLogEntry[];
    zeppEntries?: BodyMetricEntry[];
  },
): Promise<DBWriteResult> {
  const stores: string[] = [DATA_STORES.documents];
  if (extra?.customExercises) stores.push(DATA_STORES.customExercises);
  if (extra?.mealPresets) stores.push(DATA_STORES.mealPresets);
  if (extra?.customFoods) stores.push(DATA_STORES.customFoods);
  if (extra?.mealLogs) stores.push(DATA_STORES.mealLogs);
  if (extra?.zeppEntries) stores.push(DATA_STORES.zeppEntries);

  return runWriteTx(stores, (tx) => {
    const docStore = tx.objectStore(DATA_STORES.documents);
    if (docs.planConfig) docStore.put({ key: DOC_KEYS.planConfig, value: docs.planConfig });
    if (docs.mealsConfig) docStore.put({ key: DOC_KEYS.mealsConfig, value: docs.mealsConfig });
    if (docs.zeppConfig) docStore.put({ key: DOC_KEYS.zeppConfig, value: docs.zeppConfig });
    if (docs.backupStatus) docStore.put({ key: DOC_KEYS.backupStatus, value: docs.backupStatus });
    if (docs.savedWeights) docStore.put({ key: DOC_KEYS.savedWeights, value: docs.savedWeights });

    if (extra?.customExercises) {
      const s = tx.objectStore(DATA_STORES.customExercises);
      s.clear();
      for (const item of extra.customExercises) s.put(item);
    }
    if (extra?.mealPresets) {
      const s = tx.objectStore(DATA_STORES.mealPresets);
      s.clear();
      for (const item of extra.mealPresets) s.put(item);
    }
    if (extra?.customFoods) {
      const s = tx.objectStore(DATA_STORES.customFoods);
      s.clear();
      for (const item of extra.customFoods) s.put(item);
    }
    if (extra?.mealLogs) {
      const s = tx.objectStore(DATA_STORES.mealLogs);
      s.clear();
      for (const item of extra.mealLogs) s.put(item);
    }
    if (extra?.zeppEntries) {
      const s = tx.objectStore(DATA_STORES.zeppEntries);
      s.clear();
      const seen = new Set<string>();
      for (const item of extra.zeppEntries) {
        if (seen.has(item.recordKey)) continue;
        seen.add(item.recordKey);
        s.put(item);
      }
    }
  });
}

export async function getMigrationMeta(): Promise<MigrationMeta | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDataDB();
    const tx = db.transaction(DATA_STORES.meta, 'readonly');
    const row = (await requestToPromise(tx.objectStore(DATA_STORES.meta).get('migrationState'))) as
      | { key: string; value: MigrationMeta }
      | undefined;
    await awaitTx(tx);
    return row?.value ?? null;
  } catch {
    return null;
  } finally {
    db?.close();
  }
}

export async function setMigrationMeta(meta: MigrationMeta): Promise<DBWriteResult> {
  return runWriteTx(DATA_STORES.meta, (tx) => {
    tx.objectStore(DATA_STORES.meta).put({ key: 'migrationState', value: meta });
  });
}

export async function clearDataDBForTest(): Promise<void> {
  if (!isIndexedDBAvailable()) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openDataDB();
    const storeNames = Array.from(db.objectStoreNames);
    if (storeNames.length === 0) return;
    const tx = db.transaction(storeNames, 'readwrite');
    for (const name of storeNames) {
      tx.objectStore(name).clear();
    }
    await awaitTx(tx);
  } finally {
    db?.close();
  }
}
