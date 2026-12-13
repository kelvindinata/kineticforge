import {
  rebindSnapshotOwnerForUpload,
  reconcileUserSnapshots,
  type SnapshotReconcileResult,
} from '../engines/syncEngine';
import { createDefaultPlanState } from '../engines/planEngine';
import { createDefaultMealsState, createDefaultZeppState } from './storageAdapter';
import type { UserDataSnapshot } from '../types/telemetry';

export type CloudSyncStatus =
  | 'unconfigured'
  | 'signed_out'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'
  | 'quota_exceeded';

export interface CloudUserSummary {
  uid: string;
  email: string | null;
  displayName: string | null;
}

export type CloudSyncResult =
  | { ok: true; syncedAtIso: string; reconciled: SnapshotReconcileResult }
  | { ok: false; status: CloudSyncStatus; error: string };

interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

function readFirebaseConfig(): FirebaseWebConfig | null {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const apiKey = env.VITE_FIREBASE_API_KEY?.trim();
  const authDomain = env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = env.VITE_FIREBASE_PROJECT_ID?.trim();
  const appId = env.VITE_FIREBASE_APP_ID?.trim();
  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }
  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    ...(env.VITE_FIREBASE_STORAGE_BUCKET ? { storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET.trim() } : {}),
    ...(env.VITE_FIREBASE_MESSAGING_SENDER_ID
      ? { messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID.trim() }
      : {}),
  };
}

export function isCloudSyncConfigured(): boolean {
  return readFirebaseConfig() !== null;
}

export function getCloudSyncConfigStatus(): {
  configured: boolean;
  missingKeys: string[];
} {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const required = [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_PROJECT_ID',
    'VITE_FIREBASE_APP_ID',
  ];
  const missingKeys = required.filter((k) => !env[k]?.trim());
  return {
    configured: missingKeys.length === 0,
    missingKeys,
  };
}

async function getFirebaseClients() {
  const cfg = readFirebaseConfig();
  if (!cfg) {
    throw new Error('Cloud sync is not configured (Firebase env vars missing).');
  }
  const [{ initializeApp, getApps, getApp }, authMod, firestoreMod] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
    import('firebase/firestore'),
  ]);
  const app = getApps().length > 0 ? getApp() : initializeApp(cfg);
  const auth = authMod.getAuth(app);
  const db = firestoreMod.getFirestore(app);
  return { auth, db, authMod, firestoreMod };
}

function mapCloudError(err: unknown): { status: CloudSyncStatus; error: string } {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      error: 'You are offline. Local data remains safe in IndexedDB and will sync when back online.',
    };
  }
  const code = typeof (err as { code?: unknown })?.code === 'string' ? (err as { code: string }).code : '';
  const msg = err instanceof Error ? err.message : String(err);
  if (code.includes('resource-exhausted') || /quota/i.test(msg)) {
    return {
      status: 'quota_exceeded',
      error: 'Spark free-tier Cloud Firestore daily quota reached. Retry later; local IndexedDB saves remain intact.',
    };
  }
  if (code.includes('unavailable') || /network|offline|failed to get document/i.test(msg)) {
    return {
      status: 'offline',
      error: 'Cloud sync unavailable right now (network offline). Local records remain untouched.',
    };
  }
  return { status: 'error', error: msg || 'Cloud sync failed.' };
}

export function subscribeCloudAuth(onChange: (user: CloudUserSummary | null) => void): () => void {
  if (!isCloudSyncConfigured()) {
    onChange(null);
    return () => undefined;
  }
  let unsub: (() => void) | null = null;
  let cancelled = false;
  void getFirebaseClients()
    .then(({ auth, authMod }) => {
      if (cancelled) return;
      unsub = authMod.onAuthStateChanged(auth, (fbUser) => {
        if (!fbUser) {
          onChange(null);
        } else {
          onChange({
            uid: fbUser.uid,
            email: fbUser.email,
            displayName: fbUser.displayName,
          });
        }
      });
    })
    .catch(() => {
      if (!cancelled) onChange(null);
    });

  return () => {
    cancelled = true;
    unsub?.();
  };
}

export async function signInWithGoogle(): Promise<
  { ok: true; user: CloudUserSummary } | { ok: false; error: string }
> {
  if (!isCloudSyncConfigured()) {
    return { ok: false, error: 'Firebase web app config is missing. Running in Local-Only Mode.' };
  }
  try {
    const { auth, authMod } = await getFirebaseClients();
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await authMod.signInWithPopup(auth, provider);
    return {
      ok: true,
      user: {
        uid: cred.user.uid,
        email: cred.user.email,
        displayName: cred.user.displayName,
      },
    };
  } catch (err) {
    return { ok: false, error: mapCloudError(err).error };
  }
}

export async function signOutCloud(): Promise<void> {
  if (!isCloudSyncConfigured()) return;
  try {
    const { auth, authMod } = await getFirebaseClients();
    await authMod.signOut(auth);
  } catch {
    // Ignore sign-out errors if offline or uninitialized
  }
}

function emptyRemoteBaseline(): UserDataSnapshot {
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
    savedWeights: { savedWeightsKg: [2, 5, 10, 15, 20], lastUsedWeightsKg: {} },
    tombstones: [],
  };
}

/**
 * Spark-tier economical sync using 6 partitioned section docs under `users/{uid}/sync/{section}`:
 * - Never writes Video Vault blobs, static 1,324+ catalog, MediaPipe WASM/models, or ephemeral `activeDraft`.
 * - Enforces ownerId rebinding + isolation before uploading.
 */
export async function syncSnapshotWithCloud(
  localSnapshot: UserDataSnapshot,
  _lastSyncIso: string | null,
): Promise<CloudSyncResult> {
  if (!isCloudSyncConfigured()) {
    return { ok: false, status: 'unconfigured', error: 'Cloud sync is not configured.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      status: 'offline',
      error: 'Device is offline. Cloud sync skipped; local IndexedDB persists all changes.',
    };
  }

  try {
    const { auth, db, firestoreMod } = await getFirebaseClients();
    const user = auth.currentUser;
    if (!user) {
      return { ok: false, status: 'signed_out', error: 'Sign in with Google to sync across devices.' };
    }
    const uid = user.uid;
    const nowIso = new Date().toISOString();

    const rebound = rebindSnapshotOwnerForUpload(localSnapshot, uid, nowIso);
    if (!rebound.ok) {
      return { ok: false, status: 'error', error: rebound.error };
    }

    const sections = [
      'workoutLogs',
      'workoutSessions',
      'meals',
      'zepp',
      'config',
      'tombstones',
    ] as const;

    const snaps = await Promise.all(
      sections.map((s) => firestoreMod.getDoc(firestoreMod.doc(db, 'users', uid, 'sync', s))),
    );

    const remote = emptyRemoteBaseline();
    const docData = (idx: number): Record<string, unknown> =>
      snaps[idx]?.exists() ? (snaps[idx].data() as Record<string, unknown>) : {};

    const wData = docData(0);
    if (Array.isArray(wData.items)) remote.workoutLogs = wData.items as UserDataSnapshot['workoutLogs'];

    const sData = docData(1);
    if (Array.isArray(sData.items))
      remote.workoutSessions = sData.items as UserDataSnapshot['workoutSessions'];

    const mData = docData(2);
    if (Array.isArray(mData.mealLogs)) remote.mealLogs = mData.mealLogs as UserDataSnapshot['mealLogs'];
    if (Array.isArray(mData.mealPresets))
      remote.mealPresets = mData.mealPresets as UserDataSnapshot['mealPresets'];
    if (Array.isArray(mData.customFoods))
      remote.customFoods = mData.customFoods as UserDataSnapshot['customFoods'];

    const zData = docData(3);
    if (Array.isArray(zData.entries))
      remote.zeppEntries = zData.entries as UserDataSnapshot['zeppEntries'];
    if (zData.zeppConfig) remote.zeppConfig = zData.zeppConfig as UserDataSnapshot['zeppConfig'];

    const cData = docData(4);
    if (Array.isArray(cData.customExercises))
      remote.customExercises = cData.customExercises as UserDataSnapshot['customExercises'];
    if (cData.equipmentInventory)
      remote.equipmentInventory = cData.equipmentInventory as UserDataSnapshot['equipmentInventory'];
    if (cData.planConfig) remote.planConfig = cData.planConfig as UserDataSnapshot['planConfig'];
    if (cData.mealsConfig) remote.mealsConfig = cData.mealsConfig as UserDataSnapshot['mealsConfig'];
    if (cData.savedWeights)
      remote.savedWeights = cData.savedWeights as UserDataSnapshot['savedWeights'];
    if (cData.progressionConfig)
      remote.progressionConfig = cData.progressionConfig as UserDataSnapshot['progressionConfig'];

    const tData = docData(5);
    if (Array.isArray(tData.items)) remote.tombstones = tData.items as UserDataSnapshot['tombstones'];

    const reconciled = reconcileUserSnapshots(rebound.snapshot, remote, nowIso);
    const merged = reconciled.snapshot;

    const batch = firestoreMod.writeBatch(db);
    const stamp = { ownerId: uid, updatedAtIso: nowIso, schemaVersion: 3 };

    batch.set(firestoreMod.doc(db, 'users', uid, 'sync', 'workoutLogs'), {
      ...stamp,
      items: merged.workoutLogs,
    });
    batch.set(firestoreMod.doc(db, 'users', uid, 'sync', 'workoutSessions'), {
      ...stamp,
      items: merged.workoutSessions,
    });
    batch.set(firestoreMod.doc(db, 'users', uid, 'sync', 'meals'), {
      ...stamp,
      mealLogs: merged.mealLogs,
      mealPresets: merged.mealPresets,
      customFoods: merged.customFoods,
    });
    batch.set(firestoreMod.doc(db, 'users', uid, 'sync', 'zepp'), {
      ...stamp,
      entries: merged.zeppEntries,
      zeppConfig: merged.zeppConfig,
    });
    batch.set(firestoreMod.doc(db, 'users', uid, 'sync', 'config'), {
      ...stamp,
      customExercises: merged.customExercises,
      equipmentInventory: merged.equipmentInventory,
      planConfig: merged.planConfig,
      mealsConfig: merged.mealsConfig,
      savedWeights: merged.savedWeights,
      ...(merged.progressionConfig ? { progressionConfig: merged.progressionConfig } : {}),
    });
    batch.set(firestoreMod.doc(db, 'users', uid, 'sync', 'tombstones'), {
      ...stamp,
      items: merged.tombstones,
    });

    await batch.commit();

    return { ok: true, syncedAtIso: nowIso, reconciled };
  } catch (err) {
    return { ok: false, ...mapCloudError(err) };
  }
}
