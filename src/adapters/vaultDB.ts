import type { FormAssessmentResult } from '../types/domain';

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DB_NAME = 'kineticforge_vault_v1';
const DB_VERSION = 1;
const STORE_CLIPS = 'clips';

export type VideoExtension = 'webm' | 'mp4';

export interface VaultClipRecord {
  id: string;
  exerciseId: string;
  exerciseName: string;
  createdAtMs: number;
  expiresAtMs: number;
  pinned: boolean;
  mimeType: string;
  fileExtension: VideoExtension;
  sizeBytes: number;
  durationMs: number;
  formAssessment?: FormAssessmentResult;
  blob: Blob;
}

export type VaultClipSummary = Omit<VaultClipRecord, 'blob'>;

export interface SaveVaultClipInput {
  id: string;
  exerciseId: string;
  exerciseName: string;
  createdAtMs: number;
  pinned: boolean;
  mimeType: string;
  durationMs: number;
  formAssessment?: FormAssessmentResult;
  blob: Blob;
  nowMs?: number;
}

const PREFERRED_MIME_TYPES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4;codecs=avc1',
  'video/mp4',
];

export function probeSupportedRecorderMimeType(
  isTypeSupported?: (mime: string) => boolean,
): string | null {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : null);
  if (!checker) return null;
  for (const mime of PREFERRED_MIME_TYPES) {
    try {
      if (checker(mime)) return mime;
    } catch {
      // continue probing
    }
  }
  return null;
}

export function resolveRecordingFormat(
  recorderMimeType: string,
  blobType: string,
):
  | { ok: true; mimeType: string; fileExtension: VideoExtension }
  | { ok: false; error: string } {
  const candidate = (recorderMimeType || blobType || '').trim();
  const lower = candidate.toLowerCase();
  if (lower.startsWith('video/webm')) {
    return { ok: true, mimeType: candidate, fileExtension: 'webm' };
  }
  if (lower.startsWith('video/mp4')) {
    return { ok: true, mimeType: candidate, fileExtension: 'mp4' };
  }
  return {
    ok: false,
    error: candidate
      ? `Unsupported recording format "${candidate}".`
      : 'Unsupported recording format: browser did not report a video MIME type.',
  };
}

function openVaultDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CLIPS)) {
        const store = db.createObjectStore(STORE_CLIPS, { keyPath: 'id' });
        store.createIndex('createdAtMs', 'createdAtMs', { unique: false });
        store.createIndex('expiresAtMs', 'expiresAtMs', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open Vault IndexedDB.'));
  });
}

function stripBlob(rec: VaultClipRecord): VaultClipSummary {
  const { blob: _unused, ...summary } = rec;
  void _unused;
  return summary;
}

export async function cleanupExpiredClips(nowMs = Date.now()): Promise<number> {
  const db = await openVaultDB();
  try {
    return await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      const store = tx.objectStore(STORE_CLIPS);
      const req = store.openCursor();
      let deleted = 0;

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const rec = cursor.value as VaultClipRecord;
        if (!rec.pinned && rec.expiresAtMs <= nowMs) {
          cursor.delete();
          deleted += 1;
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve(deleted);
      tx.onerror = () => reject(tx.error ?? new Error('Failed during expired clip cleanup.'));
    });
  } finally {
    db.close();
  }
}

export async function saveVaultClip(
  input: SaveVaultClipInput,
): Promise<
  | { ok: true; clip: VaultClipSummary }
  | { ok: false; error: string; isQuotaError: boolean }
> {
  const format = resolveRecordingFormat(input.mimeType, input.blob.type);
  if (!format.ok) {
    return { ok: false, error: format.error, isQuotaError: false };
  }

  // Request persistent storage (protects against automatic eviction, not manual site-data clear)
  try {
    await navigator.storage?.persist?.();
  } catch {
    // non-fatal
  }

  const now = input.nowMs ?? Date.now();
  try {
    await cleanupExpiredClips(now);
  } catch {
    // proceed to write attempt
  }

  const record: VaultClipRecord = {
    id: input.id,
    exerciseId: input.exerciseId,
    exerciseName: input.exerciseName,
    createdAtMs: input.createdAtMs,
    expiresAtMs: input.createdAtMs + SEVEN_DAYS_MS,
    pinned: input.pinned,
    mimeType: format.mimeType,
    fileExtension: format.fileExtension,
    sizeBytes: input.blob.size,
    durationMs: input.durationMs,
    formAssessment: input.formAssessment,
    blob: input.blob,
  };

  let db: IDBDatabase | null = null;
  try {
    db = await openVaultDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_CLIPS, 'readwrite');
      const store = tx.objectStore(STORE_CLIPS);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to store video clip.'));
      tx.onabort = () => reject(tx.error ?? new Error('Video storage transaction aborted.'));
    });
    return { ok: true, clip: stripBlob(record) };
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    const msg = err instanceof Error ? err.message : String(err);
    const isQuotaError = name === 'QuotaExceededError' || /quota/i.test(msg);
    return {
      ok: false,
      isQuotaError,
      error: isQuotaError
        ? 'Device storage is low — video clip could not be saved, but your workout set can still be saved.'
        : `Could not save video clip: ${msg}`,
    };
  } finally {
    db?.close();
  }
}

export async function listVaultClips(): Promise<VaultClipSummary[]> {
  const db = await openVaultDB();
  try {
    return await new Promise<VaultClipSummary[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readonly');
      const store = tx.objectStore(STORE_CLIPS);
      const req = store.getAll();
      req.onsuccess = () => {
        const all = (req.result as VaultClipRecord[]).map(stripBlob);
        all.sort((a, b) => b.createdAtMs - a.createdAtMs);
        resolve(all);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to list Vault clips.'));
    });
  } finally {
    db.close();
  }
}

export async function getVaultClipBlob(
  id: string,
): Promise<{ blob: Blob; mimeType: string; fileExtension: VideoExtension } | null> {
  const db = await openVaultDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readonly');
      const req = tx.objectStore(STORE_CLIPS).get(id);
      req.onsuccess = () => {
        const rec = req.result as VaultClipRecord | undefined;
        if (!rec) {
          resolve(null);
          return;
        }
        resolve({
          blob: rec.blob,
          mimeType: rec.mimeType,
          fileExtension: rec.fileExtension,
        });
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to load Vault clip.'));
    });
  } finally {
    db.close();
  }
}

export async function togglePinVaultClip(id: string): Promise<VaultClipSummary | null> {
  const db = await openVaultDB();
  try {
    return await new Promise<VaultClipSummary | null>((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      const store = tx.objectStore(STORE_CLIPS);
      const getReq = store.get(id);
      let updated: VaultClipRecord | null = null;
      getReq.onsuccess = () => {
        const rec = getReq.result as VaultClipRecord | undefined;
        if (!rec) return;
        updated = { ...rec, pinned: !rec.pinned };
        store.put(updated);
      };
      tx.oncomplete = () => resolve(updated ? stripBlob(updated) : null);
      tx.onerror = () => reject(tx.error ?? new Error('Failed to toggle pin.'));
    });
  } finally {
    db.close();
  }
}

export async function deleteVaultClip(id: string): Promise<void> {
  const db = await openVaultDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      tx.objectStore(STORE_CLIPS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete Vault clip.'));
    });
  } finally {
    db.close();
  }
}

export async function getVaultStorageInfo(): Promise<{
  usedBytes: number;
  quotaBytes: number | null;
  persisted: boolean | null;
  clipCount: number;
}> {
  let clipCount = 0;
  let clipsBytes = 0;
  try {
    const clips = await listVaultClips();
    clipCount = clips.length;
    clipsBytes = clips.reduce((s, c) => s + c.sizeBytes, 0);
  } catch {
    // ignore
  }

  let quotaBytes: number | null = null;
  let persisted: boolean | null = null;
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (estimate?.quota) quotaBytes = estimate.quota;
    if (typeof navigator.storage?.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    // ignore
  }

  return { usedBytes: clipsBytes, quotaBytes, persisted, clipCount };
}

export async function clearAllVaultClipsForTest(): Promise<void> {
  const db = await openVaultDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readwrite');
      tx.objectStore(STORE_CLIPS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear clips.'));
    });
  } finally {
    db.close();
  }
}
