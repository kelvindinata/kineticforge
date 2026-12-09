import { describe, it, expect } from 'vitest';
import {
  STORAGE_KEY,
  createDefaultState,
  loadState,
  saveState,
  createBackupJson,
  parseAndValidateBackup,
  shouldShowBackupReminder,
} from './storageAdapter';
import { SCHEMA_VERSION, type AppState } from '../types/domain';
import {
  createSyncMetadata,
  bumpSyncMetadata,
  rebindOwnerId,
} from '../types/telemetry';

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('storageAdapter', () => {
  it('loads defaults on corrupt JSON WITHOUT overwriting the original raw stored content', () => {
    const rawCorrupt = '{"schemaVersion":1, broken-json';
    const storage = createMemoryStorage({ [STORAGE_KEY]: rawCorrupt });

    const result = loadState(storage);

    expect(result.recoveredFromCorruptData).toBe(true);
    expect(result.corruptRawSnapshot).toBe(rawCorrupt);
    expect(result.state.schemaVersion).toBe(SCHEMA_VERSION);
    expect(result.state.workoutLogs).toEqual([]);
    // Original stored content must remain preserved until user explicitly saves/resets
    expect(storage.getItem(STORAGE_KEY)).toBe(rawCorrupt);
  });

  it('returns typed error when saveState fails (e.g. quota exceeded)', () => {
    const failingStorage: Storage = {
      ...createMemoryStorage(),
      setItem() {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      },
    };

    const res = saveState(createDefaultState(), failingStorage);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toMatch(/quota/i);
    }
  });

  it('exports JSON backup marked excludesVideos=true and round-trips state with deep equality', () => {
    const state: AppState = {
      ...createDefaultState(),
      settings: {
        ...createDefaultState().settings,
        voiceCoachMode: 'full',
        voiceLanguage: 'id-ID',
        voiceUri: 'id-ID-local-voice',
        voiceRate: 1.15,
        voiceRepCountingEnabled: false,
      },
      savedWeightsKg: [2.25, 12.5, 25],
      lastUsedWeightsKg: { barbell_squat: 62.5 },
      workoutLogs: [
        {
          id: 'set-1',
          clientToken: 'tok-1',
          timestampIso: '2026-12-08T01:00:00.000Z',
          dateKey: '2026-12-08',
          exerciseId: 'barbell_squat',
          loadMode: 'bb_total',
          enteredWeightKg: 62.5,
          reps: 8,
          volumeKg: 500,
          estimated1RM: 79.17,
          formAssessment: {
            status: 'assessed',
            score: 88,
            repsCounted: 8,
            assessedReps: 8,
            unreliableReps: 0,
            praise: 'Strong depth and lockout.',
            correction: 'Keep steady tempo on final reps.',
            metricsSummary: { avgDepthAngleDeg: 89, avgTorsoLeanDeg: 32 },
          },
        },
      ],
      lastBackupAtIso: '2026-12-07T00:00:00.000Z',
      setsSinceBackup: 1,
    };

    const raw = createBackupJson(state, '2026-12-08T02:00:00.000Z');
    const parsedEnvelope = JSON.parse(raw);
    expect(parsedEnvelope.excludesVideos).toBe(true);
    expect(parsedEnvelope.app).toBe('KineticForge');

    const restored = parseAndValidateBackup(raw);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.preview.excludesVideos).toBe(true);
      expect(restored.preview.workoutLogCount).toBe(1);
      expect(restored.preview.savedWeightCount).toBe(3);
      expect(restored.state).toEqual(state);
    }
  });

  it('rejects malformed JSON, foreign apps, and unsupported future schema versions cleanly', () => {
    expect(parseAndValidateBackup('{bad json').ok).toBe(false);
    expect(parseAndValidateBackup(JSON.stringify({ app: 'OtherApp', schemaVersion: 1 })).ok).toBe(false);
    expect(
      parseAndValidateBackup(
        JSON.stringify({
          app: 'KineticForge',
          schemaVersion: SCHEMA_VERSION + 99,
          exportedAtIso: '2026-12-08T00:00:00.000Z',
          excludesVideos: true,
          state: createDefaultState(),
        }),
      ).ok,
    ).toBe(false);

    // I1: workout log missing estimated1RM must be rejected (cannot crash HistoryView)
    expect(
      parseAndValidateBackup(
        JSON.stringify({
          app: 'KineticForge',
          schemaVersion: SCHEMA_VERSION,
          exportedAtIso: '2026-12-08T00:00:00.000Z',
          excludesVideos: true,
          state: {
            ...createDefaultState(),
            workoutLogs: [
              {
                id: 'bad-1',
                clientToken: 'tok-bad',
                timestampIso: '2026-12-08T01:00:00.000Z',
                dateKey: '2026-12-08',
                exerciseId: 'barbell_squat',
                loadMode: 'bb_total',
                enteredWeightKg: 50,
                reps: 5,
                volumeKg: 250,
                // estimated1RM missing!
              },
            ],
          },
        }),
      ).ok,
    ).toBe(false);
  });

  it('triggers backup reminders at 10+ unsaved sets or >7 days elapsed since last backup', () => {
    const base = createDefaultState();
    const now = Date.parse('2026-12-15T12:00:00.000Z');

    // Empty fresh app needs no reminder
    expect(shouldShowBackupReminder(base, now).show).toBe(false);

    // 10+ sets since backup triggers reminder
    expect(
      shouldShowBackupReminder(
        { ...base, setsSinceBackup: 10, lastBackupAtIso: '2026-12-15T00:00:00.000Z' },
        now,
      ).show,
    ).toBe(true);

    // >7 days since backup with logs triggers reminder
    const withLog: AppState = {
      ...base,
      workoutLogs: [
        {
          id: 's1',
          clientToken: 't1',
          timestampIso: '2026-12-08T00:00:00.000Z',
          dateKey: '2026-12-08',
          exerciseId: 'barbell_squat',
          loadMode: 'bb_total',
          enteredWeightKg: 40,
          reps: 5,
          volumeKg: 200,
          estimated1RM: 46.67,
        },
      ],
      lastBackupAtIso: '2026-12-01T00:00:00.000Z',
      setsSinceBackup: 1,
    };
    expect(shouldShowBackupReminder(withLog, now).show).toBe(true);

    // Recent backup with <10 sets does not trigger
    expect(
      shouldShowBackupReminder(
        { ...withLog, lastBackupAtIso: '2026-12-14T00:00:00.000Z', setsSinceBackup: 2 },
        now,
      ).show,
    ).toBe(false);
  });

  it('migrates legacy backups that only have voiceCuesEnabled into voiceCoachMode', () => {
    const legacyState = {
      schemaVersion: SCHEMA_VERSION,
      settings: {
        archetype: 'iron_vanguard',
        voiceCuesEnabled: false,
        walkBackSeconds: 5,
        defaultRestSeconds: 90,
        performanceMode: 'smooth_15',
      },
      savedWeightsKg: [10],
      lastUsedWeightsKg: {},
      workoutLogs: [],
      lastBackupAtIso: null,
      setsSinceBackup: 0,
    };
    const raw = JSON.stringify({
      app: 'KineticForge',
      schemaVersion: SCHEMA_VERSION,
      exportedAtIso: '2026-12-08T00:00:00.000Z',
      excludesVideos: true,
      state: legacyState,
    });
    const res = parseAndValidateBackup(raw);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.state.settings.voiceCoachMode).toBe('off');
      expect(res.state.settings.voiceLanguage).toBe('en-US');
      expect(res.state.settings.voiceRate).toBe(1.0);
      expect(res.state.settings.voiceRepCountingEnabled).toBe(true);
    }
  });

  it('provides Schema v3 sync metadata and safe ownerId rebinding helpers', () => {
    expect(SCHEMA_VERSION).toBe(3);

    const created = createSyncMetadata('rec_1', '2026-12-09T00:00:00.000Z');
    expect(created).toEqual({
      id: 'rec_1',
      ownerId: 'local',
      createdAtIso: '2026-12-09T00:00:00.000Z',
      updatedAtIso: '2026-12-09T00:00:00.000Z',
      revision: 1,
      deletedAtIso: null,
      schemaVersion: 3,
    });

    const bumped = bumpSyncMetadata(created, 'rec_1', '2026-12-09T00:05:00.000Z');
    expect(bumped.revision).toBe(2);
    expect(bumped.updatedAtIso).toBe('2026-12-09T00:05:00.000Z');
    expect(bumped.createdAtIso).toBe('2026-12-09T00:00:00.000Z');

    const rebound = rebindOwnerId(bumped, 'uid_user_1', '2026-12-09T00:10:00.000Z');
    expect(rebound.ok).toBe(true);
    if (rebound.ok) {
      expect(rebound.record.ownerId).toBe('uid_user_1');
      expect(rebound.record.revision).toBe(3);
      expect(rebound.record.updatedAtIso).toBe('2026-12-09T00:10:00.000Z');
    }

    const rejected = rebindOwnerId(
      { id: 'rec_2', ownerId: 'uid_other', revision: 1, updatedAtIso: '2026-12-09T00:00:00.000Z' },
      'uid_user_1',
      '2026-12-09T00:10:00.000Z',
    );
    expect(rejected.ok).toBe(false);
  });
});
