import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flame,
  Play,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import {
  buildVoiceScripts,
  playAudioCue,
  voiceCoach,
  type VoiceCoachConfig,
} from '../../adapters/audioCoach';
import { getCountdownClipId } from '../../data/voiceManifest';
import { RoutineFigure } from './RoutineFigure';
import type { RoutineStep } from '../../data/routines';
import { createCountdownTimer, tickTimer, type WallClockTimer } from '../../engines/timerEngine';

interface RoutineRunnerCardProps {
  camera: {
    active: boolean;
    busy: boolean;
    message: string | null;
    toggle: () => void;
    attachCanvas: (canvas: HTMLCanvasElement | null) => void;
  };
  kind: 'warmup' | 'cooldown';
  steps: RoutineStep[];
  stepIndex: number;
  voiceConfig: VoiceCoachConfig;
  onStepIndexChange: (index: number) => void;
  onCompleteStage: () => void;
  onRunningChange: (running: boolean) => void;
}

export function RoutineRunnerCard({
  camera,
  kind,
  steps,
  stepIndex,
  voiceConfig,
  onStepIndexChange,
  onCompleteStage,
  onRunningChange,
}: RoutineRunnerCardProps) {
  const safeIndex = Math.max(0, Math.min(steps.length - 1, stepIndex));
  const step = steps[safeIndex];
  const [timer, setTimer] = useState<WallClockTimer | null>(null);
  const timerRef = useRef<WallClockTimer | null>(null);
  const voiceConfigRef = useRef(voiceConfig);

  useEffect(() => {
    voiceConfigRef.current = voiceConfig;
  }, [voiceConfig]);

  // Reset running timer if step or stage changes
  useEffect(() => {
    timerRef.current = null;
    setTimer(null);
  }, [kind, safeIndex, step?.id]);

  const isRunning = timer?.status === 'running';
  useEffect(() => {
    onRunningChange(isRunning);
  }, [isRunning, onRunningChange]);

  useEffect(() => {
    return () => onRunningChange(false);
  }, [onRunningChange]);

  useEffect(() => {
    if (!isRunning) return;
    const interval = window.setInterval(() => {
      const current = timerRef.current;
      if (!current || current.status !== 'running') return;
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      const next = tickTimer(current, Date.now(), hidden);
      timerRef.current = next.nextTimer;
      setTimer(next.nextTimer);

      const cfg = voiceConfigRef.current;
      const scripts = buildVoiceScripts(cfg.language, cfg.tone);
      if (next.audioCue === 'tick') {
        playAudioCue('tick', cfg.volume ?? 0.9);
        voiceCoach.announce(
          {
            key: `routine_tick:${kind}:${safeIndex}:${next.remainingSeconds}`,
            category: 'countdown',
            priority: 'critical',
            clipId: getCountdownClipId(next.remainingSeconds) ?? undefined,
            text: scripts.countdownNumber(next.remainingSeconds),
            isStillRelevant: () => timerRef.current?.status === 'running',
            maxAgeMs: 850,
          },
          cfg,
        );
      } else if (next.nextTimer.status === 'completed') {
        playAudioCue('rest_done', cfg.volume ?? 0.9);
        const nextIdx = safeIndex + 1;
        if (nextIdx < steps.length) {
          onStepIndexChange(nextIdx);
        } else {
          if (kind === 'cooldown') {
            voiceCoach.announce(
              {
                key: `routine_done:cooldown:${Date.now()}`,
                category: 'recovery',
                priority: 'high',
                clipId: 'safety_recover',
                text: 'Take a moment to recover.',
                maxAgeMs: 3000,
              },
              cfg,
            );
          }
          onCompleteStage();
        }
      }
    }, 200);
    return () => window.clearInterval(interval);
  }, [isRunning, kind, safeIndex, steps.length, onStepIndexChange, onCompleteStage]);

  if (!step) return null;

  const isIndo = voiceConfig.language === 'id-ID';
  const title = isIndo ? step.nameId : step.name;
  const cueText = step.cue[voiceConfig.language];
  const remainingSec = timer ? Math.ceil(timer.remainingMs / 1000) : step.durationSec;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const timeDisplay = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const speakCurrentStep = () => {
    voiceCoach.unlock();
    const cfg = voiceConfigRef.current;
    playAudioCue('tick', cfg.volume ?? 0.9);
    voiceCoach.announce(
      {
        key: `routine_cue:${step.id}:${Date.now()}`,
        category: 'manual_instruction',
        priority: 'critical',
        text: `${title}. ${cueText}`,
        allowSystemTtsFallback: true,
        maxAgeMs: 5000,
        fallbackBeep: 'tick',
      },
      cfg,
    );
  };

  const handleToggleTimer = () => {
    if (isRunning) {
      voiceCoach.cancelAll();
      timerRef.current = null;
      setTimer(null);
      return;
    }
    voiceCoach.unlock();
    const cfg = voiceConfigRef.current;
    playAudioCue('work_start', cfg.volume ?? 0.9);
    const created = createCountdownTimer('rest', step.durationSec, Date.now());
    timerRef.current = created;
    setTimer(created);
    if (cfg.mode !== 'off') {
      voiceCoach.announce(
        {
          key: `routine_start:${step.id}:${Date.now()}`,
          category: 'instruction',
          priority: 'high',
          text: `${title}. ${cueText}`,
          allowSystemTtsFallback: true,
          isStillRelevant: () => timerRef.current?.status === 'running',
          maxAgeMs: 3500,
        },
        cfg,
      );
    }
  };

  const isWarmup = kind === 'warmup';

  return (
    <div
      data-testid={isWarmup ? 'warmup-runner-card' : 'cooldown-runner-card'}
      className={`rounded-2xl border p-3.5 ${
        isWarmup
          ? 'border-amber-500/40 bg-amber-500/10'
          : 'border-cyan-500/40 bg-cyan-500/10'
      }`}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isWarmup ? (
            <Flame className="h-4 w-4 text-amber-400" />
          ) : (
            <Sparkles className="h-4 w-4 text-cyan-400" />
          )}
          <span
            className={`text-xs font-bold uppercase tracking-wider ${
              isWarmup ? 'text-amber-200' : 'text-cyan-200'
            }`}
          >
            {isWarmup ? 'Guided Warm-Up' : 'Guided Cooldown Stretch'} · Step {safeIndex + 1}/{steps.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onCompleteStage}
          className="flex min-h-[36px] items-center gap-1 rounded-lg border border-white/15 bg-[#090D16] px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800"
        >
          {isWarmup ? <SkipForward className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
          {isWarmup ? 'Skip to Main Workout' : 'Finish Cooldown'}
        </button>
      </div>

      <div className="relative overflow-hidden rounded-xl bg-slate-950">
        {camera.active && (
          <canvas ref={camera.attachCanvas} className="block aspect-[3/4] max-h-[60vh] w-full" aria-label="Live routine skeleton tracking" />
        )}
        <div className={camera.active ? 'absolute right-2 top-2 w-1/4 max-w-28 overflow-hidden rounded-lg [&_svg]:h-auto' : ''}>
          <RoutineFigure id={step.id} title={title}/>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" disabled={camera.busy} onClick={camera.toggle}
          className="min-h-11 rounded-lg border border-teal-400/50 px-3 text-sm text-teal-200 disabled:opacity-50">
          {camera.active ? 'Stop routine camera' : 'Track with camera'}
        </button>
        {camera.message && <span role="status" className="text-xs text-slate-200">{camera.message}</span>}
      </div>
      {/* Step Progress Dots */}
      <div className="mb-2.5 flex gap-1">
        {steps.map((s, idx) => (
          <button
            key={s.id}
            type="button"
            aria-label={`Jump to step ${idx + 1}: ${s.name}`}
            onClick={() => onStepIndexChange(idx)}
            className={`h-1.5 flex-1 rounded-full transition ${
              idx < safeIndex
                ? 'bg-emerald-400'
                : idx === safeIndex
                  ? isWarmup
                    ? 'bg-amber-400'
                    : 'bg-cyan-400'
                  : 'bg-white/15'
            }`}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#090D16] p-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-slate-100">{title}</h3>
          <p className="mt-1 text-xs text-slate-300">{cueText}</p>
        </div>
        <div className="text-right">
          <span className="block text-[10px] uppercase text-slate-400">Timer</span>
          <span
            className={`font-mono text-3xl font-black tabular-nums ${
              isRunning ? (isWarmup ? 'text-amber-400' : 'text-cyan-400') : 'text-slate-100'
            }`}
          >
            {timeDisplay}
          </span>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleToggleTimer}
          className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold ${
            isRunning
              ? 'border border-rose-500/35 bg-rose-500/20 text-rose-200'
              : isWarmup
                ? 'bg-amber-500 text-[#090D16]'
                : 'bg-cyan-500 text-[#090D16]'
          }`}
        >
          {isRunning ? <Square className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {isRunning ? 'Stop Step Timer' : `Start ${step.durationSec}s Timer`}
        </button>

        <button
          type="button"
          onClick={speakCurrentStep}
          aria-label="Speak routine cue"
          className="flex min-h-[44px] items-center gap-1 rounded-xl border border-white/15 bg-[#111827] px-3 text-xs font-semibold text-slate-200"
        >
          <Volume2 className="h-4 w-4 text-cyan-400" />
          Voice
        </button>

        <button
          type="button"
          disabled={safeIndex === 0}
          onClick={() => onStepIndexChange(safeIndex - 1)}
          aria-label="Previous routine step"
          className="flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-white/15 bg-[#111827] text-slate-200 disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            if (safeIndex + 1 < steps.length) {
              onStepIndexChange(safeIndex + 1);
            } else {
              onCompleteStage();
            }
          }}
          className="flex min-h-[44px] items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 text-xs font-bold text-emerald-200"
        >
          {safeIndex + 1 < steps.length ? 'Next' : isWarmup ? 'Start Workout' : 'Done'}
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
