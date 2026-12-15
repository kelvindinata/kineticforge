import { createDefaultPlanState } from '../engines/planEngine';
import {
  SCHEMA_VERSION,
  type AppSettings,
  type AppState,
  type ArchetypeId,
  type BackupEnvelope,
  type BackupPreview,
  type BodyMetricEntry,
  type MealsState,
  type PerformanceMode,
  type PlanState,
  type VoiceCoachMode,
  type VoiceLanguage,
  type VoiceTone,
  type WorkoutSetLog,
  type ZeppState,
} from '../types/domain';
import type { ProgressionState } from '../types/progression';
import type {
  AppPreferences,
  EquipmentInventory,
  SyncTombstone,
  WorkoutSessionRecord,
} from '../types/telemetry';

export const STORAGE_KEY = 'kineticforge_state_v1';
export const PREFS_STORAGE_KEY = 'kineticforge_prefs_v1';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const SETS_REMINDER_THRESHOLD = 10;

const VALID_ARCHETYPES: ArchetypeId[] = ['iron_vanguard', 'all_rounder', 'court_striker'];
const VALID_PERF_MODES: PerformanceMode[] = ['smooth_15', 'battery_10', 'mirror_only'];
const VALID_VOICE_MODES: VoiceCoachMode[] = ['off', 'essential', 'full'];
const VALID_VOICE_LANGS: VoiceLanguage[] = ['en-US', 'id-ID'];
const VALID_VOICE_TONES: VoiceTone[] = ['upbeat', 'calm'];

export function createDefaultSettings(): AppSettings {
  return {
    archetype: 'iron_vanguard',
    voiceCuesEnabled: true,
    voiceCoachMode: 'essential',
    voiceLanguage: 'en-US',
    voiceTone: 'upbeat',
    voiceUri: null,
    voiceRate: 1.0,
    voiceVolume: 0.9,
    voiceRepCountingEnabled: true,
    voiceTimersEnabled: true,
    voiceFormFeedbackEnabled: true,
    voiceMotivationEnabled: true,
    voiceInstructionsEnabled: true,
    cooldownRotation:0,
    autoCompleteAtTargetReps:false,
    walkBackSeconds: 5,
    defaultRestSeconds: 90,
    performanceMode: 'smooth_15',
  };
}

export function createDefaultMealsState(): MealsState {
  return {
    goal: 'recomp',
    activityMultiplier: 1.4,
    physioAge: null,
    physioSex: null,
    manualTargets: null,
    customFoods: [],
    presets: [
      {
        id: 'preset_taichan_nasi_merah',
        name: '10 Tusuk Sate Taichan + Nasi Merah',
        rawText: '10 tusuk sate taichan + 1 porsi nasi merah',
        macros: { calories: 475, proteinG: 56, carbsG: 41.4, fatG: 8.5 },
      },
      {
        id: 'preset_whey_pisang',
        name: 'Post-Workout Whey + Pisang',
        rawText: '1 scoop whey + 1 buah pisang',
        macros: { calories: 215, proteinG: 25.2, carbsG: 27.5, fatG: 1.5 },
      },
    ],
    logs: [],
  };
}

export function createDefaultZeppState(): ZeppState {
  return {
    heightCm: null,
    baselineEntryId: null,
    entries: [],
  };
}

export function createDefaultState(): AppState {
  return {
    schemaVersion: SCHEMA_VERSION,
    settings: createDefaultSettings(),
    savedWeightsKg: [2, 5, 10, 15, 20],
    lastUsedWeightsKg: {},
    workoutLogs: [],
    plan: createDefaultPlanState(),
    meals: createDefaultMealsState(),
    zepp: createDefaultZeppState(),
    lastBackupAtIso: null,
    setsSinceBackup: 0,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateFormAssessment(fa: unknown): boolean {
  if (fa === undefined) return true;
  if (!isPlainObject(fa)) return false;
  if (fa.status === 'assessed') {
    return (
      typeof fa.score === 'number' &&
      Number.isFinite(fa.score) &&
      typeof fa.repsCounted === 'number' &&
      typeof fa.assessedReps === 'number' &&
      typeof fa.praise === 'string' &&
      typeof fa.correction === 'string'
    );
  }
  if (fa.status === 'unable_to_assess') {
    return (
      typeof fa.repsCounted === 'number' &&
      typeof fa.reason === 'string' &&
      typeof fa.positioningTip === 'string'
    );
  }
  return false;
}

function validTiming(row: Record<string, unknown>) {
  return ['setupDurationSec', 'activeDurationSec', 'restDurationSec', 'pausedDurationSec',
    'interruptedDurationSec', 'unknownElapsedSec', 'targetDurationSec'].every((k) => {
    const v = row[k];
    return v == null || (typeof v === 'number' && Number.isFinite(v) && v >= 0);
  }) && ['startedAtIso', 'endedAtIso', 'createdAtIso', 'updatedAtIso', 'deletedAtIso'].every(
    k => row[k] == null || (typeof row[k] === 'string' && Number.isFinite(Date.parse(row[k]))))
    && (row.revision === undefined || (Number.isSafeInteger(row.revision) && Number(row.revision) >= 1));
}

function validateWorkoutSetLog(item: unknown): item is WorkoutSetLog {
  if (!isPlainObject(item)) return false;
  const estValid =
    item.estimated1RM === null ||
    (typeof item.estimated1RM === 'number' && Number.isFinite(item.estimated1RM));
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 && validTiming(item) &&
    (item.setType === undefined || ['working', 'warmup'].includes(String(item.setType))) &&
    (item.trackingMode === undefined || ['duration', 'manual_reps_weight', 'pose_ai'].includes(String(item.trackingMode))) &&
    typeof item.clientToken === 'string' && item.clientToken.length > 0 &&
    typeof item.timestampIso === 'string' &&
    typeof item.dateKey === 'string' &&
    typeof item.exerciseId === 'string' &&
    (item.loadMode === 'db_per_hand' || item.loadMode === 'bb_total' || item.loadMode === 'bw_tiered') &&
    typeof item.enteredWeightKg === 'number' &&
    Number.isFinite(item.enteredWeightKg) &&
    typeof item.reps === 'number' &&
    Number.isFinite(item.reps) &&
    typeof item.volumeKg === 'number' &&
    Number.isFinite(item.volumeKg) &&
    estValid &&
    validateFormAssessment(item.formAssessment)
  );
}

function hydratePlanState(raw: unknown): PlanState {
  const def = createDefaultPlanState();
  if (!isPlainObject(raw)) return def;
  const cap = raw.sessionMinutesCap;
  return {
    ...(raw.inventoryConfigured === true ? {inventoryConfigured:true} : {}),
    ...(isPlainObject(raw.gearDetails) ? {gearDetails:Object.fromEntries(Object.entries(raw.gearDetails)
      .filter((pair): pair is [string,Record<string,unknown>]=>isPlainObject(pair[1])).map(([id,v])=>[id,{quantity:typeof v.quantity==='number'?v.quantity:1,options:typeof v.options==='string'?v.options:''}]))} : {}),
    selectedSplitId: typeof raw.selectedSplitId === 'string' ? raw.selectedSplitId : def.selectedSplitId,
    difficultyLevel:
      raw.difficultyLevel === 'beginner' ||
      raw.difficultyLevel === 'intermediate' ||
      raw.difficultyLevel === 'expert'
        ? raw.difficultyLevel
        : def.difficultyLevel,
    ownedToolIds: Array.isArray(raw.ownedToolIds)
      ? raw.ownedToolIds.filter((x): x is string => typeof x === 'string')
      : def.ownedToolIds,
    customTools: Array.isArray(raw.customTools) ? (raw.customTools as PlanState['customTools']) : [],
    customExercises: Array.isArray(raw.customExercises)
      ? (raw.customExercises as PlanState['customExercises'])
      : [],
    sessionMinutesCap: cap === 20 || cap === 35 || cap === 45 || cap === 60 ? cap : def.sessionMinutesCap,
    maxHomeWeightKg:
      typeof raw.maxHomeWeightKg === 'number' && Number.isFinite(raw.maxHomeWeightKg) && raw.maxHomeWeightKg > 0
        ? raw.maxHomeWeightKg
        : null,
    excludedExerciseIds: Array.isArray(raw.excludedExerciseIds)
      ? raw.excludedExerciseIds.filter((x): x is string => typeof x === 'string')
      : [],
    dateOverrides: isPlainObject(raw.dateOverrides)
      ? (raw.dateOverrides as PlanState['dateOverrides'])
      : {},
  };
}

function hydrateMealsState(raw: unknown): MealsState {
  const def = createDefaultMealsState();
  if (!isPlainObject(raw)) return def;
  return {
    goal: raw.goal === 'cut' || raw.goal === 'recomp' || raw.goal === 'bulk' ? raw.goal : def.goal,
    activityMultiplier:
      typeof raw.activityMultiplier === 'number' && raw.activityMultiplier >= 1.1 && raw.activityMultiplier <= 2.2
        ? raw.activityMultiplier
        : def.activityMultiplier,
    physioAge:
      typeof raw.physioAge === 'number' && Number.isFinite(raw.physioAge) && raw.physioAge >= 12 && raw.physioAge <= 110
        ? raw.physioAge
        : null,
    physioSex: raw.physioSex === 'male' || raw.physioSex === 'female' ? raw.physioSex : null,
    manualTargets: isPlainObject(raw.manualTargets)
      ? (raw.manualTargets as unknown as MealsState['manualTargets'])
      : null,
    customFoods: Array.isArray(raw.customFoods) ? (raw.customFoods as MealsState['customFoods']) : [],
    presets: Array.isArray(raw.presets) ? (raw.presets as MealsState['presets']) : def.presets,
    logs: Array.isArray(raw.logs) ? (raw.logs as MealsState['logs']) : [],
  };
}

function hydrateZeppState(raw: unknown): ZeppState {
  const def = createDefaultZeppState();
  if (!isPlainObject(raw)) return def;
  return {
    heightCm:
      typeof raw.heightCm === 'number' && Number.isFinite(raw.heightCm) && raw.heightCm >= 100
        ? raw.heightCm
        : null,
    baselineEntryId: typeof raw.baselineEntryId === 'string' ? raw.baselineEntryId : null,
    entries: Array.isArray(raw.entries) ? (raw.entries as ZeppState['entries']) : [],
  };
}

function hydrateSettings(rawSettingsInput: unknown): AppSettings {
  const defaults = createDefaultSettings();
  const rawSettings = isPlainObject(rawSettingsInput) ? rawSettingsInput : {};

  let voiceCoachMode: VoiceCoachMode = defaults.voiceCoachMode;
  if (VALID_VOICE_MODES.includes(rawSettings.voiceCoachMode as VoiceCoachMode)) {
    voiceCoachMode = rawSettings.voiceCoachMode as VoiceCoachMode;
  } else if (typeof rawSettings.voiceCuesEnabled === 'boolean') {
    voiceCoachMode = rawSettings.voiceCuesEnabled ? 'essential' : 'off';
  }

  const voiceLanguage: VoiceLanguage = VALID_VOICE_LANGS.includes(
    rawSettings.voiceLanguage as VoiceLanguage,
  )
    ? (rawSettings.voiceLanguage as VoiceLanguage)
    : defaults.voiceLanguage;

  const voiceTone: VoiceTone = VALID_VOICE_TONES.includes(rawSettings.voiceTone as VoiceTone)
    ? (rawSettings.voiceTone as VoiceTone)
    : defaults.voiceTone;

  const voiceRate =
    typeof rawSettings.voiceRate === 'number' &&
    Number.isFinite(rawSettings.voiceRate) &&
    rawSettings.voiceRate >= 0.7 &&
    rawSettings.voiceRate <= 1.5
      ? Math.round(rawSettings.voiceRate * 100) / 100
      : defaults.voiceRate;

  const voiceVolume =
    typeof rawSettings.voiceVolume === 'number' && Number.isFinite(rawSettings.voiceVolume)
      ? Math.min(1, Math.max(0, Math.round(rawSettings.voiceVolume * 100) / 100))
      : defaults.voiceVolume;

  return {
    archetype: VALID_ARCHETYPES.includes(rawSettings.archetype as ArchetypeId)
      ? (rawSettings.archetype as ArchetypeId)
      : defaults.archetype,
    voiceCuesEnabled: voiceCoachMode !== 'off',
    voiceCoachMode,
    voiceLanguage,
    voiceTone,
    voiceUri:
      typeof rawSettings.voiceUri === 'string' && rawSettings.voiceUri.trim() !== ''
        ? rawSettings.voiceUri
        : null,
    voiceRate,
    voiceVolume,
    voiceRepCountingEnabled:
      typeof rawSettings.voiceRepCountingEnabled === 'boolean'
        ? rawSettings.voiceRepCountingEnabled
        : defaults.voiceRepCountingEnabled,
    voiceTimersEnabled:
      typeof rawSettings.voiceTimersEnabled === 'boolean'
        ? rawSettings.voiceTimersEnabled
        : defaults.voiceTimersEnabled,
    voiceFormFeedbackEnabled:
      typeof rawSettings.voiceFormFeedbackEnabled === 'boolean'
        ? rawSettings.voiceFormFeedbackEnabled
        : defaults.voiceFormFeedbackEnabled,
    voiceMotivationEnabled:
      typeof rawSettings.voiceMotivationEnabled === 'boolean'
        ? rawSettings.voiceMotivationEnabled
        : defaults.voiceMotivationEnabled,
    voiceInstructionsEnabled:
      typeof rawSettings.voiceInstructionsEnabled === 'boolean'
        ? rawSettings.voiceInstructionsEnabled
        : defaults.voiceInstructionsEnabled,
    cooldownRotation: Number.isSafeInteger(rawSettings.cooldownRotation) ? Number(rawSettings.cooldownRotation) : 0,
    autoCompleteAtTargetReps: rawSettings.autoCompleteAtTargetReps===true,
    walkBackSeconds:
      typeof rawSettings.walkBackSeconds === 'number' && rawSettings.walkBackSeconds >= 0
        ? rawSettings.walkBackSeconds
        : defaults.walkBackSeconds,
    defaultRestSeconds:
      typeof rawSettings.defaultRestSeconds === 'number' && rawSettings.defaultRestSeconds >= 10
        ? rawSettings.defaultRestSeconds
        : defaults.defaultRestSeconds,
    performanceMode: VALID_PERF_MODES.includes(rawSettings.performanceMode as PerformanceMode)
      ? (rawSettings.performanceMode as PerformanceMode)
      : defaults.performanceMode,
  };
}

function deduplicateWorkoutLogs(logs: WorkoutSetLog[]): WorkoutSetLog[] {
  const seenTokens = new Set<string>();
  const seenIds = new Set<string>();
  const out: WorkoutSetLog[] = [];
  for (const log of logs) {
    if (seenTokens.has(log.clientToken) || seenIds.has(log.id)) continue;
    seenTokens.add(log.clientToken);
    seenIds.add(log.id);
    out.push(log);
  }
  return out;
}

function deduplicateZeppEntries(entries: BodyMetricEntry[]): BodyMetricEntry[] {
  const seenKeys = new Set<string>();
  const out: BodyMetricEntry[] = [];
  for (const entry of entries) {
    const key = typeof entry.recordKey === 'string' ? entry.recordKey : entry.id;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    out.push(entry);
  }
  return out;
}

function validateWorkoutSessionRecord(item: unknown): item is WorkoutSessionRecord {
  if (!isPlainObject(item)) return false;
  return (
    typeof item.id === 'string' &&
    typeof item.dateKey === 'string' &&
    typeof item.focusLabel === 'string' &&
    typeof item.startedAtIso === 'string' &&
    (item.endedAtIso === null || typeof item.endedAtIso === 'string') &&
    (item.status === 'completed' || item.status === 'abandoned' || item.status === 'recovered') &&
    Array.isArray(item.workingSetIds) &&
    Array.isArray(item.warmupSetIds) && validTiming(item) &&
    [...item.workingSetIds, ...item.warmupSetIds].every(id => typeof id === "string")
  );
}

function validateEquipmentInventory(raw: unknown): EquipmentInventory | null {
  if (raw === undefined || raw === null) return null;
  if (!isPlainObject(raw) || raw.id !== 'default' || !Array.isArray(raw.items)) return null;
  if (!validTiming(raw) || !raw.items.every(x => isPlainObject(x) &&
    typeof x.key === 'string' && typeof x.owned === 'boolean' &&
    (x.quantity === undefined || (Number.isSafeInteger(x.quantity) && Number(x.quantity) >= 0)) &&
    (x.availableWeightsKg === undefined || (Array.isArray(x.availableWeightsKg) &&
      x.availableWeightsKg.every(w => Number.isFinite(w) && w >= 0))))) return null;
  return raw as unknown as EquipmentInventory;
}

function validateTombstone(item: unknown): item is SyncTombstone {
  if (!isPlainObject(item)) return false;
  return (
    typeof item.compositeKey === 'string' &&
    typeof item.id === 'string' &&
    typeof item.storeName === 'string' &&
    item.compositeKey === item.storeName + ':' + item.id && typeof item.ownerId === 'string' &&
    typeof item.revision === 'number' && validTiming(item) && typeof item.deletedAtIso === 'string'
  );
}

function validateAppState(raw: unknown): { ok: true; state: AppState } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'State payload must be a JSON object.' };
  }
  const version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: 'Missing or invalid schemaVersion.' };
  }
  if (version > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Backup schemaVersion ${version} is newer than this app supports (v${SCHEMA_VERSION}).`,
    };
  }
  if (!Array.isArray(raw.workoutLogs) || !raw.workoutLogs.every(validateWorkoutSetLog)) {
    return { ok: false, error: 'Invalid workoutLogs array in state.' };
  }
  if (
    !Array.isArray(raw.savedWeightsKg) ||
    !raw.savedWeightsKg.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    return { ok: false, error: 'Invalid savedWeightsKg array in state.' };
  }

  const invalid = { ok: false as const, error: 'Invalid or conflicting record in backup. Original data preserved.' };
  const byToken = new Map<string, WorkoutSetLog>();
  const byId = new Map<string, WorkoutSetLog>();
  for (const log of raw.workoutLogs) {
    const prior = byToken.get(log.clientToken) ?? byId.get(log.id);
    if (prior) {
      // Legacy retries may have a new id and omit an existing clip link.
      const keys = new Set([...Object.keys(prior), ...Object.keys(log)] as (keyof WorkoutSetLog)[]);
      for (const k of keys) {
        if (k === 'id' || (k === 'vaultClipId' && !log[k])) continue;
        if (JSON.stringify(prior[k]) !== JSON.stringify(log[k])) return invalid;
      }
      if (byId.has(log.id) && byId.get(log.id)?.clientToken !== log.clientToken) return invalid;
    } else byToken.set(log.clientToken, log);
    byId.set(log.id, log);
  }
  const unique = (rows: unknown, key = 'id') => {
    if (rows === undefined) return true;
    const seen = new Set<string>();
    return Array.isArray(rows) && rows.every(row => {
      if (!isPlainObject(row) || typeof row[key] !== 'string' || !row[key] || seen.has(row[key])) return false;
      seen.add(row[key]);
      return validTiming(row);
    });
  };
  for (const [section, keys] of [[raw.meals, ['logs','presets','customFoods']],
    [raw.plan, ['customExercises']], [raw.zepp, ['entries']]] as const) {
    if (section !== undefined && (!isPlainObject(section) || keys.some(k => !unique(section[k])))) return invalid;
  }
  if (!unique(raw.workoutSessions) || !unique(raw.tombstones, 'compositeKey')) return invalid;
  const settings = hydrateSettings(raw.settings);

  const lastUsedWeightsKg: Record<string, number> = {};
  if (isPlainObject(raw.lastUsedWeightsKg)) {
    for (const [k, v] of Object.entries(raw.lastUsedWeightsKg)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        lastUsedWeightsKg[k] = v;
      }
    }
  }

  const zeppHydrated = hydrateZeppState(raw.zepp);
  const readings = new Map<string, string>();
  for (const { id, ...entry } of zeppHydrated.entries) {
    if (!entry.recordKey || typeof entry.recordKey !== 'string') return invalid;
    const prior = readings.get(entry.recordKey);
    if (prior && prior !== JSON.stringify(entry)) return invalid;
    readings.set(entry.recordKey, JSON.stringify(entry));
  }
  const dedupedZepp: ZeppState = {
    ...zeppHydrated,
    entries: deduplicateZeppEntries(zeppHydrated.entries),
  };

  let workoutSessions: WorkoutSessionRecord[] | undefined;
  if (raw.workoutSessions !== undefined) {
    if (!Array.isArray(raw.workoutSessions) || !raw.workoutSessions.every(validateWorkoutSessionRecord)) {
      return { ok: false, error: 'Invalid workoutSessions array in backup.' };
    }
    workoutSessions = raw.workoutSessions;
  }

  const equipmentInventory = validateEquipmentInventory(raw.equipmentInventory);
  if (raw.equipmentInventory != null && !equipmentInventory) return invalid;

  let tombstones: SyncTombstone[] | undefined;
  if (raw.tombstones !== undefined) {
    if (!Array.isArray(raw.tombstones) || !raw.tombstones.every(validateTombstone)) {
      return { ok: false, error: 'Invalid tombstones array in backup.' };
    }
    tombstones = raw.tombstones;
  }

  const hydratedState: AppState = {
    schemaVersion: SCHEMA_VERSION,
    settings,
    savedWeightsKg: raw.savedWeightsKg,
    lastUsedWeightsKg,
    workoutLogs: deduplicateWorkoutLogs(raw.workoutLogs),
    plan: hydratePlanState(raw.plan),
    meals: hydrateMealsState(raw.meals),
    zepp: dedupedZepp,
    lastBackupAtIso: typeof raw.lastBackupAtIso === 'string' ? raw.lastBackupAtIso : null,
    setsSinceBackup:
      typeof raw.setsSinceBackup === 'number' && Number.isFinite(raw.setsSinceBackup) && raw.setsSinceBackup >= 0
        ? raw.setsSinceBackup
        : 0,
  };

  if (workoutSessions !== undefined) {
    hydratedState.workoutSessions = workoutSessions;
  }
  if (raw.equipmentInventory !== undefined) {
    hydratedState.equipmentInventory = equipmentInventory;
  }
  if (tombstones !== undefined) {
    hydratedState.tombstones = tombstones;
  }
  if (isPlainObject(raw.progression) && Array.isArray((raw.progression as unknown as ProgressionState).goalSnapshots)) {
    const rawProg = raw.progression as unknown as Partial<ProgressionState>;
    hydratedState.progression = {
      xpRuleVersion: typeof rawProg.xpRuleVersion === 'number' ? rawProg.xpRuleVersion : 1,
      goalSnapshots: rawProg.goalSnapshots as ProgressionState['goalSnapshots'],
      recoverySessions: Array.isArray(rawProg.recoverySessions) ? rawProg.recoverySessions : [],
      updatedAtIso: typeof rawProg.updatedAtIso === 'string' ? rawProg.updatedAtIso : new Date().toISOString(),
    };
  }

  return { ok: true, state: hydratedState };
}

function resolveStorage(storage?: Storage): Storage | null {
  if (storage) return storage;
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return null;
}

export interface LoadStateResult {
  state: AppState;
  recoveredFromCorruptData: boolean;
  corruptRawSnapshot: string | null;
}

export function loadState(storage?: Storage): LoadStateResult {
  const store = resolveStorage(storage);
  if (!store) {
    return { state: createDefaultState(), recoveredFromCorruptData: false, corruptRawSnapshot: null };
  }
  let raw: string | null = null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return { state: createDefaultState(), recoveredFromCorruptData: false, corruptRawSnapshot: null };
  }
  return parseStoredState(raw);
}

export function parseStoredState(raw: string | null): LoadStateResult {
  if (raw === null) {
    return { state: createDefaultState(), recoveredFromCorruptData: false, corruptRawSnapshot: null };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    const validated = validateAppState(parsed);
    if (validated.ok) {
      return { state: validated.state, recoveredFromCorruptData: false, corruptRawSnapshot: null };
    }
    return { state: createDefaultState(), recoveredFromCorruptData: true, corruptRawSnapshot: raw };
  } catch {
    return { state: createDefaultState(), recoveredFromCorruptData: true, corruptRawSnapshot: raw };
  }
}

export function saveState(
  state: AppState,
  storage?: Storage,
): { ok: true } | { ok: false; error: string } {
  const store = resolveStorage(storage);
  if (!store) {
    return { ok: false, error: 'Local storage is unavailable in this browser environment.' };
  }
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, error: message };
  }
}

export function loadPreferences(storage?: Storage): AppPreferences {
  const store = resolveStorage(storage);
  if (!store) {
    return { settings: createDefaultSettings() };
  }
  try {
    const raw = store.getItem(PREFS_STORAGE_KEY);
    if (!raw) {
      return { settings: createDefaultSettings() };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return { settings: createDefaultSettings() };
    }
    const out: AppPreferences = {
      settings: hydrateSettings(parsed.settings),
    };
    if (typeof parsed.lastSelectedExerciseId === 'string') {
      out.lastSelectedExerciseId = parsed.lastSelectedExerciseId;
    }
    if (isPlainObject(parsed.uiFlags)) {
      out.uiFlags = parsed.uiFlags as Record<string, boolean>;
    }
    return out;
  } catch {
    return { settings: createDefaultSettings() };
  }
}

export function savePreferences(
  prefs: AppPreferences,
  storage?: Storage,
): { ok: true } | { ok: false; error: string } {
  const store = resolveStorage(storage);
  if (!store) {
    return { ok: false, error: 'Local storage is unavailable in this browser environment.' };
  }
  try {
    store.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, error: message };
  }
}

export function createBackupJson(state: AppState, nowIso = new Date().toISOString()): string {
  const envelope: BackupEnvelope = {
    app: 'KineticForge',
    schemaVersion: SCHEMA_VERSION,
    exportedAtIso: nowIso,
    excludesVideos: true,
    state,
  };
  return JSON.stringify(envelope, null, 2);
}

export function parseAndValidateBackup(
  rawJson: string,
): { ok: true; state: AppState; preview: BackupPreview } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }

  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }
  if (parsed.app !== 'KineticForge') {
    return { ok: false, error: 'This JSON file is not a KineticForge backup.' };
  }
  if (typeof parsed.schemaVersion !== 'number' || !Number.isInteger(parsed.schemaVersion) || parsed.schemaVersion < 1 || parsed.schemaVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `Unsupported backup schema version (${String(parsed.schemaVersion)}).`,
    };
  }
  const validatedState = validateAppState(parsed.state);
  if (!validatedState.ok) {
    return { ok: false, error: validatedState.error };
  }

  const exportedAtIso =
    typeof parsed.exportedAtIso === 'string' ? parsed.exportedAtIso : new Date().toISOString();

  return {
    ok: true,
    state: validatedState.state,
    preview: {
      exportedAtIso,
      schemaVersion: parsed.schemaVersion,
      workoutLogCount: validatedState.state.workoutLogs.length,
      workoutSessionCount: validatedState.state.workoutSessions?.length ?? 0,
      savedWeightCount: validatedState.state.savedWeightsKg.length,
      mealLogCount: validatedState.state.meals.logs.length,
      bodyMetricCount: validatedState.state.zepp.entries.length,
      excludesVideos: true,
    },
  };
}

export function shouldShowBackupReminder(
  state: AppState,
  nowMs = Date.now(),
): { show: boolean; reason: string | null } {
  if (state.setsSinceBackup >= SETS_REMINDER_THRESHOLD) {
    return {
      show: true,
      reason: `${state.setsSinceBackup} sets logged since your last JSON backup.`,
    };
  }
  if (state.workoutLogs.length === 0 && state.meals.logs.length === 0 && state.zepp.entries.length === 0) {
    return { show: false, reason: null };
  }
  if (!state.lastBackupAtIso) {
    return { show: true, reason: 'You have tracked logs with no JSON backup exported yet.' };
  }
  const lastMs = Date.parse(state.lastBackupAtIso);
  if (!Number.isFinite(lastMs) || nowMs - lastMs >= SEVEN_DAYS_MS) {
    return { show: true, reason: 'More than 7 days since your last JSON backup.' };
  }
  return { show: false, reason: null };
}
