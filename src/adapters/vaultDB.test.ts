import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import {
  SEVEN_DAYS_MS,
  resolveRecordingFormat,
  probeSupportedRecorderMimeType,
  saveVaultClip,
  listVaultClips,
  getVaultClipBlob,
  cleanupExpiredClips,
  togglePinVaultClip,
  deleteVaultClip,
  clearAllVaultClipsForTest,
} from './vaultDB';

describe('vaultDB', () => {
  beforeEach(async () => {
    await clearAllVaultClipsForTest();
  });

  it('resolves actual MIME types to matching extensions and rejects empty/unknown formats instead of guessing webm', () => {
    expect(resolveRecordingFormat('video/webm;codecs=vp9', '')).toEqual({
      ok: true,
      mimeType: 'video/webm;codecs=vp9',
      fileExtension: 'webm',
    });
    expect(resolveRecordingFormat('video/mp4;codecs=avc1', '')).toEqual({
      ok: true,
      mimeType: 'video/mp4;codecs=avc1',
      fileExtension: 'mp4',
    });
    // Falls back to blob.type when MediaRecorder.mimeType is empty
    expect(resolveRecordingFormat('', 'video/mp4')).toEqual({
      ok: true,
      mimeType: 'video/mp4',
      fileExtension: 'mp4',
    });
    // Rejects completely empty/unknown format explicitly
    expect(resolveRecordingFormat('', '').ok).toBe(false);
    expect(resolveRecordingFormat('application/octet-stream', '').ok).toBe(false);
  });

  it('probes MediaRecorder MIME types in preference order and selects MP4 when WebM is unsupported', () => {
    expect(
      probeSupportedRecorderMimeType((m) => m === 'video/webm;codecs=vp8' || m === 'video/mp4'),
    ).toBe('video/webm;codecs=vp8');
    expect(probeSupportedRecorderMimeType((m) => m === 'video/mp4')).toBe('video/mp4');
    expect(probeSupportedRecorderMimeType(() => false)).toBeNull();
  });

  it('saves clips with matching extension and 7-day expiry, and cleans up only unpinned expired clips', async () => {
    const t0 = Date.parse('2026-12-01T10:00:00.000Z');
    const mp4Blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'video/mp4' });
    const webmBlob = new Blob([new Uint8Array([5, 6, 7, 8, 9])], { type: 'video/webm' });

    const savedMp4 = await saveVaultClip({
      id: 'clip-mp4',
      exerciseId: 'barbell_squat',
      exerciseName: 'Barbell Squat',
      createdAtMs: t0,
      pinned: false,
      mimeType: 'video/mp4',
      durationMs: 12000,
      blob: mp4Blob,
      nowMs: t0,
    });
    expect(savedMp4.ok).toBe(true);
    if (savedMp4.ok) {
      expect(savedMp4.clip.fileExtension).toBe('mp4');
      expect(savedMp4.clip.expiresAtMs).toBe(t0 + SEVEN_DAYS_MS);
    }

    const savedPinned = await saveVaultClip({
      id: 'clip-pinned',
      exerciseId: 'barbell_squat',
      exerciseName: 'Barbell Squat',
      createdAtMs: t0,
      pinned: false,
      mimeType: 'video/webm;codecs=vp9',
      durationMs: 15000,
      blob: webmBlob,
      nowMs: t0,
    });
    expect(savedPinned.ok).toBe(true);
    await togglePinVaultClip('clip-pinned');

    // 8 days later: clip-mp4 should be cleaned up, clip-pinned must survive
    const removedCount = await cleanupExpiredClips(t0 + SEVEN_DAYS_MS + 60_000);
    expect(removedCount).toBe(1);

    const remaining = await listVaultClips();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('clip-pinned');
    expect(remaining[0].pinned).toBe(true);
    expect(remaining[0].fileExtension).toBe('webm');

    const loaded = await getVaultClipBlob('clip-pinned');
    expect(loaded).not.toBeNull();
    expect(loaded?.fileExtension).toBe('webm');

    await deleteVaultClip('clip-pinned');
    expect(await listVaultClips()).toHaveLength(0);
  });

  it('returns typed error cleanly when saveVaultClip receives an unknown MIME type', async () => {
    const res = await saveVaultClip({
      id: 'clip-bad',
      exerciseId: 'barbell_squat',
      exerciseName: 'Barbell Squat',
      createdAtMs: Date.now(),
      pinned: false,
      mimeType: '',
      durationMs: 5000,
      blob: new Blob(['raw']),
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.toLowerCase()).toMatch(/unsupported|format/);
    }
  });
});
