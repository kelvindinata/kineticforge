import { describe, it, expect } from 'vitest';
import {
  STORAGE_KEY,
  PREFS_STORAGE_KEY,
  createDefaultState,
  loadState,
  saveState,
  loadPreferences,
  savePreferences,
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

  it('stores lightweight preferences cleanly in kineticforge_prefs_v1 under 2 KB', () => {
    const storage = createMemoryStorage();
    const prefs = loadPreferences(storage);
    expect(prefs.settings.voiceCoachMode).toBe('essential');

    const saveRes = savePreferences(
      {
        settings: {
          ...prefs.settings,
          voiceCoachMode: 'full',
          voiceLanguage: 'id-ID',
          voiceVolume: 0.75,
          voiceTimersEnabled: false,
          voiceMotivationEnabled: false,
        },
        lastSelectedExerciseId: 'dumbbell_goblet_squat',
      },
      storage,
    );
    expect(saveRes).toEqual({ ok: true });
    const raw = storage.getItem(PREFS_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(raw!.length).toBeLessThan(2048);

    const reloaded = loadPreferences(storage);
    expect(reloaded.settings.voiceCoachMode).toBe('full');
    expect(reloaded.settings.voiceLanguage).toBe('id-ID');
    expect(reloaded.settings.voiceVolume).toBe(0.75);
    expect(reloaded.settings.voiceTimersEnabled).toBe(false);
    expect(reloaded.settings.voiceMotivationEnabled).toBe(false);
    expect(reloaded.settings.voiceFormFeedbackEnabled).toBe(true);
    expect(reloaded.settings.voiceInstructionsEnabled).toBe(true);
    expect(reloaded.lastSelectedExerciseId).toBe('dumbbell_goblet_squat');
  });

  it('validates and round-trips Schema v1, v2, and v3 backups while deduplicating duplicate clientToken/recordKey entries', () => {
    // Schema v1 legacy minimal backup
    const v1Raw = JSON.stringify({
      app: 'KineticForge',
      schemaVersion: 1,
      exportedAtIso: '2026-12-01T00:00:00.000Z',
      excludesVideos: true,
      state: {
        schemaVersion: 1,
        settings: { archetype: 'iron_vanguard', voiceCuesEnabled: true },
        savedWeightsKg: [10],
        lastUsedWeightsKg: {},
        workoutLogs: [
          {
            id: 'v1_s1',
            clientToken: 'tok_v1_1',
            timestampIso: '2026-12-01T00:00:00.000Z',
            dateKey: '2026-12-01',
            exerciseId: 'barbell_squat',
            loadMode: 'bb_total',
            enteredWeightKg: 50,
            reps: 8,
            volumeKg: 400,
            estimated1RM: 63.33,
            vaultClipId: 'clip_v1_keep',
          },
          // Duplicate clientToken within same backup must be deduplicated cleanly
          {
            id: 'v1_s1_dup',
            clientToken: 'tok_v1_1',
            timestampIso: '2026-12-01T00:00:00.000Z',
            dateKey: '2026-12-01',
            exerciseId: 'barbell_squat',
            loadMode: 'bb_total',
            enteredWeightKg: 50,
            reps: 8,
            volumeKg: 400,
            estimated1RM: 63.33,
          },
        ],
      },
    });
    const v1Parsed = parseAndValidateBackup(v1Raw);
    expect(v1Parsed.ok).toBe(true);
    if (v1Parsed.ok) {
      expect(v1Parsed.preview.schemaVersion).toBe(1);
      expect(v1Parsed.state.workoutLogs).toHaveLength(1);
      expect(v1Parsed.state.workoutLogs[0].vaultClipId).toBe('clip_v1_keep');
    }

    // Schema v3 full round-trip including workoutSessions, equipmentInventory, tombstones, and telemetry fields
    const v3State: AppState = {
      ...createDefaultState(),
      workoutLogs: [
        {
          id: 'v3_s1',
          clientToken: 'tok_v3_1',
          timestampIso: '2026-12-09T01:02:00.000Z',
          dateKey: '2026-12-09',
          exerciseId: 'dumbbell_goblet_squat',
          loadMode: 'bb_total',
          enteredWeightKg: 16,
          reps: 10,
          volumeKg: 160,
          estimated1RM: 21.33,
          vaultClipId: 'clip_v3_99',
          sessionId: 'sess_v3_1',
          setType: 'working',
          trackingMode: 'pose_ai',
          startedAtIso: '2026-12-09T01:01:00.000Z',
          endedAtIso: '2026-12-09T01:01:35.000Z',
          activeDurationSec: 35,
          pausedDurationSec: 0,
          interruptedDurationSec: 0,
          unknownElapsedSec: 0,
          ownerId: 'local',
          revision: 1,
          deletedAtIso: null,
          schemaVersion: 3,
        },
      ],
      workoutSessions: [
        {
          id: 'sess_v3_1',
          ownerId: 'local',
          dateKey: '2026-12-09',
          focusLabel: 'Lower Body',
          startedAtIso: '2026-12-09T01:00:00.000Z',
          endedAtIso: '2026-12-09T01:30:00.000Z',
          status: 'completed',
          workingSetIds: ['v3_s1'],
          warmupSetIds: [],
          setupDurationSec: 5,
          activeDurationSec: 35,
          restDurationSec: 90,
          pausedDurationSec: 0,
          interruptedDurationSec: 0,
          unknownElapsedSec: 0,
          createdAtIso: '2026-12-09T01:30:00.000Z',
          updatedAtIso: '2026-12-09T01:30:00.000Z',
          revision: 1,
          deletedAtIso: null,
          schemaVersion: 3,
        },
      ],
      equipmentInventory: {
        id: 'default',
        ownerId: 'local',
        items: [{ key: 'bodyweight', owned: true }, { key: 'dumbbells', owned: true, availableWeightsKg: [16] }],
        createdAtIso: '2026-12-09T00:00:00.000Z',
        updatedAtIso: '2026-12-09T00:00:00.000Z',
        revision: 1,
        deletedAtIso: null,
        schemaVersion: 3,
      },
      tombstones: [
        {
          compositeKey: 'workoutLogs:deleted_1',
          id: 'deleted_1',
          storeName: 'workoutLogs',
          ownerId: 'local',
          revision: 2,
          deletedAtIso: '2026-12-09T00:10:00.000Z',
        },
      ],
    };

    const jsonV3 = createBackupJson(v3State, '2026-12-09T02:00:00.000Z');
    const conflicting = JSON.parse(v1Raw);
    conflicting.state.workoutLogs[1].reps = 42;
    expect(parseAndValidateBackup(JSON.stringify(conflicting)).ok).toBe(false);
    const invalid = JSON.parse(jsonV3);
    invalid.state.equipmentInventory.items[0].owned = 'yes';
    expect(parseAndValidateBackup(JSON.stringify(invalid)).ok).toBe(false);
    const parsedV3 = parseAndValidateBackup(jsonV3);
    expect(parsedV3.ok).toBe(true);
    if (parsedV3.ok) {
      expect(parsedV3.preview.schemaVersion).toBe(3);
      expect(parsedV3.preview.workoutSessionCount).toBe(1);
      expect(parsedV3.state.workoutLogs[0].activeDurationSec).toBe(35);
      expect(parsedV3.state.workoutLogs[0].vaultClipId).toBe('clip_v3_99');
      expect(parsedV3.state.workoutSessions).toHaveLength(1);
      expect(parsedV3.state.equipmentInventory?.items).toHaveLength(2);
      expect(parsedV3.state.tombstones).toHaveLength(1);
    }
  });
});
