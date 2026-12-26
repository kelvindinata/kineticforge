import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CameraOff, Droplets, Pause, Play, SkipForward, X } from 'lucide-react';
import { playAudioCue, voiceCoach, type VoiceCoachConfig } from '../../adapters/audioCoach';
import { getCircuitMoveMeta } from '../../data/circuitPool';
import { hasVideoGuide } from '../../data/videoGuides';
import type { ExerciseDefinition } from '../../data/exercises';
import { computeIntervalTarget } from '../../engines/intervalProgression';
import type { ActiveWorkoutQueue, CircuitIntervalCommitInput } from '../../state/useAppStore';
import type { FormAssessmentResult, WorkoutSetLog } from '../../types/domain';
import { AnatomyGuide } from './AnatomyGuide';
import { ExerciseVideoGuide } from './ExerciseVideoGuide';
import { CircuitRecapCard } from './CircuitRecapCard';
import { CircuitRestStrip, type CircuitRestDraft } from './CircuitRestStrip';
import { RoutineRunnerCard } from './RoutineRunnerCard';
import { StickFigure } from './RoutineFigure';

export interface CircuitCameraBridge {
  active: boolean;
  opening: boolean;
  ready: boolean;
  repCount: number;
  trackingOk: boolean;
  statusMessage: string;
  error: string | null;
  toggle: () => void;
  startTracking: () => void;
  stopTracking: () => FormAssessmentResult | undefined;
  wholeIntervalReliable: () => boolean;
}

interface CircuitPlayerProps {
  visible: boolean;
  queue: ActiveWorkoutQueue;
  allLogs: WorkoutSetLog[];
  allExercises: ExerciseDefinition[];
  lastUsedWeightsKg: Record<string, number>;
  voiceConfig: VoiceCoachConfig;
  camera: CircuitCameraBridge;
  onSetQueueStage: (stage: ActiveWorkoutQueue['stage']) => void;
  onSetRoutineStepIndex: (index: number) => void;
  onSetCameraEnabled: (enabled: boolean) => void;
  onCommitInterval: (
    input: CircuitIntervalCommitInput,
  ) => Promise<{ ok: boolean; record?: WorkoutSetLog; error?: string }>;
  onSaveEditedReps: (setId: string, reps: number, weightKg: number) => void;
  onLogCooldownRecovery: (durationSec: number) => void;
  onExit: () => void;
  onOpenProgress: () => void;
  onActiveStateChange?: (active: boolean) => void;
}

type CircuitPhase = 'work' | 'rest' | 'water_break';

const WATER_BREAK_SEC = 60;

export function CircuitPlayer({
  visible,
  queue,
  allLogs,
  allExercises,
  lastUsedWeightsKg,
  voiceConfig,
  camera,
  onSetQueueStage,
  onSetRoutineStepIndex,
  onSetCameraEnabled,
  onCommitInterval,
  onSaveEditedReps,
  onLogCooldownRecovery,
  onExit,
  onOpenProgress,
  onActiveStateChange,
}: CircuitPlayerProps) {
  const currentItem = queue.items[queue.currentIndex] ?? null;
  const exercise = currentItem?.exercise ?? null;
  const nextItem = queue.items[queue.currentIndex + 1] ?? null;
  const workSec = currentItem?.workSeconds ?? 40;
  const restSec = currentItem?.restSeconds ?? 20;
  const blockLabel = queue.blockLabelsByIndex?.[queue.currentIndex] ?? 'Circuit';
  const cameraZone = queue.cameraZonesByIndex?.[queue.currentIndex] ?? 'standing';
  const moveMeta = exercise ? getCircuitMoveMeta(exercise.id) : undefined;
  const isHold = moveMeta?.trackingMode === 'hold' || exercise?.id === 'plank_interval';
  const supportsAutoRep = moveMeta?.trackingMode === 'auto_rep';

  const [paused, setPaused] = useState(false);
  const [phase, setPhase] = useState<CircuitPhase>('work');
  const [secondsLeft, setSecondsLeft] = useState(workSec);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);

  const [restInitial, setRestInitial] = useState<CircuitRestDraft>({
    reps: 0,
    weightKg: 0,
    repConfidence: 'unconfirmed',
  });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const onActiveStateChangeRef = useRef(onActiveStateChange);
  onActiveStateChangeRef.current = onActiveStateChange;
  const handleActiveStateChange = useCallback((active: boolean) => {
    onActiveStateChangeRef.current?.(active);
  }, []);
  const restDraftRef = useRef<CircuitRestDraft>(restInitial);
  const lastAssessmentRef = useRef<FormAssessmentResult | undefined>(undefined);
  const committingRef = useRef(false);
  const pausedAtMsRef = useRef<number | null>(null);
  const pausedAccumSecRef = useRef(0);
  const cameraLostMidIntervalRef = useRef(false);
  const intervalStartedIndexRef = useRef<number | null>(null);
  const lastBeepSecRef = useRef<number | null>(null);

  const sessionLogs = useMemo(() => {
    const ids = new Set(queue.sessionSetIds ?? []);
    if (ids.size === 0) {
      return allLogs.filter((l) => l.sessionId === queue.sessionId);
    }
    return allLogs.filter((l) => ids.has(l.id));
  }, [allLogs, queue.sessionId, queue.sessionSetIds]);

  const intervalTarget = useMemo(
    () => (exercise ? computeIntervalTarget(exercise, workSec, allLogs) : null),
    [exercise, workSec, allLogs],
  );

  // Inform TrainArena / PWA update guard when circuit is actively running
  const isCircuitActive = queue.stage !== 'done' && !paused;
  useEffect(() => {
    onActiveStateChangeRef.current?.(isCircuitActive);
    return () => onActiveStateChangeRef.current?.(false);
  }, [isCircuitActive]);

  // Reset to work phase whenever queue moves to a new exercise in main stage
  useEffect(() => {
    if (queue.stage !== 'main' || !exercise) return;
    if (intervalStartedIndexRef.current === queue.currentIndex) return;
    intervalStartedIndexRef.current = queue.currentIndex;
    setPhase('work');
    setSecondsLeft(workSec);
    pausedAccumSecRef.current = 0;
    pausedAtMsRef.current = null;
    lastAssessmentRef.current = undefined;
    lastBeepSecRef.current = null;
    const cam = cameraRef.current;
    cameraLostMidIntervalRef.current = !(queue.cameraEnabled && supportsAutoRep && cam.active && cam.ready);

    if (queue.cameraEnabled && supportsAutoRep && cam.active && cam.ready) {
      cam.startTracking();
    }
    if (voiceConfig.mode !== 'off' && voiceConfig.timersEnabled) {
      playAudioCue('tick', (voiceConfig.volume ?? 0.9) * 0.5);
    }
  }, [
    queue.stage,
    queue.currentIndex,
    queue.cameraEnabled,
    exercise,
    workSec,
    supportsAutoRep,
    voiceConfig.mode,
    voiceConfig.timersEnabled,
    voiceConfig.volume,
  ]);

  // Track if camera is disabled or loses tracking mid-interval (NEVER pauses the clock!)
  useEffect(() => {
    if (phase !== 'work' || queue.stage !== 'main') return;
    if (!queue.cameraEnabled || !supportsAutoRep || !camera.active || !camera.trackingOk) {
      cameraLostMidIntervalRef.current = true;
    }
  }, [phase, queue.stage, queue.cameraEnabled, supportsAutoRep, camera.active, camera.trackingOk]);

  const enterRestFromWork = useCallback(() => {
    if (!exercise) return;
    const cam = cameraRef.current;
    const assessment = cam.active && supportsAutoRep ? cam.stopTracking() : undefined;
    lastAssessmentRef.current = assessment;

    const reliableCameraCount =
      !isHold &&
      Boolean(queue.cameraEnabled) &&
      supportsAutoRep &&
      cam.active &&
      !cameraLostMidIntervalRef.current &&
      cam.wholeIntervalReliable() &&
      assessment?.status === 'assessed' &&
      assessment.repsCounted > 0 &&
      assessment.unreliableReps === 0 &&
      assessment.assessedReps === assessment.repsCounted;

    const lastWeight = lastUsedWeightsKg[exercise.id];
    const initialWeightKg =
      exercise.loadMode === 'bw_tiered'
        ? 0
        : lastWeight !== undefined
          ? lastWeight
          : intervalTarget?.lastWeightKg ?? 0;

    const initialDraft: CircuitRestDraft = reliableCameraCount && assessment?.status === 'assessed'
      ? { reps: assessment.repsCounted, weightKg: initialWeightKg, repConfidence: 'camera_auto' }
      : { reps: 0, weightKg: initialWeightKg, repConfidence: 'unconfirmed' };

    setRestInitial(initialDraft);
    restDraftRef.current = initialDraft;
    setCommitError(null);
    lastBeepSecRef.current = null;
    setPhase('rest');
    setSecondsLeft(restSec);

    if (voiceConfig.mode !== 'off' && voiceConfig.timersEnabled) {
      playAudioCue('rest_start', (voiceConfig.volume ?? 0.9) * 0.65);
    }
  }, [
    exercise,
    supportsAutoRep,
    isHold,
    queue.cameraEnabled,
    lastUsedWeightsKg,
    intervalTarget?.lastWeightKg,
    restSec,
    voiceConfig.mode,
    voiceConfig.timersEnabled,
    voiceConfig.volume,
  ]);

  const waterBreakShownForIndexRef = useRef<number | null>(null);
  const advanceFromRest = useCallback(async () => {
    if (!exercise || committingRef.current) return;
    committingRef.current = true;
    setCommitting(true);
    setCommitError(null);

    const enteringWaterBreak =
      queue.waterBreakAfterIndex !== null &&
      queue.waterBreakAfterIndex !== undefined &&
      queue.currentIndex === queue.waterBreakAfterIndex &&
      waterBreakShownForIndexRef.current !== queue.currentIndex &&
      queue.currentIndex < queue.items.length - 1;

    // Reserve next index BEFORE await so queue.currentIndex reset effect never clobbers water_break.
    if (enteringWaterBreak) {
      intervalStartedIndexRef.current = queue.currentIndex + 1;
    }

    const draft = restDraftRef.current;
    const res = await onCommitInterval({
      exercise,
      sessionId: queue.sessionId,
      dateKey: queue.dateKey,
      enteredWeightKg: exercise.loadMode === 'bw_tiered' ? 0 : draft.weightKg,
      reps: isHold ? 0 : draft.reps,
      repConfidence: isHold ? 'unconfirmed' : draft.reps > 0 ? draft.repConfidence : 'unconfirmed',
      workSec,
      activeDurationSec: workSec,
      restDurationSec: Math.max(0, restSec - Math.max(0, secondsLeft)),
      pausedDurationSec: Math.round(pausedAccumSecRef.current),
      formAssessment: lastAssessmentRef.current,
      advanceQueue: true,
    });

    committingRef.current = false;
    setCommitting(false);

    if (!res.ok) {
      if (enteringWaterBreak) intervalStartedIndexRef.current = null;
      setCommitError(res.error ?? 'Could not save interval.');
      return;
    }

    if (enteringWaterBreak) {
      waterBreakShownForIndexRef.current = queue.currentIndex;
      lastBeepSecRef.current = null;
      setPhase('water_break');
      setSecondsLeft(WATER_BREAK_SEC);
    }
  }, [
    exercise,
    queue.waterBreakAfterIndex,
    queue.currentIndex,
    queue.items.length,
    queue.sessionId,
    queue.dateKey,
    isHold,
    onCommitInterval,
    workSec,
    restSec,
    secondsLeft,
  ]);

  const skipWaterBreak = useCallback(() => {
    const cam = cameraRef.current;
    setPhase('work');
    setSecondsLeft(workSec);
    pausedAccumSecRef.current = 0;
    pausedAtMsRef.current = null;
    lastAssessmentRef.current = undefined;
    lastBeepSecRef.current = null;
    cameraLostMidIntervalRef.current = !(queue.cameraEnabled && supportsAutoRep && cam.active && cam.ready);
    if (queue.cameraEnabled && supportsAutoRep && cam.active && cam.ready) {
      cam.startTracking();
    }
  }, [workSec, queue.cameraEnabled, supportsAutoRep]);

  // Single non-blocking 1-second wall-clock interval for work / rest / water_break
  useEffect(() => {
    if (queue.stage !== 'main' || paused || !visible || committing) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        const next = Math.max(0, prev - 1);
        if (next > 0 && next <= 3 && lastBeepSecRef.current !== next && voiceConfig.mode !== 'off' && voiceConfig.timersEnabled) {
          lastBeepSecRef.current = next;
          playAudioCue('tick', (voiceConfig.volume ?? 0.9) * 0.45);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [queue.stage, paused, visible, committing, voiceConfig.mode, voiceConfig.timersEnabled, voiceConfig.volume]);

  // Transition automatically when secondsLeft hits 0
  useEffect(() => {
    if (queue.stage !== 'main' || paused || committing || commitError || secondsLeft > 0) return;
    if (phase === 'work') {
      enterRestFromWork();
    } else if (phase === 'rest') {
      void advanceFromRest();
    } else if (phase === 'water_break') {
      skipWaterBreak();
    }
  }, [queue.stage, paused, committing, commitError, secondsLeft, phase, enterRestFromWork, advanceFromRest, skipWaterBreak]);

  const handleTogglePause = () => {
    if (paused) {
      if (pausedAtMsRef.current !== null) {
        pausedAccumSecRef.current += (Date.now() - pausedAtMsRef.current) / 1000;
        pausedAtMsRef.current = null;
      }
      setPaused(false);
    } else {
      pausedAtMsRef.current = Date.now();
      voiceCoach.cancelAll();
      setPaused(true);
    }
  };

  const handleToggleCameraMode = () => {
    const next = !queue.cameraEnabled;
    onSetCameraEnabled(next);
    if (!next) {
      // Never pause work timer! Simply downgrade auto-fill confidence for this interval.
      cameraLostMidIntervalRef.current = true;
      if (camera.active) camera.toggle();
    } else if (!camera.active && !camera.opening) {
      camera.toggle();
    }
  };

  const routineCameraBridge = useMemo(
    () => ({
      active: false,
      busy: false,
      message: null,
      toggle: () => {},
      attachCanvas: () => {},
    }),
    [],
  );

  if (queue.stage === 'done') {
    return (
      <CircuitRecapCard
        sessionLogs={sessionLogs}
        allLogs={allLogs}
        exercises={allExercises}
        onSaveEditedReps={onSaveEditedReps}
        onStartAnother={onExit}
        onOpenProgress={onOpenProgress}
      />
    );
  }

  return (
    <section data-testid="circuit-player" className="space-y-3">
      {/* Top Circuit Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/35 bg-[#111827] px-3 py-2.5 text-xs">
        <div className="min-w-0">
          <p className="truncate font-bold text-amber-300">{queue.focusLabel}</p>
          <p className="font-mono text-[11px] text-slate-300 tabular-nums">
            {queue.stage === 'warmup'
              ? `Warm-Up · ${queue.warmUp.length} moves`
              : queue.stage === 'cooldown'
                ? `Cool Down · ${queue.cooldown.length} moves`
                : phase === 'water_break'
                  ? 'Water Break · Optional camera tilt'
                  : `${blockLabel} · ${queue.currentIndex + 1}/${queue.items.length} · ${cameraZone === 'floor' ? 'Floor' : 'Standing'}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleCameraMode}
            className={`flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
              queue.cameraEnabled
                ? 'border-teal-400/50 bg-teal-500/15 text-teal-200'
                : 'border-white/15 bg-[#090D16] text-slate-300'
            }`}
          >
            {queue.cameraEnabled ? <Camera className="h-4 w-4" /> : <CameraOff className="h-4 w-4" />}
            <span>{queue.cameraEnabled ? 'Camera On' : 'Timer Only'}</span>
          </button>
          <button
            type="button"
            onClick={handleTogglePause}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/15 bg-[#090D16] px-3 text-xs font-semibold text-white"
          >
            {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={onExit}
            aria-label="Exit circuit workout"
            className="flex min-h-[44px] items-center gap-1 rounded-xl border border-white/15 bg-[#090D16] px-2.5 text-xs text-slate-300"
          >
            <X className="h-4 w-4" />
            Exit
          </button>
        </div>
      </div>

      {/* Warm-Up */}
      {queue.stage === 'warmup' && queue.warmUp.length > 0 && (
        <RoutineRunnerCard
          kind="warmup"
          autoStart
          paused={paused || !visible}
          onPause={() => setPaused(true)}
          onResume={() => setPaused(false)}
          camera={routineCameraBridge}
          steps={queue.warmUp}
          stepIndex={queue.routineStepIndex}
          voiceConfig={voiceConfig}
          onStepIndexChange={onSetRoutineStepIndex}
          onCompleteStage={() => onSetQueueStage('main')}
          onRunningChange={handleActiveStateChange}
        />
      )}

      {/* Cool Down */}
      {queue.stage === 'cooldown' && queue.cooldown.length > 0 && (
        <RoutineRunnerCard
          kind="cooldown"
          autoStart
          paused={paused || !visible}
          onPause={() => setPaused(true)}
          onResume={() => setPaused(false)}
          camera={routineCameraBridge}
          steps={queue.cooldown}
          stepIndex={queue.routineStepIndex}
          voiceConfig={voiceConfig}
          onStepIndexChange={onSetRoutineStepIndex}
          onCompleteStage={() => {
            const totalSec = queue.cooldown.reduce((sum, s) => sum + (s.durationSec ?? 30), 0);
            onLogCooldownRecovery(totalSec);
            onSetQueueStage('done');
          }}
          onRunningChange={handleActiveStateChange}
        />
      )}

      {/* Main Stage: Water Break */}
      {queue.stage === 'main' && phase === 'water_break' && (
        <div
          data-testid="circuit-water-break"
          className="space-y-3 rounded-2xl border border-cyan-400/50 bg-cyan-950/50 p-5 text-center text-cyan-50"
        >
          <Droplets className="mx-auto h-9 w-9 text-cyan-300" />
          <p className="text-xs font-bold uppercase tracking-widest text-cyan-300">Water Break</p>
          <p className="font-mono text-6xl font-black tabular-nums text-white">{secondsLeft}s</p>
          <p className="text-sm font-medium text-cyan-100">
            Water Break · Optional: tilt phone down for floor moves
          </p>
          {exercise && (
            <p className="text-xs text-cyan-200/80">Up next: {exercise.name}</p>
          )}
          <button
            type="button"
            onClick={skipWaterBreak}
            className="mx-auto flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-cyan-400 px-5 text-sm font-bold text-[#090D16] hover:bg-cyan-300"
          >
            <SkipForward className="h-4 w-4" />
            Skip Break
          </button>
        </div>
      )}

      {/* Main Stage: Active WORK */}
      {queue.stage === 'main' && phase === 'work' && exercise && (
        <div
          data-testid="circuit-work-panel"
          className="space-y-3 rounded-2xl border border-teal-400/40 bg-[#111827] p-4 text-center"
        >
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-full bg-teal-500/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-teal-200">
              {paused ? 'Paused' : 'Work'}
            </span>
            {intervalTarget && (
              <span
                data-testid="circuit-target-badge"
                className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 tabular-nums"
              >
                Goal: {intervalTarget.headline}
              </span>
            )}
          </div>

          <h2 className="text-xl font-bold text-white">{exercise.name}</h2>
          <p className="font-mono text-6xl font-black tabular-nums text-teal-200">
            {secondsLeft}
            <span className="text-2xl">s</span>
          </p>

          <div className="h-[clamp(150px,26vh,290px)] overflow-hidden rounded-xl bg-slate-950">
            {!queue.cameraEnabled && hasVideoGuide(exercise.id) ? (
              <ExerciseVideoGuide
                key={exercise.id}
                id={exercise.id}
                title={exercise.name}
                active={visible && !paused}
                fallback={
                  <AnatomyGuide
                    id={exercise.id}
                    title={exercise.name}
                    active={visible && !paused}
                    fallback={<StickFigure id={exercise.id} title={exercise.name} active={!paused} />}
                  />
                }
              />
            ) : (
              <AnatomyGuide
                key={exercise.id}
                id={exercise.id}
                title={exercise.name}
                active={visible && !paused}
                fallback={<StickFigure id={exercise.id} title={exercise.name} active={!paused} />}
              />
            )}
          </div>

          <p className="text-xs text-slate-300">{exercise.cues[0]}</p>

          {queue.cameraEnabled && supportsAutoRep && (
            <p className="text-xs text-teal-200 tabular-nums">
              {camera.active
                ? `Camera auto-count: ${camera.repCount} · ${camera.statusMessage}`
                : camera.opening
                  ? 'Opening camera…'
                  : 'Camera auto-fill ready (fixed 45° spot)'}
            </p>
          )}
          {queue.cameraEnabled && !supportsAutoRep && (
            <p className="text-xs text-slate-400">
              Timer interval — quick rep tap during the next rest.
            </p>
          )}
          {camera.error && (
            <p className="text-xs text-amber-300">{camera.error} · Workout continues hands-free.</p>
          )}

          {nextItem && (
            <p className="text-xs text-slate-400">Next: {nextItem.exercise.name}</p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={enterRestFromWork}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-[#090D16] px-3 text-xs font-semibold text-slate-100 hover:bg-white/5"
            >
              <SkipForward className="h-4 w-4" />
              Finish Interval Now
            </button>
          </div>
        </div>
      )}

      {/* Main Stage: Non-blocking REST + Quick Log Strip */}
      {queue.stage === 'main' && phase === 'rest' && exercise && (
        <div className="space-y-2">
          {commitError && (
            <div role="alert" className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
              <span>{commitError}</span>
              <button
                type="button"
                onClick={() => void advanceFromRest()}
                className="min-h-[36px] rounded-lg bg-rose-500 px-3 font-semibold text-white"
              >
                Retry Save
              </button>
            </div>
          )}
          <CircuitRestStrip
            exercise={exercise}
            restSecondsLeft={secondsLeft}
            nextExerciseName={nextItem?.exercise.name ?? (queue.cooldown.length > 0 ? 'Cool Down' : 'Recap')}
            initialReps={restInitial.reps}
            initialWeightKg={restInitial.weightKg}
            initialConfidence={restInitial.repConfidence}
            isHold={isHold}
            onChange={(draft) => {
              restDraftRef.current = draft;
            }}
            onSkipRest={() => {
              void advanceFromRest();
            }}
          />
        </div>
      )}
    </section>
  );
}
