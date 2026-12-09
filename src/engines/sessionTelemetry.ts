import type { WorkoutSetLog } from '../types/domain';
import {
  createSyncMetadata,
  DEFAULT_OWNER_ID,
  type ElapsedInterval,
  type TelemetryStateTransition,
  type WorkoutLifecyclePhase,
  type WorkoutSessionRecord,
} from '../types/telemetry';

export const EXTENDED_CLOSURE_THRESHOLD_SEC = 300;

export interface ComputedSetTiming {
  setupDurationSec: number;
  activeDurationSec: number;
  pausedDurationSec: number;
  restDurationSec: number;
  interruptedDurationSec: number;
  unknownElapsedSec: number;
  intervals: ElapsedInterval[];
}

export interface SetTimingInput {
  startedAtMs: number;
  endedAtMs: number;
  transitions: TelemetryStateTransition[];
  setupStartedAtMs?: number | null;
  restStartedAtMs?: number | null;
  restEndedAtMs?: number | null;
}

export interface SessionFinalizeInput {
  id: string;
  dateKey: string;
  focusLabel: string;
  startedAtIso: string;
  endedAtIso: string | null;
  status: 'completed' | 'abandoned' | 'recovered';
  sets: WorkoutSetLog[];
  extraSetupSec?: number;
  extraRestSec?: number;
  nowIso?: string;
  ownerId?: string;
}

export function classifyUnattributedHeartbeatGap(
  lastHeartbeatMs: number,
  currentMs: number,
): { kind: 'active_ok' | 'unknown'; durationSec: number } {
  if (!Number.isFinite(lastHeartbeatMs) || !Number.isFinite(currentMs)) {
    return { kind: 'unknown', durationSec: 0 };
  }
  const deltaSec = Math.max(0, Math.round(Math.abs(currentMs - lastHeartbeatMs) / 1000));
  if (currentMs < lastHeartbeatMs) {
    return { kind: 'unknown', durationSec: deltaSec };
  }
  if (deltaSec > EXTENDED_CLOSURE_THRESHOLD_SEC) {
    return { kind: 'unknown', durationSec: deltaSec };
  }
  return { kind: 'active_ok', durationSec: deltaSec };
}

function clampSeconds(ms: number): number {
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.round(ms / 1000);
}

/**
 * Computes the 6 distinct elapsed-time buckets for a workout set from explicit state transitions
 * and browser lifecycle events (`visibility_hidden`, `pagehide`, `visibility_visible`).
 * Any app closure/hidden gap — even shorter than 300s — is never counted as active exercise time.
 */
export function computeSetTimingFromTransitions(input: SetTimingInput): ComputedSetTiming {
  const { startedAtMs, endedAtMs, transitions, setupStartedAtMs, restStartedAtMs, restEndedAtMs } =
    input;

  let setupDurationSec = 0;
  let activeDurationSec = 0;
  let pausedDurationSec = 0;
  let restDurationSec = 0;
  let interruptedDurationSec = 0;
  let unknownElapsedSec = 0;
  const intervals: ElapsedInterval[] = [];

  if (
    typeof setupStartedAtMs === 'number' &&
    Number.isFinite(setupStartedAtMs) &&
    Number.isFinite(startedAtMs)
  ) {
    if (startedAtMs >= setupStartedAtMs) {
      const sec = clampSeconds(startedAtMs - setupStartedAtMs);
      setupDurationSec += sec;
      if (sec > 0) {
        intervals.push({
          startedAtMs: setupStartedAtMs,
          endedAtMs: startedAtMs,
          kind: 'setup',
          durationSec: sec,
        });
      }
    } else {
      unknownElapsedSec += clampSeconds(setupStartedAtMs - startedAtMs);
    }
  }

  if (
    typeof restStartedAtMs === 'number' &&
    typeof restEndedAtMs === 'number' &&
    Number.isFinite(restStartedAtMs) &&
    Number.isFinite(restEndedAtMs)
  ) {
    if (restEndedAtMs >= restStartedAtMs) {
      const sec = clampSeconds(restEndedAtMs - restStartedAtMs);
      restDurationSec += sec;
      if (sec > 0) {
        intervals.push({
          startedAtMs: restStartedAtMs,
          endedAtMs: restEndedAtMs,
          kind: 'rest',
          durationSec: sec,
        });
      }
    } else {
      unknownElapsedSec += clampSeconds(restStartedAtMs - restEndedAtMs);
    }
  }

  if (!Number.isFinite(startedAtMs) || !Number.isFinite(endedAtMs)) {
    return {
      setupDurationSec,
      activeDurationSec,
      pausedDurationSec,
      restDurationSec,
      interruptedDurationSec,
      unknownElapsedSec,
      intervals,
    };
  }

  if (endedAtMs < startedAtMs) {
    const skewedSec = clampSeconds(startedAtMs - endedAtMs);
    unknownElapsedSec += skewedSec;
    intervals.push({
      startedAtMs: endedAtMs,
      endedAtMs: startedAtMs,
      kind: 'unknown',
      durationSec: skewedSec,
      reason: 'inverted_set_timestamps',
    });
    return {
      setupDurationSec,
      activeDurationSec,
      pausedDurationSec,
      restDurationSec,
      interruptedDurationSec,
      unknownElapsedSec,
      intervals,
    };
  }

  // Filter transitions relevant inside [startedAtMs, endedAtMs]
  const sorted = [...transitions].sort((a, b) => a.atMs - b.atMs);
  let currentPhase: WorkoutLifecyclePhase = 'active';
  for (const tr of sorted) {
    if (tr.atMs <= startedAtMs) {
      currentPhase = tr.to;
    } else {
      break;
    }
  }

  let cursorMs = startedAtMs;
  for (const tr of sorted) {
    if (tr.atMs <= startedAtMs) continue;
    if (tr.atMs >= endedAtMs) {
      break;
    }

    const deltaMs = tr.atMs - cursorMs;
    const sec = clampSeconds(deltaMs);
    if (sec > 0) {
      const bucket = phaseToBucket(currentPhase);
      if (bucket === 'active') activeDurationSec += sec;
      else if (bucket === 'paused') pausedDurationSec += sec;
      else if (bucket === 'interrupted') interruptedDurationSec += sec;
      else if (bucket === 'unknown') unknownElapsedSec += sec;
      intervals.push({
        startedAtMs: cursorMs,
        endedAtMs: tr.atMs,
        kind: bucket,
        durationSec: sec,
        reason: tr.reason,
      });
    }
    cursorMs = tr.atMs;
    currentPhase = tr.to;
  }

  // Trailing segment up to endedAtMs
  if (endedAtMs > cursorMs) {
    const trailingSec = clampSeconds(endedAtMs - cursorMs);
    if (trailingSec > 0) {
      // If set ended while still stuck in interrupted without an explicit resume/visibility_visible,
      // treat that unclosed segment as interrupted (never active!)
      const bucket = phaseToBucket(currentPhase);
      if (bucket === 'active') activeDurationSec += trailingSec;
      else if (bucket === 'paused') pausedDurationSec += trailingSec;
      else if (bucket === 'interrupted') interruptedDurationSec += trailingSec;
      else if (bucket === 'unknown') unknownElapsedSec += trailingSec;
      intervals.push({
        startedAtMs: cursorMs,
        endedAtMs,
        kind: bucket,
        durationSec: trailingSec,
      });
    }
  }

  return {
    setupDurationSec,
    activeDurationSec,
    pausedDurationSec,
    restDurationSec,
    interruptedDurationSec,
    unknownElapsedSec,
    intervals,
  };
}

function phaseToBucket(
  phase: WorkoutLifecyclePhase,
): 'active' | 'paused' | 'interrupted' | 'unknown' {
  switch (phase) {
    case 'active':
      return 'active';
    case 'paused':
      return 'paused';
    case 'interrupted':
      return 'interrupted';
    default:
      return 'unknown';
  }
}

export interface SetTelemetrySummary {
  startedAtIso: string | null;
  endedAtIso: string | null;
  setupDurationSec: number | null;
  activeDurationSec: number | null;
  restDurationSec: number | null;
  pausedDurationSec: number | null;
  interruptedDurationSec: number | null;
  unknownElapsedSec: number | null;
}

/**
 * Returns explicit null for pre-v3 historical workout logs that lacked v3 telemetry fields.
 * Never fabricates missing durations as zeroes.
 */
export function getSetTelemetrySummary(log: WorkoutSetLog): SetTelemetrySummary | null {
  const hasTelemetry =
    log.startedAtIso !== undefined ||
    log.endedAtIso !== undefined ||
    typeof log.activeDurationSec === 'number' ||
    typeof log.setupDurationSec === 'number' ||
    typeof log.pausedDurationSec === 'number' ||
    typeof log.restDurationSec === 'number' ||
    typeof log.interruptedDurationSec === 'number' ||
    typeof log.unknownElapsedSec === 'number';

  if (!hasTelemetry) {
    return null;
  }

  return {
    startedAtIso: log.startedAtIso ?? null,
    endedAtIso: log.endedAtIso ?? null,
    setupDurationSec: log.setupDurationSec ?? null,
    activeDurationSec: log.activeDurationSec ?? null,
    restDurationSec: log.restDurationSec ?? null,
    pausedDurationSec: log.pausedDurationSec ?? null,
    interruptedDurationSec: log.interruptedDurationSec ?? null,
    unknownElapsedSec: log.unknownElapsedSec ?? null,
  };
}

export function reconcileSession(prior: WorkoutSessionRecord, logs: WorkoutSetLog[], nowIso: string) {
  const sets = logs.filter(log => log.sessionId === prior.id)
    .sort((a, b) => Date.parse(a.timestampIso) - Date.parse(b.timestampIso));
  return {
    ...prior,
    ...finalizeWorkoutSessionRecord({ ...prior, sets, nowIso }),
    createdAtIso: prior.createdAtIso,
    revision: prior.revision + 1,
  };
}

function sumNullable(values: Array<number | null | undefined>, extra = 0): number | null {
  const present = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (present.length === 0 && extra === 0) return null;
  return present.reduce((sum, v) => sum + v, extra);
}

export function finalizeWorkoutSessionRecord(input: SessionFinalizeInput): WorkoutSessionRecord {
  const nowIso = input.nowIso ?? input.endedAtIso ?? new Date().toISOString();
  const meta = createSyncMetadata(input.id, nowIso, 3, input.ownerId ?? DEFAULT_OWNER_ID);

  const workingSetIds: string[] = [];
  const warmupSetIds: string[] = [];
  for (const s of input.sets) {
    if (s.setType === 'warmup') {
      warmupSetIds.push(s.id);
    } else {
      workingSetIds.push(s.id);
    }
  }

  return {
    id: input.id,
    ownerId: meta.ownerId,
    dateKey: input.dateKey,
    focusLabel: input.focusLabel,
    startedAtIso: input.startedAtIso,
    endedAtIso: input.endedAtIso,
    status: input.status,
    workingSetIds,
    warmupSetIds,
    setupDurationSec: sumNullable(
      input.sets.map((s) => s.setupDurationSec),
      input.extraSetupSec ?? 0,
    ),
    activeDurationSec: sumNullable(input.sets.map((s) => s.activeDurationSec)),
    restDurationSec: sumNullable(
      input.sets.map((s) => s.restDurationSec),
      input.extraRestSec ?? 0,
    ),
    pausedDurationSec: sumNullable(input.sets.map((s) => s.pausedDurationSec)),
    interruptedDurationSec: sumNullable(input.sets.map((s) => s.interruptedDurationSec)),
    unknownElapsedSec: sumNullable(input.sets.map((s) => s.unknownElapsedSec)),
    createdAtIso: meta.createdAtIso,
    updatedAtIso: meta.updatedAtIso,
    revision: meta.revision,
    deletedAtIso: null,
    schemaVersion: 3,
  };
}
