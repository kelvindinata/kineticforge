import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Square, Timer } from 'lucide-react';
import {
  buildVoiceScripts,
  playAudioCue,
  voiceCoach,
  type VoiceCoachConfig,
} from '../../adapters/audioCoach';
import { getCountdownClipId } from '../../data/voiceManifest';
import {
  createCountdownTimer,
  createIntervalTimer,
  tickTimer,
  type WallClockTimer,
} from '../../engines/timerEngine';

interface WorkoutTimerBarProps {
  defaultRestSeconds: number;
  voiceConfig: VoiceCoachConfig;
  externalRestTrigger?: { id: number; seconds: number } | null;
  externalIntervalPreset?: { id: number; workSec: number; restSec: number; rounds: number } | null;
  skipRest?: number;
  compactHidden?: boolean;
  onGuidedRestEnd?: (id: number) => void;
  onGuidedRestCancel?: () => void;
  guided?: boolean;
  onRunningChange: (running: boolean) => void;
}

function clampInt(raw: string, min: number, fallback: number): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? Math.max(min, n) : fallback;
}

export function WorkoutTimerBar({
  defaultRestSeconds,
  voiceConfig,
  externalRestTrigger,
  externalIntervalPreset,
  skipRest,
  compactHidden = false, guided = false, onGuidedRestEnd, onGuidedRestCancel,
  onRunningChange,
}: WorkoutTimerBarProps) {
  const [tab, setTab] = useState<'rest' | 'interval'>('rest');
  const [restDuration, setRestDuration] = useState(defaultRestSeconds);
  const [workDraft, setWorkDraft] = useState('40');
  const [intervalRestDraft, setIntervalRestDraft] = useState('20');
  const [roundsDraft, setRoundsDraft] = useState('4');
  const [timer, setTimer] = useState<WallClockTimer | null>(null);

  const timerRef = useRef<WallClockTimer | null>(null);
  const voiceConfigRef = useRef(voiceConfig);
  const guidedId = useRef<number | null>(null);
  const callbacks = useRef({ onGuidedRestEnd, onGuidedRestCancel });
  callbacks.current = { onGuidedRestEnd, onGuidedRestCancel };

  useEffect(() => {
    voiceConfigRef.current = voiceConfig;
  }, [voiceConfig]);

  useEffect(() => {
    setRestDuration(defaultRestSeconds);
  }, [defaultRestSeconds]);

  const setTimerSynced = (next: WallClockTimer | null) => {
    timerRef.current = next;
    setTimer(next);
  };

  useEffect(() => {
    if (externalIntervalPreset && timerRef.current?.status !== 'running') {
      setTab('interval');
      setWorkDraft(String(externalIntervalPreset.workSec));
      setIntervalRestDraft(String(externalIntervalPreset.restSec));
      setRoundsDraft(String(externalIntervalPreset.rounds));
    }
  }, [externalIntervalPreset]);

  useEffect(() => {
    if (externalRestTrigger) {
      guidedId.current = guided ? externalRestTrigger.id : null;
      setTab('rest');
      setRestDuration(externalRestTrigger.seconds);
      setTimerSynced(createCountdownTimer('rest', externalRestTrigger.seconds, Date.now()));
      const scripts = buildVoiceScripts(voiceConfigRef.current.language, voiceConfigRef.current.tone);
      voiceCoach.announce(
        {
          key: `rest_start:${externalRestTrigger.id}`,
          category: 'rest',
          priority: 'high',
          clipId: 'timer_rest_begins',
          text: scripts.restStart(externalRestTrigger.seconds),
          isStillRelevant: () =>
            timerRef.current?.mode === 'rest' && timerRef.current?.status === 'running',
          maxAgeMs: 2500,
        },
        voiceConfigRef.current,
      );
    }
  }, [externalRestTrigger]);

  useEffect(() => {
    if (skipRest && timerRef.current?.mode === 'rest') {
      if (guidedId.current !== null) callbacks.current.onGuidedRestEnd?.(guidedId.current);
      guidedId.current = null;
      voiceCoach.cancelAll();
      setTimerSynced(null);
    }
  }, [skipRest]);
  const isRunning = timer?.status === 'running';
  useEffect(() => {
    onRunningChange(isRunning);
  }, [isRunning, onRunningChange]);

  useEffect(() => {
    return () => {
      onRunningChange(false);
    };
  }, [onRunningChange]);

  // StrictMode-safe ref-backed timer loop synchronized with actual wall-clock timer
  useEffect(() => {
    if (!isRunning) return;

    const advance = () => {
      const current = timerRef.current;
      if (!current || current.status !== 'running') return;
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const step = tickTimer(current, Date.now(), hidden);
      timerRef.current = step.nextTimer;
      setTimer(step.nextTimer);

      if (step.nextTimer.status === 'completed' && guidedId.current !== null) {
        const id = guidedId.current;
        guidedId.current = null;
        callbacks.current.onGuidedRestEnd?.(id);
        return;
      }
      if (step.audioCue) {
        const cfg = voiceConfigRef.current;
        const scripts = buildVoiceScripts(cfg.language, cfg.tone);
        playAudioCue(step.audioCue, cfg.volume ?? 0.9);

        if (step.audioCue === 'ten_sec') {
          voiceCoach.announce(
            {
              key: `timer_10s:${step.nextTimer.phase}:${step.nextTimer.currentRound}`,
              category: 'countdown',
              priority: 'high',
              clipId: 'timer_10s_remaining',
              text: 'Ten seconds remaining.',
              isStillRelevant: () => timerRef.current?.status === 'running',
              maxAgeMs: 1200,
            },
            cfg,
          );
        } else if (step.audioCue === 'tick') {
          const tickClip =
            step.remainingSeconds === 5
              ? 'timer_5s_remaining'
              : (getCountdownClipId(step.remainingSeconds) ?? undefined);
          voiceCoach.announce(
            {
              key: `timer_tick:${step.nextTimer.phase}:${step.remainingSeconds}`,
              category: 'countdown',
              priority: 'critical',
              clipId: tickClip,
              text: scripts.countdownNumber(step.remainingSeconds),
              isStillRelevant: () => timerRef.current?.status === 'running',
              maxAgeMs: 850,
            },
            cfg,
          );
        } else if (step.audioCue === 'rest_done') {
          voiceCoach.announce(
            {
              key: 'timer:rest_done',
              category: 'rest',
              priority: 'high',
              clipId: 'timer_rest_complete',
              text: scripts.restComplete(),
              maxAgeMs: 3000,
            },
            cfg,
          );
        } else if (step.audioCue === 'work_start') {
          voiceCoach.announce(
            {
              key: `timer:work_start:${step.nextTimer.currentRound}`,
              category: 'rest',
              priority: 'high',
              clipId: 'timer_interval_work',
              text: scripts.intervalWork(step.nextTimer.currentRound),
              isStillRelevant: () => timerRef.current?.status === 'running',
              maxAgeMs: 2000,
            },
            cfg,
          );
        } else if (step.audioCue === 'rest_start') {
          voiceCoach.announce(
            {
              key: `timer:rest_start:${step.nextTimer.currentRound}`,
              category: 'rest',
              priority: 'high',
              clipId: 'timer_interval_rest',
              text: scripts.intervalRest(),
              isStillRelevant: () => timerRef.current?.status === 'running',
              maxAgeMs: 2000,
            },
            cfg,
          );
        } else if (step.audioCue === 'interval_done') {
          voiceCoach.announce(
            {
              key: 'timer:interval_done',
              category: 'motivation',
              priority: 'high',
              clipId: 'timer_interval_complete',
              text: scripts.intervalComplete(),
              maxAgeMs: 3000,
            },
            cfg,
          );
        }
      }
    };

    const interval = window.setInterval(advance, 200);
    const onVis = () => advance();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isRunning]);

  const workSec = clampInt(workDraft, 5, 40);
  const remainingSec = timer ? Math.ceil(timer.remainingMs / 1000) : tab === 'rest' ? restDuration : workSec;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const display = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const handleStart = () => {
    voiceCoach.unlock();
    const cfg = voiceConfigRef.current;
    const scripts = buildVoiceScripts(cfg.language, cfg.tone);
    if (tab === 'rest') {
      playAudioCue('tick', cfg.volume ?? 0.9);
      setTimerSynced(createCountdownTimer('rest', restDuration, Date.now()));
      voiceCoach.announce(
        {
          key: `rest_manual:${Date.now()}`,
          category: 'rest',
          priority: 'high',
          clipId: 'timer_rest_begins',
          text: scripts.restStart(restDuration),
          isStillRelevant: () => timerRef.current?.status === 'running',
          maxAgeMs: 2500,
        },
        cfg,
      );
    } else {
      const w = clampInt(workDraft, 5, 40);
      const r = clampInt(intervalRestDraft, 5, 20);
      const rds = clampInt(roundsDraft, 1, 4);
      setWorkDraft(String(w));
      setIntervalRestDraft(String(r));
      setRoundsDraft(String(rds));
      playAudioCue('work_start', cfg.volume ?? 0.9);
      setTimerSynced(createIntervalTimer(w, r, rds, Date.now()));
      voiceCoach.announce(
        {
          key: `interval_start:${Date.now()}`,
          category: 'rest',
          priority: 'high',
          clipId: 'timer_interval_work',
          text: scripts.intervalWork(1),
          isStillRelevant: () => timerRef.current?.status === 'running',
          maxAgeMs: 2000,
        },
        cfg,
      );
    }
  };

  const handleStop = () => {
    if (guidedId.current !== null) {
      callbacks.current.onGuidedRestCancel?.();
      callbacks.current.onGuidedRestEnd?.(guidedId.current);
      guidedId.current = null;
    }
    voiceCoach.cancelAll();
    setTimerSynced(null);
  };

  // In Focus Mode stay mounted so running timers survive toggling Focus on/off
  if (compactHidden) {
    if (!isRunning) return null;
    return (
      <div className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-[#111827] px-3 py-2 text-xs">
        <span className="flex items-center gap-1.5 font-semibold text-amber-300">
          <Timer className="h-4 w-4" />
          {timer?.mode === 'interval' ? `${timer.phase.toUpperCase()} R${timer.currentRound}/${timer.totalRounds}` : 'REST'}
        </span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-lg font-bold text-white tabular-nums">{display}</span>
          <button
            type="button"
            onClick={handleStop}
            className="rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-200"
          >
            Stop
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Timer className="h-4 w-4 text-amber-400" />
          <div className="flex rounded-lg border border-white/10 bg-[#090D16] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                handleStop();
                setTab('rest');
              }}
              className={`rounded-md px-2.5 py-1 font-semibold ${
                tab === 'rest' ? 'bg-[#1E293B] text-white' : 'text-slate-400'
              }`}
            >
              Rest Timer
            </button>
            <button
              type="button"
              onClick={() => {
                handleStop();
                setTab('interval');
              }}
              className={`rounded-md px-2.5 py-1 font-semibold ${
                tab === 'interval' ? 'bg-[#1E293B] text-white' : 'text-slate-400'
              }`}
            >
              Interval Mode
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {timer && timer.mode === 'interval' && (
            <span className="rounded-md bg-white/5 px-2 py-0.5 font-mono text-[11px] uppercase text-cyan-300 tabular-nums">
              {timer.phase} · R{timer.currentRound}/{timer.totalRounds}
            </span>
          )}
          <span
            className={`font-mono text-2xl font-bold tabular-nums ${
              timer?.status === 'completed'
                ? 'text-emerald-400'
                : timer?.phase === 'work'
                  ? 'text-amber-400'
                  : 'text-slate-100'
            }`}
          >
            {display}
          </span>
        </div>
      </div>

      {tab === 'interval' && !isRunning && (
        <div className="mb-2.5 grid grid-cols-3 gap-2 text-[11px]">
          <label className="space-y-0.5">
            <span className="text-slate-400">Work (s)</span>
            <input
              type="text"
              inputMode="numeric"
              value={workDraft}
              onChange={(e) => setWorkDraft(e.target.value.replace(/[^\d]/g, ''))}
              onBlur={() => setWorkDraft(String(clampInt(workDraft, 5, 40)))}
              className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#090D16] px-2 font-mono text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-400">Rest (s)</span>
            <input
              type="text"
              inputMode="numeric"
              value={intervalRestDraft}
              onChange={(e) => setIntervalRestDraft(e.target.value.replace(/[^\d]/g, ''))}
              onBlur={() => setIntervalRestDraft(String(clampInt(intervalRestDraft, 5, 20)))}
              className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#090D16] px-2 font-mono text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-400">Rounds</span>
            <input
              type="text"
              inputMode="numeric"
              value={roundsDraft}
              onChange={(e) => setRoundsDraft(e.target.value.replace(/[^\d]/g, ''))}
              onBlur={() => setRoundsDraft(String(clampInt(roundsDraft, 1, 4)))}
              className="min-h-[40px] w-full rounded-lg border border-white/10 bg-[#090D16] px-2 font-mono text-slate-100 tabular-nums"
            />
          </label>
        </div>
      )}

      <div className="flex items-center gap-2">
        {!isRunning ? (
          <button
            type="button"
            onClick={handleStart}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1E293B] px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700"
          >
            <Play className="h-3.5 w-3.5" />
            {tab === 'rest' ? `Start ${restDuration}s Rest` : 'Start Intervals'}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleStop}
            className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/20 px-3 text-xs font-semibold text-rose-200"
          >
            <Square className="h-3.5 w-3.5" />
            Stop Timer
          </button>
        )}
        {timer && (
          <button
            type="button"
            aria-label="Reset timer"
            onClick={handleStop}
            className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-white/10 bg-[#090D16] text-slate-300"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
