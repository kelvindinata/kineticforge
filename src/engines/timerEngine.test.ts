import { describe, it, expect } from 'vitest';
import {
  createCountdownTimer,
  createIntervalTimer,
  tickTimer,
} from './timerEngine';

describe('timerEngine', () => {
  it('calculates remaining seconds strictly from wall-clock timestamps even when callbacks are delayed', () => {
    const startMs = 10_000;
    const timer = createCountdownTimer('rest', 60, startMs);

    // Jump straight forward by 23.4 seconds (simulating throttled background callback)
    const step = tickTimer(timer, startMs + 23_400, false);
    expect(step.nextTimer.remainingMs).toBe(36_600);
    expect(step.remainingSeconds).toBe(37);
    expect(step.nextTimer.status).toBe('running');
  });

  it('advances while hidden and suppresses missed intermediate audio cues on return (no beep burst)', () => {
    const startMs = 0;
    const timer = createCountdownTimer('rest', 10, startMs);

    // Backgrounded from t=1s to t=9.2s (missed 3, 2, 1 countdown ticks while hidden!)
    const hiddenTick = tickTimer(timer, 9_200, true);
    expect(hiddenTick.audioCue).toBeNull(); // no audio while hidden

    // User returns to foreground at t=9.2s -> should NOT replay missed ticks from 3s/2s, only normal cue if any
    const resumeTick = tickTimer(hiddenTick.nextTimer, 9_250, false);
    expect(resumeTick.audioCue).toBeNull();

    // Completes cleanly at t=10.1s -> fires single 'rest_done' cue
    const doneTick = tickTimer(resumeTick.nextTimer, 10_100, false);
    expect(doneTick.nextTimer.status).toBe('completed');
    expect(doneTick.audioCue).toBe('rest_done');
  });

  it('advances interval work/rest rounds accurately across background jumps without replaying missed transitions', () => {
    const startMs = 0;
    // 3 rounds of 30s work / 15s rest (total 120s: W1 0-30, R1 30-45, W2 45-75, R2 75-90, W3 90-120)
    const timer = createIntervalTimer(30, 15, 3, startMs);

    // Normal tick inside Work Round 1
    const s1 = tickTimer(timer, 10_000, false);
    expect(s1.nextTimer.phase).toBe('work');
    expect(s1.nextTimer.currentRound).toBe(1);

    // Background jump straight to t=50s (now inside Work Round 2 — skipped R1 transition while hidden)
    const s2 = tickTimer(s1.nextTimer, 50_000, false);
    expect(s2.nextTimer.phase).toBe('work');
    expect(s2.nextTimer.currentRound).toBe(2);
    expect(s2.remainingSeconds).toBe(25);
    // Jumped >1 phase boundary (stalled/backgrounded) -> suppress burst of missed transition cues
    expect(s2.audioCue).toBeNull();

    // Normal single boundary crossing from Work 2 (74.5s) -> Rest 2 (75.1s) fires cue
    const preBoundary = tickTimer(s2.nextTimer, 74_500, false);
    const crossed = tickTimer(preBoundary.nextTimer, 75_100, false);
    expect(crossed.nextTimer.phase).toBe('rest');
    expect(crossed.audioCue).toBe('rest_start');
  });

  it('emits ten_sec once at 10s on timers > 11s and counts down 5..1 in sync with wall clock', () => {
    const startMs = 1000;
    const rest = createCountdownTimer('rest', 60, startMs);

    const beforeTen = tickTimer({ ...rest, lastTickMs: startMs + 49_800 }, startMs + 49_900, false);
    expect(beforeTen.audioCue).toBeNull();

    const atTen = tickTimer(beforeTen.nextTimer, startMs + 50_100, false);
    expect(atTen.remainingSeconds).toBe(10);
    expect(atTen.audioCue).toBe('ten_sec');

    const repeatAtTen = tickTimer(atTen.nextTimer, startMs + 50_300, false);
    expect(repeatAtTen.audioCue).toBeNull();

    const beforeFive = tickTimer({ ...repeatAtTen.nextTimer, lastTickMs: startMs + 54_800 }, startMs + 54_900, false);
    const atFive = tickTimer(beforeFive.nextTimer, startMs + 55_100, false);
    expect(atFive.remainingSeconds).toBe(5);
    expect(atFive.audioCue).toBe('tick');
  });
});
