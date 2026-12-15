import {
  rebindOwnerId,
  type EquipmentInventory,
  type SyncMetadata,
  type SyncTombstone,
  type UserDataSnapshot,
  type WorkoutSessionRecord,
} from '../types/telemetry';
import type { GoalTargetSnapshot, ProgressionState, RecoverySessionLog } from '../types/progression';

export interface ReconcileResult<T> {
  merged: T[];
  conflictsResolved: number;
}

export interface SnapshotReconcileResult {
  snapshot: UserDataSnapshot;
  conflictsResolved: number;
  mergedTombstones: number;
}

export interface IncrementalSyncDelta {
  sinceIso: string | null;
  workoutLogs: UserDataSnapshot['workoutLogs'];
  workoutSessions: WorkoutSessionRecord[];
  mealLogs: UserDataSnapshot['mealLogs'];
  mealPresets: UserDataSnapshot['mealPresets'];
  customFoods: UserDataSnapshot['customFoods'];
  zeppEntries: UserDataSnapshot['zeppEntries'];
  customExercises: UserDataSnapshot['customExercises'];
  equipmentInventory: EquipmentInventory | null;
  planConfig: UserDataSnapshot['planConfig'];
  mealsConfig: UserDataSnapshot['mealsConfig'];
  zeppConfig: UserDataSnapshot['zeppConfig'];
  backupStatus: UserDataSnapshot['backupStatus'];
  savedWeights: UserDataSnapshot['savedWeights'];
  progressionConfig?: ProgressionState;
  tombstones: SyncTombstone[];
}

type SyncableRecord = {
  id: string;
  ownerId?: string;
  createdAtIso?: string;
  updatedAtIso?: string;
  timestampIso?: string;
  revision?: number;
  deletedAtIso?: string | null;
};

function recordRevision(rec: SyncableRecord): number {
  return typeof rec.revision === 'number' && Number.isFinite(rec.revision) ? rec.revision : 1;
}

function recordUpdatedMs(rec: SyncableRecord): number {
  const iso = rec.updatedAtIso ?? rec.createdAtIso ?? rec.timestampIso ?? '';
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

function pickNewerRecord<T extends SyncableRecord>(a: T, b: T): { winner: T; hadConflict: boolean } {
  const revA = recordRevision(a);
  const revB = recordRevision(b);
  if (revB > revA) return { winner: b, hadConflict: true };
  if (revA > revB) return { winner: a, hadConflict: true };

  const msA = recordUpdatedMs(a);
  const msB = recordUpdatedMs(b);
  if (msB > msA) return { winner: b, hadConflict: true };
  if (msA > msB) return { winner: a, hadConflict: true };

  return { winner: a, hadConflict: false };
}

export function reconcileTombstones(
  local: SyncTombstone[],
  remote: SyncTombstone[],
): SyncTombstone[] {
  const byKey = new Map<string, SyncTombstone>();
  for (const t of [...local, ...remote]) {
    if (!t?.compositeKey) continue;
    const prev = byKey.get(t.compositeKey);
    if (!prev) {
      byKey.set(t.compositeKey, t);
      continue;
    }
    const revPrev = prev.revision ?? 1;
    const revNext = t.revision ?? 1;
    if (
      revNext > revPrev ||
      (revNext === revPrev && Date.parse(t.deletedAtIso) > Date.parse(prev.deletedAtIso))
    ) {
      byKey.set(t.compositeKey, t);
    }
  }
  return Array.from(byKey.values());
}

/**
 * Deterministic multi-device collection reconciler:
 * - Resolves conflicts by highest `revision`, breaking ties by `updatedAtIso`.
 * - Enforces tombstone dominance so deleted items never resurrect across offline edits.
 * - Deduplicates by stable secondary identity (`clientToken`, `recordKey`) when provided.
 */
export function reconcileCollectionRecords<T extends SyncableRecord>(
  local: T[],
  remote: T[],
  tombstones: SyncTombstone[],
  storeName: SyncTombstone['storeName'],
  getSecondaryKey?: (item: T) => string | undefined,
): ReconcileResult<T> {
  let conflictsResolved = 0;

  const tombById = new Map<string, SyncTombstone>();
  for (const t of tombstones) {
    if (t.storeName !== storeName) continue;
    const prev = tombById.get(t.id);
    if (!prev || (t.revision ?? 1) >= (prev.revision ?? 1)) {
      tombById.set(t.id, t);
    }
  }

  const byId = new Map<string, T>();
  for (const item of [...local, ...remote]) {
    if (!item?.id) continue;
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    const { winner, hadConflict } = pickNewerRecord(existing, item);
    if (hadConflict) conflictsResolved += 1;
    byId.set(item.id, winner);
  }

  // Secondary identity deduplication (prevents duplicate sets/readings even across device IDs)
  const deduped: T[] = [];
  const bySecondary = new Map<string, T>();

  for (const item of byId.values()) {
    const tomb = tombById.get(item.id);
    if (item.deletedAtIso) continue;
    if (tomb) {
      const tombMs = Date.parse(tomb.deletedAtIso);
      const itemMs = recordUpdatedMs(item);
      if ((tomb.revision ?? 1) >= recordRevision(item) || tombMs >= itemMs) {
        conflictsResolved += 1;
        continue;
      }
    }

    const secKey = getSecondaryKey?.(item);
    if (!secKey) {
      deduped.push(item);
      continue;
    }
    const prevSec = bySecondary.get(secKey);
    if (!prevSec) {
      bySecondary.set(secKey, item);
    } else {
      const { winner, hadConflict } = pickNewerRecord(prevSec, item);
      if (hadConflict) conflictsResolved += 1;
      bySecondary.set(secKey, winner);
    }
  }

  return {
    merged: [...deduped, ...Array.from(bySecondary.values())],
    conflictsResolved,
  };
}

function rebindArray<T extends { ownerId?: string; updatedAtIso?: string; revision?: number }>(
  items: T[],
  uid: string,
  nowIso: string,
): { ok: true; items: T[] } | { ok: false; error: string } {
  const out: T[] = [];
  for (const item of items) {
    const res = rebindOwnerId(item, uid, nowIso);
    if (!res.ok) return res;
    out.push(res.record);
  }
  return { ok: true, items: out };
}

/**
 * Transitions records owned by `'local'` to an authenticated Firebase `uid`.
 * Aborts immediately if any record belongs to a different authenticated user ID.
 */
export function rebindSnapshotOwnerForUpload(
  snapshot: UserDataSnapshot,
  uid: string,
  nowIso: string,
): { ok: true; snapshot: UserDataSnapshot } | { ok: false; error: string } {
  const logs = rebindArray(snapshot.workoutLogs, uid, nowIso);
  if (!logs.ok) return logs;
  const sessions = rebindArray(snapshot.workoutSessions, uid, nowIso);
  if (!sessions.ok) return sessions;
  const mealLogs = rebindArray(snapshot.mealLogs, uid, nowIso);
  if (!mealLogs.ok) return mealLogs;
  const presets = rebindArray(snapshot.mealPresets, uid, nowIso);
  if (!presets.ok) return presets;
  const foods = rebindArray(snapshot.customFoods, uid, nowIso);
  if (!foods.ok) return foods;
  const zepp = rebindArray(snapshot.zeppEntries, uid, nowIso);
  if (!zepp.ok) return zepp;
  const customEx = rebindArray(snapshot.customExercises, uid, nowIso);
  if (!customEx.ok) return customEx;

  let equipmentInventory = snapshot.equipmentInventory;
  if (equipmentInventory) {
    const eqRes = rebindOwnerId(equipmentInventory, uid, nowIso);
    if (!eqRes.ok) return eqRes;
    equipmentInventory = eqRes.record;
  }

  return {
    ok: true,
    snapshot: {
      ...snapshot,
      workoutLogs: logs.items,
      workoutSessions: sessions.items,
      mealLogs: mealLogs.items,
      mealPresets: presets.items,
      customFoods: foods.items,
      zeppEntries: zepp.items,
      customExercises: customEx.items,
      equipmentInventory,
    },
  };
}

function mergeGoalSnapshots(
  local: GoalTargetSnapshot[],
  remote: GoalTargetSnapshot[],
): GoalTargetSnapshot[] {
  const byDate = new Map<string, GoalTargetSnapshot>();
  for (const g of [...local, ...remote]) {
    if (!g?.effectiveFromDateKey) continue;
    const prev = byDate.get(g.effectiveFromDateKey);
    if (!prev || Date.parse(g.updatedAtIso) >= Date.parse(prev.updatedAtIso)) {
      byDate.set(g.effectiveFromDateKey, g);
    }
  }
  return Array.from(byDate.values()).sort(
    (a, b) =>
      a.effectiveFromDateKey.localeCompare(b.effectiveFromDateKey) ||
      a.updatedAtIso.localeCompare(b.updatedAtIso),
  );
}

function mergeRecoverySessions(
  local: RecoverySessionLog[],
  remote: RecoverySessionLog[],
): RecoverySessionLog[] {
  const byId = new Map<string, RecoverySessionLog>();
  for (const r of [...local, ...remote]) {
    if (!r?.id) continue;
    byId.set(r.id, r);
  }
  return Array.from(byId.values()).sort((a, b) => a.timestampIso.localeCompare(b.timestampIso));
}

function mergeProgression(
  local?: ProgressionState,
  remote?: ProgressionState,
): ProgressionState | undefined {
  if (!local && !remote) return undefined;
  if (!local) return remote;
  if (!remote) return local;
  const localMs = local.updatedAtIso ? Date.parse(local.updatedAtIso) : 0;
  const remoteMs = remote.updatedAtIso ? Date.parse(remote.updatedAtIso) : 0;
  return {
    xpRuleVersion: Math.max(local.xpRuleVersion, remote.xpRuleVersion),
    goalSnapshots: mergeGoalSnapshots(local.goalSnapshots, remote.goalSnapshots),
    recoverySessions: mergeRecoverySessions(local.recoverySessions, remote.recoverySessions),
    updatedAtIso:
      remoteMs > localMs
        ? remote.updatedAtIso
        : local.updatedAtIso,
  };
}

export function reconcileUserSnapshots(
  local: UserDataSnapshot,
  remote: UserDataSnapshot,
  _nowIso: string,
): SnapshotReconcileResult {
  const mergedTombstones = reconcileTombstones(local.tombstones, remote.tombstones);
  let conflicts = 0;

  const logs = reconcileCollectionRecords(
    local.workoutLogs,
    remote.workoutLogs,
    mergedTombstones,
    'workoutLogs',
    (x) => x.clientToken,
  );
  conflicts += logs.conflictsResolved;

  const sessions = reconcileCollectionRecords(
    local.workoutSessions,
    remote.workoutSessions,
    mergedTombstones,
    'workoutSessions',
  );
  conflicts += sessions.conflictsResolved;

  const mealLogs = reconcileCollectionRecords(
    local.mealLogs,
    remote.mealLogs,
    mergedTombstones,
    'mealLogs',
  );
  conflicts += mealLogs.conflictsResolved;

  const mealPresets = reconcileCollectionRecords(
    local.mealPresets,
    remote.mealPresets,
    mergedTombstones,
    'mealPresets',
  );
  conflicts += mealPresets.conflictsResolved;

  const customFoods = reconcileCollectionRecords(
    local.customFoods,
    remote.customFoods,
    mergedTombstones,
    'customFoods',
  );
  conflicts += customFoods.conflictsResolved;

  const zeppEntries = reconcileCollectionRecords(
    local.zeppEntries,
    remote.zeppEntries,
    mergedTombstones,
    'zeppEntries',
    (z) => z.recordKey,
  );
  conflicts += zeppEntries.conflictsResolved;

  const customExercises = reconcileCollectionRecords(
    local.customExercises,
    remote.customExercises,
    mergedTombstones,
    'customExercises',
  );
  conflicts += customExercises.conflictsResolved;

  let equipmentInventory = local.equipmentInventory ?? remote.equipmentInventory ?? null;
  if (local.equipmentInventory && remote.equipmentInventory) {
    equipmentInventory = pickNewerRecord(
      local.equipmentInventory as EquipmentInventory & SyncMetadata,
      remote.equipmentInventory as EquipmentInventory & SyncMetadata,
    ).winner;
  }

  const progressionConfig = mergeProgression(local.progressionConfig, remote.progressionConfig);

  const snapshot: UserDataSnapshot = {
    workoutLogs: logs.merged,
    workoutSessions: sessions.merged,
    // Ephemeral draft always remains device-local
    activeDraft: local.activeDraft,
    mealLogs: mealLogs.merged,
    mealPresets: mealPresets.merged,
    customFoods: customFoods.merged,
    zeppEntries: zeppEntries.merged,
    customExercises: customExercises.merged,
    equipmentInventory,
    planConfig: remote.planConfig ?? local.planConfig,
    mealsConfig: remote.mealsConfig ?? local.mealsConfig,
    zeppConfig: remote.zeppConfig ?? local.zeppConfig,
    backupStatus: local.backupStatus,
    savedWeights: {
      savedWeightsKg: Array.from(
        new Set([...local.savedWeights.savedWeightsKg, ...remote.savedWeights.savedWeightsKg]),
      ).sort((a, b) => a - b),
      lastUsedWeightsKg: {
        ...remote.savedWeights.lastUsedWeightsKg,
        ...local.savedWeights.lastUsedWeightsKg,
      },
    },
    tombstones: mergedTombstones,
    ...(progressionConfig ? { progressionConfig } : {}),
  };

  return {
    snapshot,
    conflictsResolved: conflicts,
    mergedTombstones: mergedTombstones.length,
  };
}

function modifiedAfterCursor<T extends SyncableRecord>(items: T[], cursorMs: number): T[] {
  if (cursorMs <= 0) return items;
  return items.filter((item) => recordUpdatedMs(item) > cursorMs);
}

/**
 * Produces an incremental payload since `lastSyncIso`.
 * Explicitly omits device-local `activeDraft`, static exercise catalog, MediaPipe models, and Video Vault blobs.
 */
export function extractIncrementalDelta(
  snapshot: UserDataSnapshot,
  lastSyncIso: string | null,
): IncrementalSyncDelta {
  const cursorMs = lastSyncIso ? Date.parse(lastSyncIso) || 0 : 0;
  return {
    sinceIso: lastSyncIso,
    workoutLogs: modifiedAfterCursor(snapshot.workoutLogs, cursorMs),
    workoutSessions: modifiedAfterCursor(snapshot.workoutSessions, cursorMs),
    mealLogs: modifiedAfterCursor(snapshot.mealLogs, cursorMs),
    mealPresets: modifiedAfterCursor(snapshot.mealPresets, cursorMs),
    customFoods: modifiedAfterCursor(snapshot.customFoods, cursorMs),
    zeppEntries: modifiedAfterCursor(snapshot.zeppEntries, cursorMs),
    customExercises: modifiedAfterCursor(snapshot.customExercises, cursorMs),
    equipmentInventory: snapshot.equipmentInventory,
    planConfig: snapshot.planConfig,
    mealsConfig: snapshot.mealsConfig,
    zeppConfig: snapshot.zeppConfig,
    backupStatus: snapshot.backupStatus,
    savedWeights: snapshot.savedWeights,
    ...(snapshot.progressionConfig ? { progressionConfig: snapshot.progressionConfig } : {}),
    tombstones:
      cursorMs > 0
        ? snapshot.tombstones.filter((t) => Date.parse(t.deletedAtIso) > cursorMs)
        : snapshot.tombstones,
  };
}
