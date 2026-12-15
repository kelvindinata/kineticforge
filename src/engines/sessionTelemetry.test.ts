import { describe, expect, it } from 'vitest';
import {
  classifyUnattributedHeartbeatGap,
  computeSetTimingFromTransitions,
  EXTENDED_CLOSURE_THRESHOLD_SEC,
  finalizeWorkoutSessionRecord,
  getSetTelemetrySummary,
} from './sessionTelemetry';
import type { WorkoutSetLog } from '../types/domain';
import type { TelemetryStateTransition } from '../types/telemetry';

describe('sessionTelemetry', () => {
  it('distinguishes setup, active, paused, rest, interrupted, and unknown durations cleanly', () => {
    const t0 = 1_700_000_000_000;
    const transitions: TelemetryStateTransition[] = [
      { atMs: t0, from: 'idle', to: 'setup', reason: 'user' },
      { atMs: t0 + 5_000, from: 'setup', to: 'active', reason: 'auto' },
      { atMs: t0 + 20_000, from: 'active', to: 'paused', reason: 'user' },
      { atMs: t0 + 35_000, from: 'paused', to: 'active', reason: 'user' },
      { atMs: t0 + 45_000, from: 'active', to: 'rest', reason: 'user' },
      { atMs: t0 + 135_000, from: 'rest', to: 'completed', reason: 'auto' },
    ];

    const res = computeSetTimingFromTransitions({
      startedAtMs: t0 + 5_000,
      endedAtMs: t0 + 45_000,
      setupStartedAtMs: t0,
      restStartedAtMs: t0 + 45_000,
      restEndedAtMs: t0 + 135_000,
      transitions,
    });

    expect(res.setupDurationSec).toBe(5);
    expect(res.activeDurationSec).toBe(25);
    expect(res.pausedDurationSec).toBe(15);
    expect(res.restDurationSec).toBe(90);
    expect(res.interruptedDurationSec).toBe(0);
    expect(res.unknownElapsedSec).toBe(0);
  });

  it('never counts short app closures (<300s) during an active set as active exercise time', () => {
    const t0 = 1_700_000_000_000;
    // 10s active -> 45s pagehide interruption -> 15s active = 25s active, 45s interrupted
    const transitions: TelemetryStateTransition[] = [
      { atMs: t0, from: 'idle', to: 'active', reason: 'user' },
      { atMs: t0 + 10_000, from: 'active', to: 'interrupted', reason: 'pagehide' },
      { atMs: t0 + 55_000, from: 'interrupted', to: 'active', reason: 'visibility_visible' },
      { atMs: t0 + 70_000, from: 'active', to: 'completed', reason: 'user' },
    ];

    const res = computeSetTimingFromTransitions({
      startedAtMs: t0,
      endedAtMs: t0 + 70_000,
      transitions,
    });

    expect(45).toBeLessThan(EXTENDED_CLOSURE_THRESHOLD_SEC);
    expect(res.activeDurationSec).toBe(25);
    expect(res.interruptedDurationSec).toBe(45);
    expect(res.pausedDurationSec).toBe(0);
    expect(res.unknownElapsedSec).toBe(0);
  });

  it('isolates extended app closures (45 minutes) into interruptedDurationSec', () => {
    const t0 = 1_700_000_000_000;
    const fortyFiveMinMs = 45 * 60 * 1000;
    const transitions: TelemetryStateTransition[] = [
      { atMs: t0, from: 'idle', to: 'active', reason: 'user' },
      { atMs: t0 + 12_000, from: 'active', to: 'interrupted', reason: 'visibility_hidden' },
      {
        atMs: t0 + 12_000 + fortyFiveMinMs,
        from: 'interrupted',
        to: 'active',
        reason: 'recovery',
      },
      {
        atMs: t0 + 22_000 + fortyFiveMinMs,
        from: 'active',
        to: 'completed',
        reason: 'user',
      },
    ];

    const res = computeSetTimingFromTransitions({
      startedAtMs: t0,
      endedAtMs: t0 + 22_000 + fortyFiveMinMs,
      transitions,
    });

    expect(res.activeDurationSec).toBe(22);
    expect(res.interruptedDurationSec).toBe(2700);
    expect(res.unknownElapsedSec).toBe(0);
  });

  it('classifies unverified / incomplete lifecycle / unattributed gaps as unknownElapsedSec (never active time)', () => {
    const t0 = 1_700_000_000_000;
    // Unclosed clock-skew transition and large heartbeat gap fallback
    const skewed = computeSetTimingFromTransitions({
      startedAtMs: t0,
      endedAtMs: t0 + 20_000,
      transitions: [
        { atMs: t0, from: 'idle', to: 'active', reason: 'user' },
        { atMs: t0 + 35_000, from: 'active', to: 'completed', reason: 'user' }, // skewed past endedAtMs
      ],
    });
    expect(skewed.activeDurationSec).toBe(20);
    expect(skewed.unknownElapsedSec).toBe(0);

    // Inverted timestamps cannot be trusted -> unknownElapsedSec
    const inverted = computeSetTimingFromTransitions({
      startedAtMs: t0 + 10_000,
      endedAtMs: t0,
      transitions: [],
    });
    expect(inverted.activeDurationSec).toBe(0);
    expect(inverted.unknownElapsedSec).toBe(10);

    // Unattributed OS process freeze without visibility events > threshold -> unknownElapsedSec
    const unattributed = classifyUnattributedHeartbeatGap(t0, t0 + 400_000);
    expect(unattributed.kind).toBe('unknown');
    expect(unattributed.durationSec).toBe(400);
  });

  it('finalizes WorkoutSessionRecord separating working sets vs warmup sets and summing all 6 timing buckets', () => {
    const warmupLog: WorkoutSetLog = {
      id: 'set_wu',
      clientToken: 'tok_wu',
      timestampIso: '2026-12-09T01:02:00.000Z',
      dateKey: '2026-12-09',
      exerciseId: 'bodyweight_squat',
      loadMode: 'bw_tiered',
      enteredWeightKg: 0,
      reps: 12,
      volumeKg: 0,
      estimated1RM: null,
      setType: 'warmup',
      trackingMode: 'manual_reps_weight',
      setupDurationSec: 3,
      activeDurationSec: 20,
      restDurationSec: 45,
      pausedDurationSec: 0,
      interruptedDurationSec: 0,
      unknownElapsedSec: 0,
    };

    const workingTimedLog: WorkoutSetLog = {
      id: 'set_wk',
      clientToken: 'tok_wk',
      timestampIso: '2026-12-09T01:05:00.000Z',
      dateKey: '2026-12-09',
      exerciseId: 'plank_hold',
      loadMode: 'bw_tiered',
      enteredWeightKg: 0,
      reps: 1,
      volumeKg: 0,
      estimated1RM: null,
      setType: 'working',
      trackingMode: 'duration',
      targetDurationSec: 60,
      setupDurationSec: 5,
      activeDurationSec: 60,
      restDurationSec: 90,
      pausedDurationSec: 10,
      interruptedDurationSec: 30,
      unknownElapsedSec: 4,
    };

    const session = finalizeWorkoutSessionRecord({
      id: 'sess_1',
      dateKey: '2026-12-09',
      focusLabel: 'Lower Body + Core',
      startedAtIso: '2026-12-09T01:00:00.000Z',
      endedAtIso: '2026-12-09T01:06:00.000Z',
      status: 'completed',
      sets: [warmupLog, workingTimedLog],
      nowIso: '2026-12-09T01:06:00.000Z',
    });

    expect(session.warmupSetIds).toEqual(['set_wu']);
    expect(session.workingSetIds).toEqual(['set_wk']);
    expect(session.setupDurationSec).toBe(8);
    expect(session.activeDurationSec).toBe(80);
    expect(session.restDurationSec).toBe(135);
    expect(session.pausedDurationSec).toBe(10);
    expect(session.interruptedDurationSec).toBe(30);
    expect(session.unknownElapsedSec).toBe(4);
  });

  it('returns null telemetry for legacy pre-v3 sets lacking timestamps (never fabricates zeroes)', () => {
    const legacyLog: WorkoutSetLog = {
      id: 'legacy_1',
      clientToken: 'tok_leg_1',
      timestampIso: '2026-12-01T00:00:00.000Z',
      dateKey: '2026-12-01',
      exerciseId: 'barbell_squat',
      loadMode: 'bb_total',
      enteredWeightKg: 50,
      reps: 8,
      volumeKg: 400,
      estimated1RM: 63.33,
    };

    expect(getSetTelemetrySummary(legacyLog)).toBeNull();
  });
});
