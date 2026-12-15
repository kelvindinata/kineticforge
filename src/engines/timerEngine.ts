export type TimerMode = 'rest' | 'walkback' | 'interval';
export type TimerPhase = 'rest' | 'walkback' | 'work';
export type TimerStatus = 'idle' | 'running' | 'completed';
export type TimerAudioCue =
  | 'tick'
  | 'ten_sec'
  | 'work_start'
  | 'rest_start'
  | 'rest_done'
  | 'walkback_done'
  | 'interval_done'
  | null;

export interface TimerSegment {
  phase: TimerPhase;
  round: number;
  startMs: number;
  endMs: number;
}

export interface WallClockTimer {
  mode: TimerMode;
  status: TimerStatus;
  phase: TimerPhase;
  currentRound: number;
  totalRounds: number;
  segments: TimerSegment[];
  activeSegmentIndex: number;
  remainingMs: number;
  lastTickMs: number;
  lastAnnouncedSecond: number | null;
}

export function createCountdownTimer(
  mode: 'rest' | 'walkback',
  durationSeconds: number,
  nowMs: number,
): WallClockTimer {
  const durationMs = Math.max(1, Math.round(durationSeconds)) * 1000;
  return {
    mode,
    status: 'running',
    phase: mode,
    currentRound: 1,
    totalRounds: 1,
    segments: [{ phase: mode, round: 1, startMs: nowMs, endMs: nowMs + durationMs }],
    activeSegmentIndex: 0,
    remainingMs: durationMs,
    lastTickMs: nowMs,
    lastAnnouncedSecond: null,
  };
}

export function createIntervalTimer(
  workSeconds: number,
  restSeconds: number,
  totalRounds: number,
  nowMs: number,
): WallClockTimer {
  const rounds = Math.max(1, Math.round(totalRounds));
  const workMs = Math.max(5, Math.round(workSeconds)) * 1000;
  const restMs = Math.max(5, Math.round(restSeconds)) * 1000;

  const segments: TimerSegment[] = [];
  let cursor = nowMs;
  for (let r = 1; r <= rounds; r++) {
    segments.push({ phase: 'work', round: r, startMs: cursor, endMs: cursor + workMs });
    cursor += workMs;
    if (r < rounds) {
      segments.push({ phase: 'rest', round: r, startMs: cursor, endMs: cursor + restMs });
      cursor += restMs;
    }
  }

  return {
    mode: 'interval',
    status: 'running',
    phase: 'work',
    currentRound: 1,
    totalRounds: rounds,
    segments,
    activeSegmentIndex: 0,
    remainingMs: workMs,
    lastTickMs: nowMs,
    lastAnnouncedSecond: null,
  };
}

export function tickTimer(
  timer: WallClockTimer,
  nowMs: number,
  isDocumentHidden: boolean,
): { nextTimer: WallClockTimer; remainingSeconds: number; audioCue: TimerAudioCue } {
  if (timer.status !== 'running' || timer.segments.length === 0) {
    return {
      nextTimer: timer,
      remainingSeconds: Math.ceil(timer.remainingMs / 1000),
      audioCue: null,
    };
  }

  const finalSegment = timer.segments[timer.segments.length - 1];
  const wasDelayedOrStalled = nowMs - timer.lastTickMs > 2500;

  if (nowMs >= finalSegment.endMs) {
    const nextTimer: WallClockTimer = {
      ...timer,
      status: 'completed',
      phase: finalSegment.phase,
      currentRound: finalSegment.round,
      activeSegmentIndex: timer.segments.length - 1,
      remainingMs: 0,
      lastTickMs: nowMs,
      lastAnnouncedSecond: 0,
    };
    const doneCue: TimerAudioCue = isDocumentHidden
      ? null
      : timer.mode === 'walkback'
        ? 'walkback_done'
        : timer.mode === 'interval'
          ? 'interval_done'
          : 'rest_done';
    return { nextTimer, remainingSeconds: 0, audioCue: doneCue };
  }

  // Locate current segment strictly from wall-clock nowMs
  let segIdx = timer.activeSegmentIndex;
  while (segIdx < timer.segments.length - 1 && nowMs >= timer.segments[segIdx].endMs) {
    segIdx += 1;
  }

  const seg = timer.segments[segIdx];
  const remainingMs = Math.max(0, seg.endMs - nowMs);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const segmentAdvanceCount = segIdx - timer.activeSegmentIndex;

  let audioCue: TimerAudioCue = null;
  const segDurationMs = seg.endMs - seg.startMs;

  if (!isDocumentHidden) {
    if (segmentAdvanceCount === 1 && !wasDelayedOrStalled) {
      audioCue = seg.phase === 'work' ? 'work_start' : 'rest_start';
    } else if (
      segmentAdvanceCount === 0 &&
      !wasDelayedOrStalled &&
      remainingSeconds === 10 &&
      segDurationMs > 11_000 &&
      timer.lastAnnouncedSecond !== 10
    ) {
      audioCue = 'ten_sec';
    } else if (
      segmentAdvanceCount === 0 &&
      !wasDelayedOrStalled &&
      remainingSeconds <= 5 &&
      remainingSeconds >= 1 &&
      timer.lastAnnouncedSecond !== remainingSeconds
    ) {
      audioCue = 'tick';
    }
  }

  const nextTimer: WallClockTimer = {
    ...timer,
    phase: seg.phase,
    currentRound: seg.round,
    activeSegmentIndex: segIdx,
    remainingMs,
    lastTickMs: nowMs,
    // Always sync lastAnnouncedSecond to current second so returning from hidden never replays missed ticks
    lastAnnouncedSecond:
      remainingSeconds === 10 || (remainingSeconds <= 5 && remainingSeconds >= 1)
        ? remainingSeconds
        : null,
  };

  return { nextTimer, remainingSeconds, audioCue };
}
