import { guidedPrepSeconds } from '../../engines/guidedPrep';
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
import { getCountdownClipId, VOICE_CLIPS } from '../../data/voiceManifest';
import { RoutineFigure } from './RoutineFigure';
import { ExerciseVideoGuide } from './ExerciseVideoGuide';
import { hasVideoGuide } from '../../data/videoGuides';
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
  autoStart?: boolean;
  paused?: boolean;
  onPause?: () => void;
  onResume?: () => void;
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
  autoStart = false,
  paused = false,
  onPause,
  onResume,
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
  const [prep, setPrep] = useState(false);
  const [standaloneRunning, setStandaloneRunning] = useState(false);
  const timerRef = useRef<WallClockTimer | null>(null);
  const callbacks = useRef({ onStepIndexChange, onCompleteStage, onPause, onResume });
  callbacks.current = { onStepIndexChange, onCompleteStage, onPause, onResume };
  const voiceConfigRef = useRef(voiceConfig);
  voiceConfigRef.current = voiceConfig;
  const isRunning = timer?.status === 'running';
  const armed = (autoStart && !paused) || standaloneRunning;
  const title = voiceConfig.language === 'id-ID' ? step?.nameId : step?.name;
  const cueText = step?.cue[voiceConfig.language];

  useEffect(() => {
    onRunningChange(isRunning);
    return () => onRunningChange(false);
  }, [isRunning, onRunningChange]);

  useEffect(() => {
    timerRef.current = null;
    setTimer(null);
    setPrep(false);
    if (!armed || !step || !title || !cueText) return;
    const cfg = voiceConfigRef.current;
    let preparing = true;
    let active = true;
    const narration = `${title}. ${cueText}`;
    const clip = VOICE_CLIPS['routine_' + step.id];
    const prepSeconds = guidedPrepSeconds(narration,
      cfg.mode !== 'off' && cfg.instructionsEnabled !== false && cfg.volume !== 0,
      cfg.language === 'en-US' ? clip?.bytes : undefined, cfg.rate);
    const setClock = (seconds: number) => {
      const created = createCountdownTimer('rest', seconds, Date.now());
      timerRef.current = created;
      setTimer(created);
      setPrep(preparing);
    };
    setClock(prepSeconds);
    voiceCoach.announce({
      key: `routine_cue:${kind}:${safeIndex}:${Date.now()}`,
      category: 'workout', priority: 'high', clipId: clip?.id, text: narration,
      isStillRelevant: () => active && preparing, allowSystemTtsFallback: true, maxAgeMs: 4500,
      fallbackBeep: cfg.mode !== 'off' && cfg.timersEnabled !== false ? 'tick' : undefined,
    }, cfg);
    const interval = window.setInterval(() => {
      const current = timerRef.current;
      if (!active || !current || current.status !== 'running' || document.hidden) return;
      const result = tickTimer(current, Date.now(), false);
      timerRef.current = result.nextTimer;
      setTimer(result.nextTimer);
      const config = voiceConfigRef.current;
      if (result.nextTimer.status === 'completed') {
        voiceCoach.cancelAll();
        if (preparing) {
          preparing = false;
          if (config.mode !== 'off' && config.timersEnabled !== false) playAudioCue('work_start', config.volume ?? 0.9);
          setClock(step.durationSec);
        } else {
          if (config.mode !== 'off' && config.timersEnabled !== false) playAudioCue('rest_done', config.volume ?? 0.9);
          if (safeIndex + 1 < steps.length) callbacks.current.onStepIndexChange(safeIndex + 1);
          else {
            setStandaloneRunning(false);
            callbacks.current.onCompleteStage();
          }
        }
      } else if (result.audioCue === 'tick' && (!preparing || !voiceCoach.isSpeaking())) {
        voiceCoach.announce({
          key: `routine_tick:${kind}:${safeIndex}:${result.remainingSeconds}`,
          category: 'countdown', priority: 'critical',
          clipId: getCountdownClipId(result.remainingSeconds) ?? undefined,
          text: buildVoiceScripts(config.language, config.tone).countdownNumber(result.remainingSeconds),
          isStillRelevant: () => active && timerRef.current?.status === 'running',
          maxAgeMs: 850, fallbackBeep: config.mode !== 'off' && config.timersEnabled !== false ? 'tick' : undefined,
        }, config);
      }
    }, 150);
    const onVisibility = () => {
      if (!document.hidden) return;
      callbacks.current.onPause?.();
      setStandaloneRunning(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      voiceCoach.cancelAll();
    };
  }, [armed, kind, safeIndex, step?.id, step?.durationSec, steps.length, title, cueText]);

  if (!step) return null;
  const remainingSec = timer ? Math.ceil(timer.remainingMs / 1000) : step.durationSec;
  const timeDisplay = `${String(Math.floor(remainingSec / 60)).padStart(2, '0')}:${String(remainingSec % 60).padStart(2, '0')}`;
  const speakCurrentStep = () => {
    voiceCoach.unlock();
    voiceCoach.announce({
      key: `routine_repeat:${Date.now()}`, category: 'manual_instruction', priority: 'critical',
      text: `${title}. ${cueText}`, clipId: VOICE_CLIPS['routine_' + step.id]?.id, allowSystemTtsFallback: true, maxAgeMs: 5000, fallbackBeep: 'tick',
    }, voiceConfigRef.current);
  };
  const handleToggleTimer = () => {
    voiceCoach.unlock();
    if (autoStart) {
      if (paused) onResume?.();
      else onPause?.();
    } else setStandaloneRunning(!standaloneRunning);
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
          {!camera.active && hasVideoGuide(step.id) ? (
            <div className="aspect-video w-full overflow-hidden rounded-xl bg-slate-950">
              <ExerciseVideoGuide
                key={step.id}
                id={step.id}
                title={title ?? step.name}
                active={!paused}
                fallback={<RoutineFigure id={step.id} title={title ?? step.name} active={!paused} />}
              />
            </div>
          ) : (
            <RoutineFigure id={step.id} title={title ?? step.name} active={!paused}/>
          )}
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
          <span className="block text-[10px] uppercase text-slate-400">{prep ? 'Get Ready' : 'Timer'}</span>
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
          {isRunning ? 'Pause routine' : paused ? 'Restart this step' : 'Start routine'}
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
