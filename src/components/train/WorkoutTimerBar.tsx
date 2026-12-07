import { useEffect, useState } from 'react';
import { Play, RotateCcw, Square, Timer } from 'lucide-react';
import { playAudioCue, speakCoachCue } from '../../adapters/audioCoach';
import {
  createCountdownTimer,
  createIntervalTimer,
  tickTimer,
  type WallClockTimer,
} from '../../engines/timerEngine';

interface WorkoutTimerBarProps {
  defaultRestSeconds: number;
  voiceCuesEnabled: boolean;
  externalRestTrigger?: { id: number; seconds: number } | null;
  onRunningChange: (running: boolean) => void;
}

export function WorkoutTimerBar({
  defaultRestSeconds,
  voiceCuesEnabled,
  externalRestTrigger,
  onRunningChange,
}: WorkoutTimerBarProps) {
  const [tab, setTab] = useState<'rest' | 'interval'>('rest');
  const [restDuration, setRestDuration] = useState(defaultRestSeconds);
  const [workSec, setWorkSec] = useState(40);
  const [intervalRestSec, setIntervalRestSec] = useState(20);
  const [rounds, setRounds] = useState(4);
  const [timer, setTimer] = useState<WallClockTimer | null>(null);

  useEffect(() => {
    setRestDuration(defaultRestSeconds);
  }, [defaultRestSeconds]);

  useEffect(() => {
    if (externalRestTrigger) {
      setTab('rest');
      setRestDuration(externalRestTrigger.seconds);
      setTimer(createCountdownTimer('rest', externalRestTrigger.seconds, Date.now()));
    }
  }, [externalRestTrigger]);

  const isRunning = timer?.status === 'running';
  useEffect(() => {
    onRunningChange(isRunning);
  }, [isRunning, onRunningChange]);

  useEffect(() => {
    if (!timer || timer.status !== 'running') return;

    const advance = () => {
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      setTimer((prev) => {
        if (!prev || prev.status !== 'running') return prev;
        const step = tickTimer(prev, Date.now(), hidden);
        if (step.audioCue) {
          playAudioCue(step.audioCue);
          if (step.audioCue === 'rest_done') speakCoachCue('Rest complete. Next set.', voiceCuesEnabled);
          if (step.audioCue === 'work_start') speakCoachCue('Work!', voiceCuesEnabled);
          if (step.audioCue === 'rest_start') speakCoachCue('Rest.', voiceCuesEnabled);
          if (step.audioCue === 'interval_done') speakCoachCue('Interval complete!', voiceCuesEnabled);
        }
        return step.nextTimer;
      });
    };

    const interval = window.setInterval(advance, 200);
    const onVis = () => advance();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [timer?.status, voiceCuesEnabled]);

  const remainingSec = timer ? Math.ceil(timer.remainingMs / 1000) : tab === 'rest' ? restDuration : workSec;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const display = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const handleStart = () => {
    if (tab === 'rest') {
      setTimer(createCountdownTimer('rest', restDuration, Date.now()));
    } else {
      playAudioCue('work_start');
      setTimer(createIntervalTimer(workSec, intervalRestSec, rounds, Date.now()));
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-[#111827] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Timer className="h-4 w-4 text-amber-400" />
          <div className="flex rounded-lg border border-white/10 bg-[#090D16] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setTimer(null);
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
                setTimer(null);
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
              type="number"
              min={5}
              value={workSec}
              onChange={(e) => setWorkSec(Math.max(5, Number(e.target.value) || 30))}
              className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#090D16] px-2 font-mono text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-400">Rest (s)</span>
            <input
              type="number"
              min={5}
              value={intervalRestSec}
              onChange={(e) => setIntervalRestSec(Math.max(5, Number(e.target.value) || 15))}
              className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#090D16] px-2 font-mono text-slate-100 tabular-nums"
            />
          </label>
          <label className="space-y-0.5">
            <span className="text-slate-400">Rounds</span>
            <input
              type="number"
              min={1}
              value={rounds}
              onChange={(e) => setRounds(Math.max(1, Number(e.target.value) || 3))}
              className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#090D16] px-2 font-mono text-slate-100 tabular-nums"
            />
          </label>
        </div>
      )}

      <div className="flex items-center gap-2">
        {!isRunning ? (
          <button
            type="button"
            onClick={handleStart}
            className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1E293B] px-3 text-xs font-semibold text-slate-100 hover:bg-slate-700"
          >
            <Play className="h-3.5 w-3.5" />
            {tab === 'rest' ? `Start ${restDuration}s Rest` : 'Start Intervals'}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setTimer(null)}
            className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-500/20 px-3 text-xs font-semibold text-rose-200 border border-rose-500/30"
          >
            <Square className="h-3.5 w-3.5" />
            Stop Timer
          </button>
        )}
        {timer && (
          <button
            type="button"
            aria-label="Reset timer"
            onClick={() => setTimer(null)}
            className="flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-white/10 bg-[#090D16] text-slate-300"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
