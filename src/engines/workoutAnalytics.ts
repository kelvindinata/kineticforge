import type { ExerciseDefinition } from '../data/exercises';
import type { LoadMode, WorkoutSetLog } from '../types/domain';
import type { SetType, TrackingCapability, WorkoutSessionRecord } from '../types/telemetry';
import type { ExercisePRSummary } from './workoutPlanner';

export type ExerciseModality = 'external_load' | 'bodyweight' | 'duration';

export interface ExerciseBreakdownRow {
  exerciseId: string;
  exerciseName: string;
  modality: ExerciseModality;
  workingSets: number;
  warmupSets: number;
  totalWorkingReps: number;
  externalLoadVolumeKg: number;
  timedDurationSec: number | null;
  bestWeightKg: number | null;
  bestEst1RM: number | null;
  avgFormScore: number | null;
  hasPR: boolean;
  sets: WorkoutSetLog[];
}

export interface WorkoutTimelineItem {
  id: string;
  setIndex: number;
  timestampIso: string;
  exerciseId: string;
  exerciseName: string;
  setType: SetType | null;
  modality: ExerciseModality;
  enteredWeightKg: number;
  loadMode: LoadMode;
  bwTier?: WorkoutSetLog['bwTier'];
  reps: number;
  activeDurationSec: number | null;
  restDurationSec: number | null;
  pausedDurationSec: number | null;
  interruptedDurationSec: number | null;
  formScore: number | null;
  formStatus: 'assessed' | 'unable_to_assess' | null;
  isPR: boolean;
}

export interface ComputedWorkoutSummary {
  id: string;
  dateKey: string;
  focusLabel: string;
  startedAtIso: string;
  endedAtIso: string | null;
  status: 'completed' | 'abandoned' | 'recovered' | 'legacy';
  isLegacyGrouped: boolean;
  totalDurationSec: number | null;
  exercisesCompletedCount: number;
  workingSetsCount: number;
  warmupSetsCount: number | null;
  totalWorkingReps: number;
  externalLoadSetsCount: number;
  externalLoadVolumeKg: number;
  bodyweightSetsCount: number;
  bodyweightTotalReps: number;
  timedSetsCount: number;
  timedTotalDurationSec: number | null;
  setupDurationSec: number | null;
  activeDurationSec: number | null;
  restDurationSec: number | null;
  pausedDurationSec: number | null;
  interruptedDurationSec: number | null;
  unknownElapsedSec: number | null;
  averageSetDurationSec: number | null;
  timedSetDenominator: number;
  activeExercisePct: number | null;
  workingSetsPer10Min: number | null;
  externalLoadVolumeKgPerMin: number | null;
  prSetIds: string[];
  prCount: number;
  averageFormScore: number | null;
  poseAssessedCount: number;
  poseUnableCount: number;
  poseCoveragePct: number | null;
  exerciseBreakdown: ExerciseBreakdownRow[];
  timeline: WorkoutTimelineItem[];
  sets: WorkoutSetLog[];
}

export interface SessionTrendPoint {
  sessionId: string;
  dateKey: string;
  label: string;
  externalLoadVolumeKg: number;
  workingSets: number;
  activeMinutes: number | null;
}

export interface ExerciseTrendPoint {
  dateKey: string;
  timestampIso: string;
  bestEst1RM: number | null;
  topWeightKg: number;
  volumeKg: number;
  reps: number;
}

export interface HistoricalProgressSeries {
  sessionTrend: SessionTrendPoint[];
  availableExercises: Array<{ id: string; name: string; setCount: number }>;
  selectedExerciseId: string | null;
  exerciseTrend: ExerciseTrendPoint[];
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function sumNullable(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (nums.length === 0) return null;
  return nums.reduce((acc, v) => acc + v, 0);
}

export function classifySetModality(
  log: WorkoutSetLog,
  exercise?: ExerciseDefinition,
): ExerciseModality {
  if (log.trackingMode === 'duration') return 'duration';
  if (
    !log.trackingMode &&
    exercise &&
    (exercise.category === 'cardio' ||
      exercise.category === 'hiit' ||
      exercise.category === 'conditioning') &&
    typeof exercise.defaultWorkSec === 'number' &&
    typeof log.activeDurationSec === 'number'
  ) {
    return 'duration';
  }
  if (
    log.loadMode === 'db_per_hand' ||
    log.loadMode === 'bb_total' ||
    (log.loadMode === 'bw_tiered' && log.bwTier === 'weighted')
  ) {
    return 'external_load';
  }
  return 'bodyweight';
}

export function formatDurationCompact(sec: number | null | undefined): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return 'Unavailable';
  const rounded = Math.round(sec);
  const h = Math.floor(rounded / 3600);
  const m = Math.floor((rounded % 3600) / 60);
  const s = rounded % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function computeSessionAnalytics(input: {
  sessionId: string;
  sessionRecord?: WorkoutSessionRecord;
  sets: WorkoutSetLog[];
  exercises: ExerciseDefinition[];
  prMap: Record<string, ExercisePRSummary>;
  isLegacyGrouped?: boolean;
}): ComputedWorkoutSummary {
  const { sessionId, sessionRecord, exercises, prMap } = input;
  const exerciseMap = new Map(exercises.map((e) => [e.id, e]));
  const sortedSets = [...input.sets]
    .filter((s) => !s.deletedAtIso)
    .sort((a, b) => Date.parse(a.timestampIso) - Date.parse(b.timestampIso));

  const isLegacyGrouped =
    input.isLegacyGrouped ??
    (!sessionRecord && sortedSets.every((s) => !s.sessionId));

  const hasAnySetType = sortedSets.some((s) => s.setType !== undefined);
  let workingSetsCount = 0;
  let warmupSetsCount = 0;

  let externalLoadSetsCount = 0;
  let externalLoadVolumeKg = 0;
  let bodyweightSetsCount = 0;
  let bodyweightTotalReps = 0;
  let timedSetsCount = 0;
  let timedDurationSum = 0;
  let hasTimedDuration = false;
  let totalWorkingReps = 0;

  let timedSetDenominator = 0;
  let timedActiveSum = 0;

  const prSetIds: string[] = [];
  const formScores: number[] = [];
  let poseAssessedCount = 0;
  let poseUnableCount = 0;

  const breakdownMap = new Map<
    string,
    {
      exerciseId: string;
      exerciseName: string;
      modality: ExerciseModality;
      workingSets: number;
      warmupSets: number;
      totalWorkingReps: number;
      externalLoadVolumeKg: number;
      timedDurationSec: number | null;
      bestWeightKg: number | null;
      bestEst1RM: number | null;
      formScores: number[];
      hasPR: boolean;
      sets: WorkoutSetLog[];
    }
  >();

  const timeline: WorkoutTimelineItem[] = [];

  sortedSets.forEach((log, idx) => {
    const ex = exerciseMap.get(log.exerciseId);
    const exerciseName = ex?.name ?? log.exerciseId;
    const modality = classifySetModality(log, ex);
    const isWarmup = log.setType === 'warmup';
    const isPR = prMap[log.exerciseId]?.prSetIds.has(log.id) ?? false;

    if (isPR) prSetIds.push(log.id);

    if (log.formAssessment?.status === 'assessed') {
      poseAssessedCount += 1;
      formScores.push(log.formAssessment.score);
    } else if (log.formAssessment?.status === 'unable_to_assess') {
      poseUnableCount += 1;
    }

    if (typeof log.activeDurationSec === 'number' && Number.isFinite(log.activeDurationSec)) {
      timedSetDenominator += 1;
      timedActiveSum += log.activeDurationSec;
    }

    if (isWarmup) {
      warmupSetsCount += 1;
    } else {
      workingSetsCount += 1;
      if (modality === 'duration') {
        timedSetsCount += 1;
        const dur =
          typeof log.activeDurationSec === 'number'
            ? log.activeDurationSec
            : typeof log.targetDurationSec === 'number'
              ? log.targetDurationSec
              : null;
        if (dur !== null) {
          timedDurationSum += dur;
          hasTimedDuration = true;
        }
      } else if (modality === 'external_load') {
        externalLoadSetsCount += 1;
        externalLoadVolumeKg = round2(externalLoadVolumeKg + log.volumeKg);
        totalWorkingReps += log.reps;
      } else {
        bodyweightSetsCount += 1;
        bodyweightTotalReps += log.reps;
        totalWorkingReps += log.reps;
      }
    }

    let row = breakdownMap.get(log.exerciseId);
    if (!row) {
      row = {
        exerciseId: log.exerciseId,
        exerciseName,
        modality,
        workingSets: 0,
        warmupSets: 0,
        totalWorkingReps: 0,
        externalLoadVolumeKg: 0,
        timedDurationSec: null,
        bestWeightKg: null,
        bestEst1RM: null,
        formScores: [],
        hasPR: false,
        sets: [],
      };
      breakdownMap.set(log.exerciseId, row);
    }
    row.sets.push(log);
    if (isPR) row.hasPR = true;
    if (log.formAssessment?.status === 'assessed') {
      row.formScores.push(log.formAssessment.score);
    }
    if (isWarmup) {
      row.warmupSets += 1;
    } else {
      row.workingSets += 1;
      if (modality === 'duration') {
        const dur =
          typeof log.activeDurationSec === 'number'
            ? log.activeDurationSec
            : typeof log.targetDurationSec === 'number'
              ? log.targetDurationSec
              : null;
        if (dur !== null) {
          row.timedDurationSec = (row.timedDurationSec ?? 0) + dur;
        }
      } else {
        row.totalWorkingReps += log.reps;
        if (modality === 'external_load') {
          row.externalLoadVolumeKg = round2(row.externalLoadVolumeKg + log.volumeKg);
        }
      }
      if (row.bestWeightKg === null || log.enteredWeightKg > row.bestWeightKg) {
        row.bestWeightKg = log.enteredWeightKg;
      }
      if (
        typeof log.estimated1RM === 'number' &&
        (row.bestEst1RM === null || log.estimated1RM > row.bestEst1RM)
      ) {
        row.bestEst1RM = log.estimated1RM;
      }
    }

    timeline.push({
      id: log.id,
      setIndex: idx + 1,
      timestampIso: log.timestampIso,
      exerciseId: log.exerciseId,
      exerciseName,
      setType: log.setType ?? null,
      modality,
      enteredWeightKg: log.enteredWeightKg,
      loadMode: log.loadMode,
      bwTier: log.bwTier,
      reps: log.reps,
      activeDurationSec: log.activeDurationSec ?? null,
      restDurationSec: log.restDurationSec ?? null,
      pausedDurationSec: log.pausedDurationSec ?? null,
      interruptedDurationSec: log.interruptedDurationSec ?? null,
      formScore: log.formAssessment?.status === 'assessed' ? log.formAssessment.score : null,
      formStatus: log.formAssessment?.status ?? null,
      isPR,
    });
  });

  const perSetActive = sumNullable(sortedSets.map((s) => s.activeDurationSec));
  const perSetRest = sumNullable(sortedSets.map((s) => s.restDurationSec));
  const perSetPaused = sumNullable(sortedSets.map((s) => s.pausedDurationSec));
  const perSetSetup = sumNullable(sortedSets.map((s) => s.setupDurationSec));
  const perSetInterrupted = sumNullable(sortedSets.map((s) => s.interruptedDurationSec));
  const perSetUnknown = sumNullable(sortedSets.map((s) => s.unknownElapsedSec));

  const activeDurationSec = perSetActive ?? sessionRecord?.activeDurationSec ?? null;
  const restDurationSec = perSetRest ?? sessionRecord?.restDurationSec ?? null;
  const pausedDurationSec = perSetPaused ?? sessionRecord?.pausedDurationSec ?? null;
  const setupDurationSec = perSetSetup ?? sessionRecord?.setupDurationSec ?? null;
  const interruptedDurationSec =
    perSetInterrupted ?? sessionRecord?.interruptedDurationSec ?? null;
  const unknownElapsedSec = perSetUnknown ?? sessionRecord?.unknownElapsedSec ?? null;

  const hasTimingBuckets =
    activeDurationSec !== null ||
    restDurationSec !== null ||
    pausedDurationSec !== null ||
    setupDurationSec !== null ||
    interruptedDurationSec !== null ||
    unknownElapsedSec !== null;

  let totalDurationSec: number | null = null;
  if (hasTimingBuckets) {
    totalDurationSec =
      (activeDurationSec ?? 0) +
      (restDurationSec ?? 0) +
      (pausedDurationSec ?? 0) +
      (setupDurationSec ?? 0) +
      (interruptedDurationSec ?? 0) +
      (unknownElapsedSec ?? 0);
  } else if (sessionRecord?.startedAtIso && sessionRecord?.endedAtIso) {
    const diff = Math.round(
      (Date.parse(sessionRecord.endedAtIso) - Date.parse(sessionRecord.startedAtIso)) / 1000,
    );
    if (Number.isFinite(diff) && diff >= 0) {
      totalDurationSec = diff;
    }
  }

  const effectiveElapsedSec =
    (activeDurationSec ?? 0) +
    (restDurationSec ?? 0) +
    (pausedDurationSec ?? 0) +
    (setupDurationSec ?? 0);

  const activeExercisePct =
    effectiveElapsedSec > 0 && activeDurationSec !== null
      ? round1((activeDurationSec / effectiveElapsedSec) * 100)
      : null;

  const workingSetsPer10Min =
    effectiveElapsedSec > 0 && hasTimingBuckets
      ? round2(workingSetsCount / (effectiveElapsedSec / 600))
      : null;

  const externalLoadVolumeKgPerMin =
    effectiveElapsedSec > 0 && hasTimingBuckets && externalLoadSetsCount > 0
      ? round2(externalLoadVolumeKg / (effectiveElapsedSec / 60))
      : null;

  const averageSetDurationSec =
    timedSetDenominator > 0 ? round1(timedActiveSum / timedSetDenominator) : null;

  const totalSetsCount = sortedSets.length;
  const poseCoveragePct =
    totalSetsCount > 0
      ? round1(((poseAssessedCount + poseUnableCount) / totalSetsCount) * 100)
      : null;
  const averageFormScore =
    formScores.length > 0
      ? round1(formScores.reduce((a, b) => a + b, 0) / formScores.length)
      : null;

  const exerciseBreakdown: ExerciseBreakdownRow[] = Array.from(breakdownMap.values()).map((r) => ({
    exerciseId: r.exerciseId,
    exerciseName: r.exerciseName,
    modality: r.modality,
    workingSets: r.workingSets,
    warmupSets: r.warmupSets,
    totalWorkingReps: r.totalWorkingReps,
    externalLoadVolumeKg: r.externalLoadVolumeKg,
    timedDurationSec: r.timedDurationSec,
    bestWeightKg: r.bestWeightKg,
    bestEst1RM: r.bestEst1RM,
    avgFormScore:
      r.formScores.length > 0
        ? round1(r.formScores.reduce((a, b) => a + b, 0) / r.formScores.length)
        : null,
    hasPR: r.hasPR,
    sets: r.sets,
  }));

  const firstLog = sortedSets[0];
  const lastLog = sortedSets[sortedSets.length - 1];

  return {
    id: sessionId,
    dateKey: sessionRecord?.dateKey ?? firstLog?.dateKey ?? 'Unknown',
    focusLabel:
      sessionRecord?.focusLabel ??
      (isLegacyGrouped ? 'Logged Workout (Legacy)' : 'Workout Session'),
    startedAtIso: sessionRecord?.startedAtIso ?? firstLog?.startedAtIso ?? firstLog?.timestampIso ?? '',
    endedAtIso: sessionRecord?.endedAtIso ?? lastLog?.endedAtIso ?? lastLog?.timestampIso ?? null,
    status: sessionRecord?.status ?? (isLegacyGrouped ? 'legacy' : 'completed'),
    isLegacyGrouped,
    totalDurationSec,
    exercisesCompletedCount: exerciseBreakdown.length,
    workingSetsCount,
    warmupSetsCount: hasAnySetType ? warmupSetsCount : null,
    totalWorkingReps,
    externalLoadSetsCount,
    externalLoadVolumeKg,
    bodyweightSetsCount,
    bodyweightTotalReps,
    timedSetsCount,
    timedTotalDurationSec: hasTimedDuration ? timedDurationSum : null,
    setupDurationSec,
    activeDurationSec,
    restDurationSec,
    pausedDurationSec,
    interruptedDurationSec,
    unknownElapsedSec,
    averageSetDurationSec,
    timedSetDenominator,
    activeExercisePct,
    workingSetsPer10Min,
    externalLoadVolumeKgPerMin,
    prSetIds,
    prCount: prSetIds.length,
    averageFormScore,
    poseAssessedCount,
    poseUnableCount,
    poseCoveragePct,
    exerciseBreakdown,
    timeline,
    sets: sortedSets,
  };
}

export function buildAllSessionSummaries(input: {
  logs: WorkoutSetLog[];
  sessionRecords?: WorkoutSessionRecord[];
  exercises: ExerciseDefinition[];
  prMap: Record<string, ExercisePRSummary>;
}): ComputedWorkoutSummary[] {
  const { logs, sessionRecords = [], exercises, prMap } = input;
  const activeLogs = logs.filter((l) => !l.deletedAtIso);
  if (activeLogs.length === 0) return [];

  const sessionRecordMap = new Map(sessionRecords.map((r) => [r.id, r]));
  const grouped = new Map<string, { isLegacy: boolean; sets: WorkoutSetLog[] }>();

  for (const log of activeLogs) {
    const key = log.sessionId ? log.sessionId : `legacy:${log.dateKey}`;
    const bucket = grouped.get(key) ?? { isLegacy: !log.sessionId, sets: [] };
    bucket.sets.push(log);
    grouped.set(key, bucket);
  }

  const summaries: ComputedWorkoutSummary[] = [];
  for (const [sessionId, bucket] of grouped.entries()) {
    summaries.push(
      computeSessionAnalytics({
        sessionId,
        sessionRecord: sessionRecordMap.get(sessionId),
        sets: bucket.sets,
        exercises,
        prMap,
        isLegacyGrouped: bucket.isLegacy && !sessionRecordMap.has(sessionId),
      }),
    );
  }

  summaries.sort((a, b) => Date.parse(b.startedAtIso) - Date.parse(a.startedAtIso));
  return summaries;
}

export function computeHistoricalProgressSeries(
  summaries: ComputedWorkoutSummary[],
  logs: WorkoutSetLog[],
  exercises: ExerciseDefinition[],
  selectedExerciseId?: string | null,
): HistoricalProgressSeries {
  const exerciseMap = new Map(exercises.map((e) => [e.id, e]));
  const chronological = [...summaries].sort(
    (a, b) => Date.parse(a.startedAtIso) - Date.parse(b.startedAtIso),
  );

  const sessionTrend: SessionTrendPoint[] = chronological.slice(-14).map((s) => ({
    sessionId: s.id,
    dateKey: s.dateKey,
    label: s.dateKey.slice(5),
    externalLoadVolumeKg: s.externalLoadVolumeKg,
    workingSets: s.workingSetsCount,
    activeMinutes: s.activeDurationSec !== null ? round1(s.activeDurationSec / 60) : null,
  }));

  const countByEx = new Map<string, number>();
  for (const log of logs) {
    if (log.deletedAtIso || log.setType === 'warmup' || log.trackingMode === 'duration') continue;
    countByEx.set(log.exerciseId, (countByEx.get(log.exerciseId) ?? 0) + 1);
  }

  const availableExercises = Array.from(countByEx.entries())
    .map(([id, setCount]) => ({
      id,
      name: exerciseMap.get(id)?.name ?? id,
      setCount,
    }))
    .sort((a, b) => b.setCount - a.setCount || a.name.localeCompare(b.name));

  const effectiveId =
    selectedExerciseId && countByEx.has(selectedExerciseId)
      ? selectedExerciseId
      : (availableExercises[0]?.id ?? null);

  const exerciseTrend: ExerciseTrendPoint[] = [];
  if (effectiveId) {
    const byDate = new Map<string, ExerciseTrendPoint>();
    const matching = logs
      .filter((l) => !l.deletedAtIso && l.setType !== 'warmup' && l.trackingMode !== 'duration' && l.exerciseId === effectiveId)
      .sort((a, b) => Date.parse(a.timestampIso) - Date.parse(b.timestampIso));

    for (const log of matching) {
      const prev = byDate.get(log.dateKey);
      const nextEst =
        typeof log.estimated1RM === 'number'
          ? prev?.bestEst1RM != null
            ? Math.max(prev.bestEst1RM, log.estimated1RM)
            : log.estimated1RM
          : prev?.bestEst1RM ?? null;
      byDate.set(log.dateKey, {
        dateKey: log.dateKey,
        timestampIso: log.timestampIso,
        bestEst1RM: nextEst,
        topWeightKg: prev ? Math.max(prev.topWeightKg, log.enteredWeightKg) : log.enteredWeightKg,
        volumeKg: round2((prev?.volumeKg ?? 0) + log.volumeKg),
        reps: (prev?.reps ?? 0) + log.reps,
      });
    }
    exerciseTrend.push(...Array.from(byDate.values()).slice(-16));
  }

  return {
    sessionTrend,
    availableExercises,
    selectedExerciseId: effectiveId,
    exerciseTrend,
  };
}

export type TrackingModeLabel = TrackingCapability;
